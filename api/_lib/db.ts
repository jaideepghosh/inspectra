import { Pool } from "pg";

export class DatabaseConfigError extends Error {
  status = 500;

  constructor(message = "Database connection is not configured.") {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

let pool: Pool | null = null;
let schemaPromise: Promise<void> | null = null;

function getConnectionString(): string {
  const value =
    process.env.DATABASE_CONNECTION_STRING ||
    process.env.POSTGRES_URL ||
    process.env.SUPABASE_DB_URL;
  if (!value) throw new DatabaseConfigError();
  return value;
}

export function getDb(): Pool {
  if (pool) return pool;

  const connectionString = getConnectionString();
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new DatabaseConfigError("Database connection string is invalid.");
  }

  if (
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !parsed.hostname ||
    !parsed.username
  ) {
    throw new DatabaseConfigError(
      "Database connection string must be a valid PostgreSQL URI with a username. URL-encode special characters in the password.",
    );
  }

  pool = new Pool({
    connectionString,
    max: 3,
    ssl:
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"
        ? false
        : { rejectUnauthorized: false },
  });
  return pool;
}

export async function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const db = getDb();
      await db.query(`
        CREATE TABLE IF NOT EXISTS inspections (
          user_id TEXT NOT NULL,
          id TEXT NOT NULL,
          vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('car', 'motorcycle')),
          vehicle JSONB NOT NULL,
          checklist JSONB NOT NULL,
          mandatory_photos JSONB NOT NULL,
          current_step INTEGER NOT NULL DEFAULT 0,
          current_section INTEGER NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          is_draft BOOLEAN NOT NULL DEFAULT TRUE,
          started_at TIMESTAMPTZ NOT NULL,
          completed_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          revision BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (user_id, id)
        );
        ALTER TABLE inspections ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE inspections ADD COLUMN IF NOT EXISTS is_draft BOOLEAN;
        UPDATE inspections SET is_draft = TRUE WHERE is_draft IS NULL;
        ALTER TABLE inspections ALTER COLUMN is_draft SET DEFAULT TRUE;
        ALTER TABLE inspections ALTER COLUMN is_draft SET NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS inspections_one_active_per_user
          ON inspections (user_id) WHERE is_active = TRUE;
        CREATE INDEX IF NOT EXISTS inspections_user_drafts_idx
          ON inspections (user_id, updated_at DESC) WHERE is_draft = TRUE;
        CREATE TABLE IF NOT EXISTS saved_reports (
          user_id TEXT NOT NULL,
          id TEXT NOT NULL,
          inspection_id TEXT NOT NULL,
          saved_at TIMESTAMPTZ NOT NULL,
          inspection JSONB NOT NULL,
          PRIMARY KEY (user_id, id),
          UNIQUE (user_id, inspection_id)
        );
        CREATE TABLE IF NOT EXISTS vehicle_defaults (
          user_id TEXT NOT NULL,
          vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('car', 'motorcycle')),
          details JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, vehicle_type)
        );
        CREATE TABLE IF NOT EXISTS inspection_members (
          inspection_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (inspection_id, user_id)
        );
        CREATE INDEX IF NOT EXISTS inspection_members_user_idx
          ON inspection_members (user_id, inspection_id);
        CREATE TABLE IF NOT EXISTS inspection_changes (
          inspection_id TEXT NOT NULL,
          revision BIGINT NOT NULL,
          mutation_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          field_path TEXT NOT NULL,
          value JSONB NOT NULL,
          changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (inspection_id, revision),
          UNIQUE (inspection_id, mutation_id)
        );
        CREATE INDEX IF NOT EXISTS inspection_changes_poll_idx
          ON inspection_changes (inspection_id, revision);
        INSERT INTO inspection_members (inspection_id, user_id)
        SELECT id, user_id FROM inspections
        ON CONFLICT (inspection_id, user_id) DO NOTHING;
      `);
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}
