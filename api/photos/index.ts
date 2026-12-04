import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { AuthError, verifyAuth0Request } from "../_lib/auth";
import {
  buildTigrisObjectKey,
  getTigrisConfig,
  TigrisConfigError,
  validatePhotoKey,
} from "../_lib/tigris";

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
    const objectKeys = photoKeys.map((k) =>
      buildTigrisObjectKey(user.safeUserId, k),
    );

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
