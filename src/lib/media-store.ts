import { idbDelete, idbGet, idbGetAllKeys, idbPut } from "./idb";

/**
 * Local media storage layer backed by IndexedDB Blobs + client-side image compression.
 *
 * TODO(post-MVP: Cloudflare R2):
 * Replace or extend these functions with an authenticated Cloudflare Worker client:
 * - savePhotoFile(): Keep local IndexedDB write for offline-first capture, then queue
 *   PUT `${WORKER_URL}/photos/${photoKey}` with `Authorization: Bearer <auth0Token>`
 *   so the Worker executes `env.R2_BUCKET.put(r2Key, body)`.
 * - getPhotoBlob() / getPhotoBytes(): Check IndexedDB first; on cache miss (e.g.
 *   viewing a report from another device), fetch from GET `${WORKER_URL}/photos/${photoKey}`.
 * - deletePhoto(): Delete from IndexedDB and send DELETE `${WORKER_URL}/photos/${photoKey}`.
 */

const objectUrlCache = new Map<string, string>();

export function buildPhotoKey(inspectionId: string, itemId: string): string {
  return `${inspectionId}/${itemId}`;
}

export function getCachedPhotoObjectUrl(photoKey: string | null): string | null {
  if (!photoKey) return null;
  return objectUrlCache.get(photoKey) ?? null;
}

/**
 * Resize and JPEG-compress a captured image in the browser to keep storage and PDF
 * generation fast and compact (~150-300 KB vs multi-MB raw camera files).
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

  // TODO(post-MVP: Cloudflare R2): Trigger background upload to Worker here:
  // await uploadToR2Worker(photoKey, compressed, auth0Token);

  const prevUrl = objectUrlCache.get(photoKey);
  if (prevUrl && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(prevUrl);
  }

  const nextUrl =
    typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
      ? URL.createObjectURL(compressed)
      : "";

  if (nextUrl) {
    objectUrlCache.set(photoKey, nextUrl);
  }
  return nextUrl;
}

export async function getPhotoBlob(photoKey: string): Promise<Blob | null> {
  const localBlob = await idbGet<Blob>("photos", photoKey);
  if (localBlob) return localBlob;

  // TODO(post-MVP: Cloudflare R2): Fallback to authenticated R2 Worker GET here:
  // const remoteBlob = await fetchFromR2Worker(photoKey, auth0Token);
  // if (remoteBlob) { await idbPut("photos", remoteBlob, photoKey); return remoteBlob; }

  return null;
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
  if (cached && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    URL.revokeObjectURL(cached);
  }
  objectUrlCache.delete(photoKey);
  await idbDelete("photos", photoKey);

  // TODO(post-MVP: Cloudflare R2): Send DELETE request to Worker for photoKey.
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
  await Promise.all(targets.map((key) => deletePhoto(key)));
}

export function clearPhotoObjectUrlCache(): void {
  if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    objectUrlCache.forEach((url) => URL.revokeObjectURL(url));
  }
  objectUrlCache.clear();
}
