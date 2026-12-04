import type { VercelRequest, VercelResponse } from "@vercel/node";
import { verifyAuth0Request, AuthError } from "../_lib/auth";
import { DatabaseConfigError, ensureSchema, getDb } from "../_lib/db";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isInspection(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    isRecord(value.vehicle) &&
    Array.isArray(value.checklist) &&
    Array.isArray(value.mandatoryPhotos) &&
    typeof value.startedAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string")
  );
}

function isVehicleDetails(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    (value.vehicleType === "car" || value.vehicleType === "motorcycle") &&
    typeof value.brand === "string" &&
    typeof value.model === "string" &&
    typeof value.vin === "string" &&
    typeof value.engineNumber === "string" &&
    typeof value.color === "string" &&
    typeof value.dealerName === "string" &&
    typeof value.odometer === "string"
  );
}

function json(value: unknown): string {
  return JSON.stringify(value);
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

function inspectionFromRow(row: JsonRecord) {
  return {
    id: row.id,
    vehicleType: row.vehicle_type,
    vehicle: row.vehicle,
    checklist: row.checklist,
    mandatoryPhotos: row.mandatory_photos,
    currentStep: row.current_step,
    currentSection: row.current_section,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    updatedAt: row.updated_at,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await verifyAuth0Request(req);
    await ensureSchema();
    const db = getDb();

    if (req.method === "GET") {
      const [inspectionResult, defaultsResult] = await Promise.all([
        db.query(
          `SELECT id, vehicle_type, vehicle, checklist, mandatory_photos,
                  current_step, current_section, started_at, completed_at, updated_at
             FROM inspections
            WHERE user_id = $1 AND is_active = TRUE
            LIMIT 1`,
          [user.sub],
        ),
        db.query(
          `SELECT vehicle_type, details FROM vehicle_defaults WHERE user_id = $1`,
          [user.sub],
        ),
      ]);
      const vehicleDefaults = { car: null, motorcycle: null } as Record<
        string,
        unknown
      >;
      for (const row of defaultsResult.rows) {
        vehicleDefaults[row.vehicle_type] = row.details;
      }
      return res.status(200).json({
        activeInspection: inspectionResult.rows[0]
          ? inspectionFromRow(inspectionResult.rows[0])
          : null,
        vehicleDefaults,
      });
    }

    if (req.method === "PUT") {
      const body = isRecord(req.body) ? req.body : null;
      const inspection = body?.inspection;
      const vehicleDefaults = body?.vehicleDefaults;
      if (
        (inspection !== undefined && !isInspection(inspection)) ||
        (vehicleDefaults !== undefined && !isVehicleDetails(vehicleDefaults)) ||
        (inspection === undefined && vehicleDefaults === undefined)
      ) {
        return res.status(400).json({ error: "Invalid inspection sync payload." });
      }

      const client = await db.connect();
      try {
        await client.query("BEGIN");
        if (inspection !== undefined) {
          const item = inspection as JsonRecord;
          const updatedAt =
            typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString();
          await client.query(
            `UPDATE inspections SET is_active = FALSE
              WHERE user_id = $1 AND is_active = TRUE AND id <> $2`,
            [user.sub, item.id],
          );
          await client.query(
            `INSERT INTO inspections
              (user_id, id, vehicle_type, vehicle, checklist, mandatory_photos,
               current_step, current_section, is_active, started_at, completed_at, updated_at)
             VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, TRUE, $9, $10, $11)
             ON CONFLICT (user_id, id) DO UPDATE SET
               vehicle_type = EXCLUDED.vehicle_type,
               vehicle = EXCLUDED.vehicle,
               checklist = EXCLUDED.checklist,
               mandatory_photos = EXCLUDED.mandatory_photos,
               current_step = EXCLUDED.current_step,
               current_section = EXCLUDED.current_section,
               is_active = TRUE,
               started_at = EXCLUDED.started_at,
               completed_at = EXCLUDED.completed_at,
               updated_at = EXCLUDED.updated_at`,
            [
              user.sub,
              item.id,
              item.vehicleType,
              json(item.vehicle),
              json(item.checklist),
              json(item.mandatoryPhotos),
              typeof item.currentStep === "number" ? item.currentStep : 0,
              typeof item.currentSection === "number" ? item.currentSection : 0,
              item.startedAt,
              item.completedAt,
              updatedAt,
            ],
          );
        }
        if (vehicleDefaults !== undefined) {
          const details = vehicleDefaults as JsonRecord;
          await client.query(
            `INSERT INTO vehicle_defaults (user_id, vehicle_type, details, updated_at)
             VALUES ($1, $2, $3::jsonb, NOW())
             ON CONFLICT (user_id, vehicle_type) DO UPDATE SET
               details = EXCLUDED.details, updated_at = NOW()`,
            [user.sub, details.vehicleType, json(details)],
          );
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

    if (req.method === "DELETE") {
      await db.query(
        "DELETE FROM inspections WHERE user_id = $1 AND is_active = TRUE",
        [user.sub],
      );
      return res.status(200).json({ ok: true });
    }

    res.setHeader("Allow", "GET, PUT, DELETE");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    sendError(res, error);
  }
}
