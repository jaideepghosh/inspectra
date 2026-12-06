/**
 * Lightweight typed IndexedDB wrapper for Inspectra.
 * Stores active inspection state, saved reports, per-type defaults, and compressed photo Blobs.
 */

const DB_NAME = "inspectra-pdi";
const DB_VERSION = 2;

export type StoreName = "kv" | "savedReports" | "photos" | "drafts";

let dbPromise: Promise<IDBDatabase> | null = null;

// In-memory fallback for non-browser test environments (e.g. Node / jsdom without indexedDB)
const memoryStores: Record<StoreName, Map<string, unknown>> = {
  kv: new Map(),
  savedReports: new Map(),
  photos: new Map(),
  drafts: new Map(),
};

function hasIndexedDB(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("kv")) {
        db.createObjectStore("kv");
      }
      if (!db.objectStoreNames.contains("savedReports")) {
        db.createObjectStore("savedReports", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("photos")) {
        db.createObjectStore("photos");
      }
      if (!db.objectStoreNames.contains("drafts")) {
        db.createObjectStore("drafts", { keyPath: "id" });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });

  return dbPromise;
}

function runRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(store: StoreName, key: string): Promise<T | null> {
  if (!hasIndexedDB()) {
    return (memoryStores[store].get(key) as T | undefined) ?? null;
  }
  const db = await openDB();
  const tx = db.transaction(store, "readonly");
  const result = await runRequest<T | undefined>(tx.objectStore(store).get(key));
  return result ?? null;
}

export async function idbPut<T>(
  store: StoreName,
  value: T,
  key?: string,
): Promise<void> {
  if (!hasIndexedDB()) {
    const mapKey =
      key ?? (value as { id?: string } | null)?.id ?? String(Date.now());
    memoryStores[store].set(mapKey, value);
    return;
  }
  const db = await openDB();
  const tx = db.transaction(store, "readwrite");
  const objectStore = tx.objectStore(store);
  if (key !== undefined) {
    await runRequest(objectStore.put(value, key));
  } else {
    await runRequest(objectStore.put(value));
  }
}

export async function idbDelete(store: StoreName, key: string): Promise<void> {
  if (!hasIndexedDB()) {
    memoryStores[store].delete(key);
    return;
  }
  const db = await openDB();
  const tx = db.transaction(store, "readwrite");
  await runRequest(tx.objectStore(store).delete(key));
}

export async function idbGetAll<T>(store: StoreName): Promise<T[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryStores[store].values()) as T[];
  }
  const db = await openDB();
  const tx = db.transaction(store, "readonly");
  return runRequest<T[]>(tx.objectStore(store).getAll());
}

export async function idbGetAllKeys(store: StoreName): Promise<string[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryStores[store].keys());
  }
  const db = await openDB();
  const tx = db.transaction(store, "readonly");
  const keys = await runRequest<IDBValidKey[]>(tx.objectStore(store).getAllKeys());
  return keys.map(String);
}

/** Test-only helper to clear all stores cleanly between unit tests. */
export async function clearAllStoresForTesting(): Promise<void> {
  if (!hasIndexedDB()) {
    memoryStores.kv.clear();
    memoryStores.savedReports.clear();
    memoryStores.photos.clear();
    return;
  }
  const db = await openDB();
  const tx = db.transaction(["kv", "savedReports", "photos", "drafts"], "readwrite");
  await Promise.all([
    runRequest(tx.objectStore("kv").clear()),
    runRequest(tx.objectStore("savedReports").clear()),
    runRequest(tx.objectStore("photos").clear()),
    runRequest(tx.objectStore("drafts").clear()),
  ]);
}
