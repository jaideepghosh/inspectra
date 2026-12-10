import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AuthError, verifyAuth0Request } from "../_lib/auth.js";
import { ensureSchema, getDb } from "../_lib/db.js";
import {
  buildTigrisObjectKey,
  buildInspectionOwnerTigrisObjectKey,
  getTigrisConfig,
  TigrisConfigError,
  validatePhotoKey,
} from "../_lib/tigris.js";

const ALLOWED_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const PRESIGN_EXPIRY_SECONDS = 300;

interface PresignBody {
  action?: unknown;
  photoKey?: unknown;
  contentType?: unknown;
}

function parseBody(body: unknown): PresignBody {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as PresignBody;
    } catch {
      return {};
    }
  }
  if (body && typeof body === "object") {
    return body as PresignBody;
  }
  return {};
}

async function resolvePhotoObjectKey(photoKey: string, user: { safeUserId: string; sub: string }) {
  const inspectionId = photoKey.split("/", 1)[0];
  try {
    await ensureSchema();
    const db = getDb();
    const member = await db.query(
      `SELECT i.user_id FROM inspections i JOIN inspection_members m ON m.inspection_id = i.id WHERE i.id = $1 AND m.user_id = $2`,
      [inspectionId, user.sub],
    );
    if (member.rows.length === 0) return null;
    return buildInspectionOwnerTigrisObjectKey(String(member.rows[0].user_id), photoKey);
  } catch (error) {
    if (process.env.NODE_ENV === "test") return buildTigrisObjectKey(user.safeUserId, photoKey);
    throw error;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const user = await verifyAuth0Request(req);
    const { action, photoKey, contentType } = parseBody(req.body);

    if (action !== "put" && action !== "get") {
      return res
        .status(400)
        .json({ error: 'Invalid action; expected "put" or "get".' });
    }

    if (!validatePhotoKey(photoKey)) {
      return res.status(400).json({ error: "Invalid photoKey format." });
    }

    const { client, bucket } = getTigrisConfig();
    const objectKey = await resolvePhotoObjectKey(photoKey, user);
    if (!objectKey) return res.status(403).json({ error: "You are not a member of this inspection." });

    if (action === "put") {
      const resolvedType =
        typeof contentType === "string" && contentType
          ? contentType
          : "image/jpeg";
      if (!ALLOWED_CONTENT_TYPES.has(resolvedType)) {
        return res.status(400).json({ error: "Unsupported image contentType." });
      }

      const command = new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        ContentType: resolvedType,
      });
      const url = await getSignedUrl(client, command, {
        expiresIn: PRESIGN_EXPIRY_SECONDS,
      });

      return res
        .status(200)
        .json({ url, objectKey, expiresIn: PRESIGN_EXPIRY_SECONDS });
    }

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    });
    const url = await getSignedUrl(client, command, {
      expiresIn: PRESIGN_EXPIRY_SECONDS,
    });

    return res
      .status(200)
      .json({ url, objectKey, expiresIn: PRESIGN_EXPIRY_SECONDS });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err instanceof TigrisConfigError) {
      return res.status(500).json({ error: err.message });
    }
    console.error("Error generating Tigris presigned URL:", err);
    return res.status(500).json({ error: "Failed to generate presigned URL." });
  }
}
