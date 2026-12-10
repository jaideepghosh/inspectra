import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyAuth0Request, AuthError } from "../_lib/auth.js";
import { DatabaseConfigError, ensureSchema, getDb } from "../_lib/db.js";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseBody(body: unknown): JsonRecord {
  if (typeof body === "string") {
    try { return JSON.parse(body) as JsonRecord; } catch { return {}; }
  }
  return isRecord(body) ? body : {};
}

function isInspection(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" &&
    (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    isRecord(value.vehicle) && Array.isArray(value.checklist) &&
    Array.isArray(value.mandatoryPhotos) && typeof value.startedAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string");
}

function queryId(req: VercelRequest): string | undefined {
  const value = req.query?.id;
  return Array.isArray(value) ? value[0] : value;
}

function inspectionFromRow(row: JsonRecord) {
  return {
    id: row.id, vehicleType: row.vehicle_type, vehicle: row.vehicle,
    checklist: row.checklist, mandatoryPhotos: row.mandatory_photos,
    currentStep: row.current_step, currentSection: row.current_section,
    startedAt: row.started_at, completedAt: row.completed_at,
    updatedAt: row.updated_at, revision: Number(row.revision ?? 0),
  };
}

function sendError(res: VercelResponse, error: unknown): void {
  if (error instanceof AuthError || error instanceof DatabaseConfigError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "Unexpected server error." });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await verifyAuth0Request(req);
    await ensureSchema();
    const db = getDb();
    const id = queryId(req);

    if (req.method === "GET") {
      const result = await db.query(
        `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, started_at, completed_at, updated_at, revision
         FROM inspections WHERE user_id = $1 AND is_draft = TRUE ORDER BY updated_at DESC`,
        [user.sub],
      );
      return res.status(200).json({ drafts: result.rows.map((row) => inspectionFromRow(row as JsonRecord)) });
    }

    if (req.method === "PUT") {
      const body = parseBody(req.body);
      const draft = body.draft;
      if (!isInspection(draft)) return res.status(400).json({ error: "Invalid draft payload." });
      const item = draft as JsonRecord;
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO inspections (user_id, id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, is_active, is_draft, started_at, completed_at, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, FALSE, TRUE, $9, $10, $11)
           ON CONFLICT (user_id, id) DO UPDATE SET vehicle_type = EXCLUDED.vehicle_type, vehicle = EXCLUDED.vehicle, checklist = EXCLUDED.checklist, mandatory_photos = EXCLUDED.mandatory_photos, current_step = EXCLUDED.current_step, current_section = EXCLUDED.current_section, is_draft = TRUE, started_at = EXCLUDED.started_at, completed_at = EXCLUDED.completed_at, updated_at = EXCLUDED.updated_at`,
          [user.sub, item.id, item.vehicleType, JSON.stringify(item.vehicle), JSON.stringify(item.checklist), JSON.stringify(item.mandatoryPhotos), typeof item.currentStep === "number" ? item.currentStep : 1, typeof item.currentSection === "number" ? item.currentSection : 0, item.startedAt, item.completedAt, typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString()],
        );
        await client.query(
          `INSERT INTO inspection_members (inspection_id, user_id) VALUES ($1, $2) ON CONFLICT (inspection_id, user_id) DO NOTHING`,
          [item.id, user.sub],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      return res.status(200).json({ ok: true, draftId: item.id });
    }

    if (req.method === "DELETE" && id) {
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `SELECT id FROM inspections WHERE user_id = $1 AND id = $2 AND is_draft = TRUE LIMIT 1`,
          [user.sub, id],
        );
        if (result.rows.length > 0) {
          await client.query(`DELETE FROM inspection_changes WHERE inspection_id = $1`, [id]);
          await client.query(`DELETE FROM inspection_members WHERE inspection_id = $1`, [id]);
          await client.query(`DELETE FROM inspections WHERE user_id = $1 AND id = $2`, [user.sub, id]);
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, PUT, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    sendError(res, error);
  }
}
