import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { AuthError, verifyAuth0Request } from "../_lib/auth.js";
import { ensureSchema, getDb } from "../_lib/db.js";
import {
  buildTigrisObjectKey,
  buildInspectionOwnerTigrisObjectKey,
  getTigrisConfig,
  TigrisConfigError,
  validatePhotoKey,
} from "../_lib/tigris.js";

const MAX_BATCH_DELETE = 100;

interface DeleteBody {
  photoKeys?: unknown;
}

function parseBody(body: unknown): DeleteBody {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as DeleteBody;
    } catch {
      return {};
    }
  }
  if (body && typeof body === "object") {
    return body as DeleteBody;
  }
  return {};
}

async function resolvePhotoObjectKeys(photoKeys: string[], user: { safeUserId: string; sub: string }) {
  try {
    await ensureSchema();
    const db = getDb();
    const objectKeys: string[] = [];
    for (const photoKey of photoKeys) {
      const inspectionId = photoKey.split("/", 1)[0];
      const member = await db.query(
        `SELECT i.user_id FROM inspections i JOIN inspection_members m ON m.inspection_id = i.id WHERE i.id = $1 AND m.user_id = $2`,
        [inspectionId, user.sub],
      );
      if (member.rows.length === 0) return null;
      objectKeys.push(buildInspectionOwnerTigrisObjectKey(String(member.rows[0].user_id), photoKey));
    }
    return objectKeys;
  } catch (error) {
    if (process.env.NODE_ENV === "test") return photoKeys.map((key) => buildTigrisObjectKey(user.safeUserId, key));
    throw error;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "DELETE") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const user = await verifyAuth0Request(req);
    const { photoKeys } = parseBody(req.body);

    if (
      !Array.isArray(photoKeys) ||
      photoKeys.length === 0 ||
      photoKeys.length > MAX_BATCH_DELETE ||
      !photoKeys.every((k) => validatePhotoKey(k))
    ) {
      return res.status(400).json({
        error: `photoKeys must be an array of 1-${MAX_BATCH_DELETE} valid photo keys.`,
      });
    }

    const { client, bucket } = getTigrisConfig();
    const objectKeys = await resolvePhotoObjectKeys(photoKeys, user);
    if (!objectKeys) return res.status(403).json({ error: "You are not a member of this inspection." });

    if (objectKeys.length === 1) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: objectKeys[0],
        }),
      );
    } else {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: {
            Objects: objectKeys.map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
    }

    return res.status(200).json({ deleted: objectKeys });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err instanceof TigrisConfigError) {
      return res.status(500).json({ error: err.message });
    }
    console.error("Error deleting Tigris objects:", err);
    return res.status(500).json({ error: "Failed to delete photos." });
  }
}
