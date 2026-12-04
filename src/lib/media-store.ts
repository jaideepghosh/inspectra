import { getAuthToken, hasAuthTokenProvider } from "./auth-token";
import { idbDelete, idbGet, idbGetAllKeys, idbPut } from "./idb";

/**
 * Hybrid media storage layer:
 * 1. Compresses captured images in-browser and persists Blobs locally in IndexedDB
 *    for instant offline capture and PDF generation.
 * 2. Syncs photos directly with Tigris object storage via Auth0-authenticated
 *    Vercel presigned URLs (/api/photos/presign and /api/photos), with offline
 *    retry queues stored in IndexedDB.
 */

const PENDING_UPLOADS_KEY = "pending-photo-uploads";
const PENDING_DELETES_KEY = "pending-photo-deletes";

const objectUrlCache = new Map<string, string>();
let syncInFlight: Promise<void> | null = null;

export function buildPhotoKey(inspectionId: string, itemId: string): string {
  return `${inspectionId}/${itemId}`;
}

export function getCachedPhotoObjectUrl(photoKey: string | null): string | null {
  if (!photoKey) return null;
  return objectUrlCache.get(photoKey) ?? null;
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

async function getPendingUploads(): Promise<Record<string, string>> {
  return (await idbGet<Record<string, string>>("kv", PENDING_UPLOADS_KEY)) ?? {};
}

async function setPendingUploads(map: Record<string, string>): Promise<void> {
  await idbPut("kv", map, PENDING_UPLOADS_KEY);
}

async function getPendingDeletes(): Promise<string[]> {
  return (await idbGet<string[]>("kv", PENDING_DELETES_KEY)) ?? [];
}

async function setPendingDeletes(keys: string[]): Promise<void> {
  await idbPut("kv", keys, PENDING_DELETES_KEY);
}

async function queuePendingUpload(
  photoKey: string,
  contentType: string,
): Promise<void> {
  if (!hasAuthTokenProvider()) return;
  const uploads = await getPendingUploads();
  uploads[photoKey] = contentType;
  await setPendingUploads(uploads);

  // If user retook a photo with the same key while offline, cancel stale delete
  const deletes = await getPendingDeletes();
  if (deletes.includes(photoKey)) {
    await setPendingDeletes(deletes.filter((k) => k !== photoKey));
  }
}

async function unqueuePendingUpload(photoKey: string): Promise<void> {
  const uploads = await getPendingUploads();
  if (photoKey in uploads) {
    delete uploads[photoKey];
    await setPendingUploads(uploads);
  }
}

async function queuePendingDeletes(photoKeys: string[]): Promise<void> {
  if (!hasAuthTokenProvider() || photoKeys.length === 0) return;
  const existing = await getPendingDeletes();
  const merged = Array.from(new Set([...existing, ...photoKeys]));
  await setPendingDeletes(merged);
}

async function requestPresignedUrl(
  action: "put" | "get",
  photoKey: string,
  contentType?: string,
): Promise<string | null> {
  if (typeof fetch !== "function" || !isOnline()) return null;
  const token = await getAuthToken();
  if (!token) return null;

  try {
    const res = await fetch("/api/photos/presign", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        action === "put"
          ? { action, photoKey, contentType: contentType || "image/jpeg" }
          : { action, photoKey },
      ),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return data.url ?? null;
  } catch {
    return null;
  }
}

async function uploadPhotoToTigris(
  photoKey: string,
  blob: Blob,
): Promise<boolean> {
  const url = await requestPresignedUrl(
    "put",
    photoKey,
    blob.type || "image/jpeg",
  );
  if (!url) return false;

  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": blob.type || "image/jpeg",
      },
      body: blob,
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchPhotoFromTigris(photoKey: string): Promise<Blob | null> {
  const url = await requestPresignedUrl("get", photoKey);
  if (!url) return null;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    await idbPut("photos", blob, photoKey);
    return blob;
  } catch {
    return null;
  }
}

async function deletePhotosFromTigris(photoKeys: string[]): Promise<boolean> {
  if (photoKeys.length === 0) return true;
  if (typeof fetch !== "function" || !isOnline()) return false;
  const token = await getAuthToken();
  if (!token) return false;

  try {
    const res = await fetch("/api/photos", {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ photoKeys }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Resize and JPEG-compress a captured image in the browser to keep storage,
 * Tigris transfers, and PDF generation fast and compact (~150-300 KB).
 */
export async function compressImage(
  file: Blob,
  maxDimension = 1600,
  quality = 0.8,
): Promise<Blob> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return file;
  }

  let objectUrl: string | null = null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      objectUrl = URL.createObjectURL(file);
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality),
    );
    return compressed ?? file;
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function savePhotoFile(photoKey: string, file: Blob): Promise<string> {
  const compressed = await compressImage(file);
  await idbPut("photos", compressed, photoKey);

  const prevUrl = objectUrlCache.get(photoKey);
  if (
    prevUrl &&
    typeof URL !== "undefined" &&
    typeof URL.revokeObjectURL === "function"
  ) {
    URL.revokeObjectURL(prevUrl);
  }

  const nextUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(compressed)
      : "";

  if (nextUrl) {
    objectUrlCache.set(photoKey, nextUrl);
  }

  if (hasAuthTokenProvider()) {
    await queuePendingUpload(photoKey, compressed.type || "image/jpeg");
    void uploadPhotoToTigris(photoKey, compressed).then((ok) => {
      if (ok) {
        void unqueuePendingUpload(photoKey);
      }
    });
  }

  return nextUrl;
}

export async function getPhotoBlob(photoKey: string): Promise<Blob | null> {
  const localBlob = await idbGet<Blob>("photos", photoKey);
  if (localBlob) return localBlob;

  return fetchPhotoFromTigris(photoKey);
}

export async function getPhotoObjectUrl(photoKey: string): Promise<string | null> {
  const cached = objectUrlCache.get(photoKey);
  if (cached) return cached;

  const blob = await getPhotoBlob(photoKey);
  if (!blob) return null;

  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }

  const url = URL.createObjectURL(blob);
  objectUrlCache.set(photoKey, url);
  return url;
}

async function readBlobAsUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  return new Uint8Array(buffer);
}

export async function getPhotoBytes(
  photoKey: string,
): Promise<{ bytes: Uint8Array; format: "JPEG" | "PNG" } | null> {
  const blob = await getPhotoBlob(photoKey);
  if (!blob) return null;

  return {
    bytes: await readBlobAsUint8Array(blob),
    format: blob.type === "image/png" ? "PNG" : "JPEG",
  };
}

export async function deletePhoto(photoKey: string): Promise<void> {
  const cached = objectUrlCache.get(photoKey);
  if (
    cached &&
    typeof URL !== "undefined" &&
    typeof URL.revokeObjectURL === "function"
  ) {
    URL.revokeObjectURL(cached);
  }
  objectUrlCache.delete(photoKey);
  await idbDelete("photos", photoKey);
  await unqueuePendingUpload(photoKey);

  if (hasAuthTokenProvider()) {
    const deleted = await deletePhotosFromTigris([photoKey]);
    if (!deleted) {
      await queuePendingDeletes([photoKey]);
    }
  }
}

export async function deleteUnreferencedInspectionPhotos(
  inspectionId: string,
  retainedPhotoKeys: Set<string>,
): Promise<void> {
  const prefix = `${inspectionId}/`;
  const allKeys = await idbGetAllKeys("photos");
  const targets = allKeys.filter(
    (key) => key.startsWith(prefix) && !retainedPhotoKeys.has(key),
  );
  if (targets.length === 0) return;

  for (const key of targets) {
    const cached = objectUrlCache.get(key);
    if (
      cached &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(cached);
    }
    objectUrlCache.delete(key);
    await idbDelete("photos", key);
    await unqueuePendingUpload(key);
  }

  if (hasAuthTokenProvider()) {
    const deleted = await deletePhotosFromTigris(targets);
    if (!deleted) {
      await queuePendingDeletes(targets);
    }
  }
}

export async function flushPendingPhotoSync(): Promise<void> {
  if (!hasAuthTokenProvider() || !isOnline()) return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const pendingDeletes = await getPendingDeletes();
      if (pendingDeletes.length > 0) {
        const deleted = await deletePhotosFromTigris(pendingDeletes);
        if (deleted) {
          await setPendingDeletes([]);
        }
      }

      const pendingUploads = await getPendingUploads();
      const entries = Object.keys(pendingUploads);
      if (entries.length === 0) return;

      const remaining = { ...pendingUploads };
      for (const photoKey of entries) {
        const blob = await idbGet<Blob>("photos", photoKey);
        if (!blob) {
          delete remaining[photoKey];
          continue;
        }
        const ok = await uploadPhotoToTigris(photoKey, blob);
        if (ok) {
          delete remaining[photoKey];
        }
      }
      await setPendingUploads(remaining);
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export function clearPhotoObjectUrlCache(): void {
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    objectUrlCache.forEach((url) => URL.revokeObjectURL(url));
  }
  objectUrlCache.clear();
}
