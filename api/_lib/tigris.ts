import { S3Client } from "@aws-sdk/client-s3";

const PHOTO_KEY_REGEX = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/;

export class TigrisConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TigrisConfigError";
  }
}

let cachedClient: S3Client | null = null;
let cachedSignature = "";

export function getTigrisConfig(): {
  client: S3Client;
  bucket: string;
} {
  const endpoint =
    process.env.TIGRIS_STORAGE_ENDPOINT ||
    process.env.AWS_ENDPOINT_URL_S3 ||
    process.env.AWS_ENDPOINT_URL ||
    "https://t3.storage.dev";
  const region = process.env.AWS_REGION || "auto";
  const accessKeyId =
    process.env.TIGRIS_STORAGE_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey =
    process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY ||
    process.env.AWS_SECRET_ACCESS_KEY;
  const bucket =
    process.env.TIGRIS_STORAGE_BUCKET ||
    process.env.TIGRIS_BUCKET_NAME ||
    process.env.AWS_S3_BUCKET_NAME;

  if (!accessKeyId || !secretAccessKey || !bucket) {
    throw new TigrisConfigError(
      "Missing Tigris credentials or bucket (TIGRIS_STORAGE_ACCESS_KEY_ID, TIGRIS_STORAGE_SECRET_ACCESS_KEY, TIGRIS_STORAGE_BUCKET).",
    );
  }

  const sig = `${endpoint}|${region}|${accessKeyId}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      region,
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });
    cachedSignature = sig;
  }

  return { client: cachedClient, bucket };
}

export function validatePhotoKey(photoKey: unknown): photoKey is string {
  return typeof photoKey === "string" && PHOTO_KEY_REGEX.test(photoKey);
}

export function buildTigrisObjectKey(
  safeUserId: string,
  photoKey: string,
): string {
  return `inspections/${safeUserId}/${photoKey}`;
}

export function buildSharedTigrisObjectKey(photoKey: string): string {
  return `shared-inspections/${photoKey}`;
}

export function buildInspectionOwnerTigrisObjectKey(
  ownerUserId: string,
  photoKey: string,
): string {
  const safeOwnerId = ownerUserId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return buildTigrisObjectKey(safeOwnerId, photoKey);
}
