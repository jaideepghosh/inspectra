import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyAuth0Request, AuthError } from "../_lib/auth.js";
import { DatabaseConfigError, ensureSchema, getDb } from "../_lib/db.js";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isReport(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.savedAt !== "string") {
    return false;
  }
  const inspection = value.inspection;
  return isRecord(inspection) && typeof inspection.id === "string";
}

function sendError(res: VercelResponse, error: unknown): void {
  if (error instanceof AuthError || error instanceof DatabaseConfigError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(error);
  const isLocalDevelopment =
    process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "development";
  if (isLocalDevelopment && error instanceof Error) {
    res.status(500).json({
      error: "Unexpected server error.",
      detail: error.message,
    });
    return;
  }
  res.status(500).json({ error: "Unexpected server error." });
}

function reportFromRow(row: JsonRecord) {
  return {
    id: row.id,
    savedAt: row.saved_at,
    inspection: row.inspection,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await verifyAuth0Request(req);
    await ensureSchema();
    const db = getDb();

    if (req.method === "GET") {
      const result = await db.query(
        `SELECT id, saved_at, inspection FROM saved_reports
          WHERE user_id = $1 ORDER BY saved_at DESC`,
        [user.sub],
      );
      return res.status(200).json({ reports: result.rows.map(reportFromRow) });
    }

    if (req.method === "POST") {
      const body = isRecord(req.body) ? req.body : null;
      const report = body?.report ?? body;
      if (!isReport(report)) {
        return res.status(400).json({ error: "Invalid saved report payload." });
      }
      const item = report as JsonRecord;
      const inspection = item.inspection as JsonRecord;
      const result = await db.query(
        `INSERT INTO saved_reports (user_id, id, inspection_id, saved_at, inspection)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (user_id, inspection_id) DO UPDATE SET
           id = EXCLUDED.id, saved_at = EXCLUDED.saved_at, inspection = EXCLUDED.inspection
         RETURNING id, saved_at, inspection`,
        [user.sub, item.id, inspection.id, item.savedAt, JSON.stringify(inspection)],
      );
      return res.status(200).json({ report: reportFromRow(result.rows[0]) });
    }

    if (req.method === "DELETE") {
      const queryId = typeof req.query.id === "string" ? req.query.id : undefined;
      const body = isRecord(req.body) ? req.body : null;
      const id = queryId ?? (typeof body?.id === "string" ? body.id : undefined);
      if (!id) return res.status(400).json({ error: "Report id is required." });
      await db.query("DELETE FROM saved_reports WHERE user_id = $1 AND id = $2", [
        user.sub,
        id,
      ]);
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    sendError(res, error);
  }
}
