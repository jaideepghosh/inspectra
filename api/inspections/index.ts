import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyAuth0Request, AuthError } from "../_lib/auth.js";
import { DatabaseConfigError, ensureSchema, getDb } from "../_lib/db.js";

type JsonRecord = Record<string, unknown>;
type FieldPath =
  | { kind: "vehicle"; key: string }
  | { kind: "checklist"; itemId: string; key: string }
  | { kind: "mandatoryPhoto"; photoId: string; key: "photoKey" }
  | { kind: "inspection"; key: "completedAt" };
type Change = { mutationId: string; path: FieldPath; value: unknown; changedAt?: string };

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseBody(body: unknown): JsonRecord {
  if (typeof body === "string") {
    try { return JSON.parse(body) as JsonRecord; } catch { return {}; }
  }
  return isRecord(body) ? body : {};
}

function queryValue(req: VercelRequest, key: string): string | undefined {
  const value = req.query?.[key];
  return Array.isArray(value) ? value[0] : value;
}

function isInspection(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" &&
    (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    isRecord(value.vehicle) && Array.isArray(value.checklist) &&
    Array.isArray(value.mandatoryPhotos) && typeof value.startedAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string");
}

function isVehicleDetails(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    typeof value.brand === "string" && typeof value.model === "string" &&
    typeof value.vin === "string" && typeof value.engineNumber === "string" &&
    typeof value.color === "string" && typeof value.dealerName === "string" &&
    typeof value.odometer === "string";
}

function isInspectionReplacement(value: unknown): value is {
  vehicleType: "car" | "motorcycle";
  vehicle: JsonRecord;
  checklist: unknown[];
  mandatoryPhotos: unknown[];
} {
  if (!isRecord(value)) return false;
  return (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    isVehicleDetails(value.vehicle) &&
    (value.vehicle as JsonRecord).vehicleType === value.vehicleType &&
    Array.isArray(value.checklist) && Array.isArray(value.mandatoryPhotos);
}

function isChange(value: unknown): value is Change {
  if (!isRecord(value) || typeof value.mutationId !== "string" || !isRecord(value.path)) return false;
  const path = value.path as JsonRecord;
  if (path.kind === "vehicle") {
    return ["vehicleType", "brand", "vin", "engineNumber", "model", "color", "dealerName", "odometer"].includes(String(path.key));
  }
  if (path.kind === "checklist") {
    return typeof path.itemId === "string" && ["status", "comment", "photoKey"].includes(String(path.key));
  }
  if (path.kind === "mandatoryPhoto") return typeof path.photoId === "string" && path.key === "photoKey";
  return path.kind === "inspection" && path.key === "completedAt";
}

function validateChangeValue(change: Change): boolean {
  const { path, value } = change;
  if (path.kind === "vehicle") {
    if (path.key === "vehicleType") return value === "car" || value === "motorcycle";
    return typeof value === "string";
  }
  if (path.kind === "checklist" && path.key === "status") return value === "pass" || value === "issue" || value === "pending";
  if ((path.kind === "checklist" && (path.key === "comment" || path.key === "photoKey")) || (path.kind === "mandatoryPhoto" && path.key === "photoKey")) {
    return value === null || typeof value === "string";
  }
  return value === null || typeof value === "string";
}

function json(value: unknown): string { return JSON.stringify(value); }

function inspectionFromRow(row: JsonRecord) {
  return {
    id: row.id, vehicleType: row.vehicle_type, vehicle: row.vehicle,
    checklist: row.checklist, mandatoryPhotos: row.mandatory_photos,
    currentStep: row.current_step, currentSection: row.current_section,
    startedAt: row.started_at, completedAt: row.completed_at,
    updatedAt: row.updated_at, revision: Number(row.revision ?? 0),
  };
}

function findById<T extends JsonRecord>(items: unknown, id: string): T | null {
  if (!Array.isArray(items)) return null;
  const found = items.find((item) => isRecord(item) && item.id === id);
  return (found as T | undefined) ?? null;
}

function applyChange(inspection: JsonRecord, change: Change): void {
  const path = change.path;
  if (path.kind === "vehicle") {
    const vehicle = inspection.vehicle as JsonRecord;
    vehicle[path.key] = change.value;
    if (path.key === "vehicleType") inspection.vehicleType = change.value;
  } else if (path.kind === "checklist") {
    const item = findById<JsonRecord>(inspection.checklist, path.itemId);
    if (item) item[path.key] = change.value;
  } else if (path.kind === "mandatoryPhoto") {
    const photo = findById<JsonRecord>(inspection.mandatoryPhotos, path.photoId);
    if (photo) photo.photoKey = change.value;
  } else {
    inspection.completedAt = change.value;
  }
}

function sendError(res: VercelResponse, error: unknown): void {
  if (error instanceof AuthError || error instanceof DatabaseConfigError) {
    res.status(error.status).json({ error: error.message }); return;
  }
  console.error(error);
  const local = process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "development";
  if (local && error instanceof Error) {
    res.status(500).json({ error: "Unexpected server error.", detail: error.message }); return;
  }
  res.status(500).json({ error: "Unexpected server error." });
}

async function assertMember(db: ReturnType<typeof getDb>, inspectionId: string, userId: string): Promise<void> {
  const result = await db.query(
    `SELECT 1 FROM inspection_members WHERE inspection_id = $1 AND user_id = $2`,
    [inspectionId, userId],
  );
  if (result.rows.length === 0) throw new AuthError("You are not a member of this inspection.", 403);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.FRONTEND_ORIGIN || origin;
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  if (req.method === "OPTIONS") {
    return res.status(204).json({});
  }
  try {
    const user = await verifyAuth0Request(req);
    await ensureSchema();
    const db = getDb();
    const inspectionId = queryValue(req, "id");

    if (req.method === "POST" && inspectionId) {
      const found = await db.query(`SELECT id FROM inspections WHERE id = $1 LIMIT 1`, [inspectionId]);
      if (found.rows.length === 0) return res.status(404).json({ error: "Inspection not found." });
      await db.query(
        `INSERT INTO inspection_members (inspection_id, user_id) VALUES ($1, $2) ON CONFLICT (inspection_id, user_id) DO NOTHING`,
        [inspectionId, user.sub],
      );
      return res.status(200).json({ ok: true, inspectionId });
    }

    if (req.method === "GET" && inspectionId) {
      await assertMember(db, inspectionId, user.sub);
      const sinceRaw = queryValue(req, "since");
      const since = sinceRaw === undefined ? null : Number(sinceRaw);
      const result = await db.query(
        `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, started_at, completed_at, updated_at, revision FROM inspections WHERE id = $1 LIMIT 1`,
        [inspectionId],
      );
      if (result.rows.length === 0) return res.status(404).json({ error: "Inspection not found." });
      const row = result.rows[0] as JsonRecord;
      const revision = Number(row.revision ?? 0);
      if (since !== null && Number.isFinite(since)) {
        const changes = await db.query(
          `SELECT revision, mutation_id, field_path, value, changed_at FROM inspection_changes WHERE inspection_id = $1 AND revision > $2 ORDER BY revision ASC`,
          [inspectionId, since],
        );
        // A schema replacement advances the revision without a field-level
        // change row. Send a snapshot so collaborators cannot combine the new
        // vehicle type with the previous vehicle's checklist.
        if (changes.rows.length < revision - since) {
          return res.status(200).json({ inspection: inspectionFromRow(row), revision });
        }
        if (changes.rows.length === 0) {
          if (typeof res.end === "function") return res.status(204).end();
          return res.status(200).json({ inspectionId, revision, changes: [] });
        }
        return res.status(200).json({
          inspectionId, revision,
          changes: changes.rows.map((change) => ({
            revision: Number(change.revision), mutationId: change.mutation_id,
            path: JSON.parse(change.field_path), value: change.value, changedAt: change.changed_at,
          })),
        });
      }
      return res.status(200).json({ inspection: inspectionFromRow(row), revision });
    }

    if (req.method === "GET" && !inspectionId) {
      const activeResult = await db.query(
        `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, started_at, completed_at, updated_at, revision FROM inspections WHERE user_id = $1 AND is_active = TRUE ORDER BY updated_at DESC LIMIT 1`,
        [user.sub],
      );
      const defaultsResult = await db.query(
        `SELECT vehicle_type, details FROM vehicle_defaults WHERE user_id = $1`,
        [user.sub],
      );
      const vehicleDefaults: Record<string, unknown> = {};
      for (const row of defaultsResult.rows as JsonRecord[]) {
        vehicleDefaults[String(row.vehicle_type)] = row.details;
      }
      return res.status(200).json({
        activeInspection: activeResult.rows[0]
          ? inspectionFromRow(activeResult.rows[0] as JsonRecord)
          : null,
        vehicleDefaults,
      });
    }

    if (req.method === "PATCH" && inspectionId) {
      await assertMember(db, inspectionId, user.sub);
      const body = parseBody(req.body);
      const changes = Array.isArray(body.changes) ? body.changes.filter(isChange) : [];
      const replacement = body.replacement;
      if ((!isInspectionReplacement(replacement) && changes.length === 0) ||
          (replacement !== undefined && !isInspectionReplacement(replacement)) ||
          changes.length > 50 || changes.some((change) => !validateChangeValue(change))) {
        return res.status(400).json({ error: "Invalid inspection changes." });
      }
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(
          `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, started_at, completed_at, updated_at, revision FROM inspections WHERE id = $1 FOR UPDATE`,
          [inspectionId],
        );
        if (result.rows.length === 0) return res.status(404).json({ error: "Inspection not found." });
        const row = result.rows[0] as JsonRecord;
        const next = JSON.parse(JSON.stringify(inspectionFromRow(row))) as JsonRecord;
        let revision = Number(row.revision ?? 0);
        const acceptedMutationIds: string[] = [];

        if (isInspectionReplacement(replacement)) {
          next.vehicleType = replacement.vehicleType;
          next.vehicle = replacement.vehicle;
          next.checklist = replacement.checklist;
          next.mandatoryPhotos = replacement.mandatoryPhotos;
          // The revision gap is used by GET(since=...) to request a snapshot.
          revision += 1;
        }

        for (const change of changes) {
          const duplicate = await client.query(
            `SELECT 1 FROM inspection_changes WHERE inspection_id = $1 AND mutation_id = $2`,
            [inspectionId, change.mutationId],
          );
          if (duplicate.rows.length > 0) { acceptedMutationIds.push(change.mutationId); continue; }
          const path = change.path;
          if (path.kind === "checklist" && !findById(next.checklist, path.itemId)) continue;
          if (path.kind === "mandatoryPhoto" && !findById(next.mandatoryPhotos, path.photoId)) continue;
          applyChange(next, change);
          revision += 1;
          await client.query(
            `INSERT INTO inspection_changes (inspection_id, revision, mutation_id, user_id, field_path, value, changed_at) VALUES ($1, $2, $3, $4, $5, $6::jsonb, COALESCE($7::timestamptz, NOW()))`,
            [inspectionId, revision, change.mutationId, user.sub, json(path), json(change.value), change.changedAt ?? null],
          );
          acceptedMutationIds.push(change.mutationId);
        }

        await client.query(
          `UPDATE inspections SET vehicle_type = $1, vehicle = $2::jsonb, checklist = $3::jsonb, mandatory_photos = $4::jsonb, completed_at = $5, updated_at = NOW(), revision = $6 WHERE id = $7`,
          [next.vehicleType, json(next.vehicle), json(next.checklist), json(next.mandatoryPhotos), next.completedAt, revision, inspectionId],
        );
        const updated = await client.query(
          `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, started_at, completed_at, updated_at, revision FROM inspections WHERE id = $1`,
          [inspectionId],
        );
        await client.query("COMMIT");
        return res.status(200).json({ inspection: inspectionFromRow(updated.rows[0]), revision, acceptedMutationIds });
      } catch (error) {
        await client.query("ROLLBACK"); throw error;
      } finally { client.release(); }
    }

    if (req.method === "PUT") {
      const body = parseBody(req.body);
      const inspection = body.inspection;
      const vehicleDefaults = body.vehicleDefaults;
      if ((inspection !== undefined && !isInspection(inspection)) ||
          (vehicleDefaults !== undefined && !isVehicleDetails(vehicleDefaults)) ||
          (inspection === undefined && vehicleDefaults === undefined)) {
        return res.status(400).json({ error: "Invalid inspection sync payload." });
      }
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        if (inspection !== undefined) {
          const item = inspection as JsonRecord;
          const updatedAt = typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString();
          await client.query(`UPDATE inspections SET is_active = FALSE WHERE user_id = $1 AND is_active = TRUE AND id <> $2`, [user.sub, item.id]);
          await client.query(
            `INSERT INTO inspections (user_id, id, vehicle_type, vehicle, checklist, mandatory_photos, current_step, current_section, is_active, started_at, completed_at, updated_at) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, TRUE, $9, $10, $11) ON CONFLICT (user_id, id) DO UPDATE SET vehicle_type = EXCLUDED.vehicle_type, vehicle = EXCLUDED.vehicle, checklist = EXCLUDED.checklist, mandatory_photos = EXCLUDED.mandatory_photos, current_step = EXCLUDED.current_step, current_section = EXCLUDED.current_section, is_active = TRUE, started_at = EXCLUDED.started_at, completed_at = EXCLUDED.completed_at, updated_at = EXCLUDED.updated_at`,
            [user.sub, item.id, item.vehicleType, json(item.vehicle), json(item.checklist), json(item.mandatoryPhotos), typeof item.currentStep === "number" ? item.currentStep : 0, typeof item.currentSection === "number" ? item.currentSection : 0, item.startedAt, item.completedAt, updatedAt],
          );
          await client.query(`INSERT INTO inspection_members (inspection_id, user_id) VALUES ($1, $2) ON CONFLICT (inspection_id, user_id) DO NOTHING`, [item.id, user.sub]);
        }
        if (vehicleDefaults !== undefined) {
          const details = vehicleDefaults as JsonRecord;
          await client.query(
            `INSERT INTO vehicle_defaults (user_id, vehicle_type, details, updated_at) VALUES ($1, $2, $3::jsonb, NOW()) ON CONFLICT (user_id, vehicle_type) DO UPDATE SET details = EXCLUDED.details, updated_at = NOW()`,
            [user.sub, details.vehicleType, json(details)],
          );
        }
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK"); throw error; }
      finally { client.release(); }
      return res.status(200).json({ ok: true });
    }

    if (req.method === "DELETE") {
      if (inspectionId) {
        await assertMember(db, inspectionId, user.sub);
        await db.query("DELETE FROM inspection_changes WHERE inspection_id = $1", [inspectionId]);
        await db.query("DELETE FROM inspection_members WHERE inspection_id = $1", [inspectionId]);
        await db.query("DELETE FROM inspections WHERE id = $1", [inspectionId]);
      } else {
        const active = await db.query("SELECT id FROM inspections WHERE user_id = $1 AND is_active = TRUE LIMIT 1", [user.sub]);
        const id = active.rows[0]?.id as string | undefined;
        if (id) {
          await db.query("DELETE FROM inspection_changes WHERE inspection_id = $1", [id]);
          await db.query("DELETE FROM inspection_members WHERE inspection_id = $1", [id]);
        }
        await db.query("DELETE FROM inspections WHERE user_id = $1 AND is_active = TRUE", [user.sub]);
      }
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, POST, PUT, PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) { sendError(res, error); }
}
