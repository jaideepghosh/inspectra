import {
  ChecklistItem,
  InspectionData,
  InspectionChange,
  SavedReport,
  VehicleDetails,
  VehicleType,
} from "./types";
import {
  getDefaultChecklist,
  getDefaultMandatoryPhotos,
} from "./inspection-data";
import { idbDelete, idbGet, idbGetAll, idbPut } from "./idb";
import { deleteUnreferencedInspectionPhotos } from "./media-store";

const CURRENT_INSPECTION_KEY = "current-inspection";

function vehicleDefaultsKey(vehicleType: VehicleType): string {
  return `vehicle-defaults-${vehicleType}`;
}

export function createEmptyVehicleDetails(
  vehicleType: VehicleType = "motorcycle",
): VehicleDetails {
  return {
    vehicleType,
    brand: "",
    vin: "",
    engineNumber: "",
    model: "",
    color: "",
    dealerName: "",
    odometer: "",
  };
}

export function collectPhotoKeys(inspection: InspectionData): Set<string> {
  const keys = new Set<string>();
  for (const item of inspection.checklist) {
    if (item.photoKey) keys.add(item.photoKey);
  }
  for (const photo of inspection.mandatoryPhotos) {
    if (photo.photoKey) keys.add(photo.photoKey);
  }
  return keys;
}

export async function saveVehicleDetails(
  vehicle: VehicleDetails,
): Promise<void> {
  await idbPut("kv", vehicle, vehicleDefaultsKey(vehicle.vehicleType));
}

export async function loadVehicleDetails(
  vehicleType: VehicleType,
): Promise<VehicleDetails | null> {
  return idbGet<VehicleDetails>("kv", vehicleDefaultsKey(vehicleType));
}

export async function createNewInspection(
  vehicleType: VehicleType = "motorcycle",
): Promise<InspectionData> {
  const savedVehicle = await loadVehicleDetails(vehicleType);
  const data: InspectionData = {
    id: `insp-${Date.now()}`,
    vehicleType,
    vehicle: savedVehicle ?? createEmptyVehicleDetails(vehicleType),
    checklist: getDefaultChecklist(vehicleType),
    mandatoryPhotos: getDefaultMandatoryPhotos(vehicleType),
    startedAt: new Date().toISOString(),
    completedAt: null,
    currentStep: 0,
    currentSection: 0,
    updatedAt: new Date().toISOString(),
  };
  await saveInspection(data);
  return data;
}

export async function saveInspection(data: InspectionData): Promise<void> {
  await idbPut("kv", data, CURRENT_INSPECTION_KEY);
}

function isItemStatus(value: unknown): value is ChecklistItem["status"] {
  return value === "pending" || value === "pass" || value === "issue";
}

/** Repair inspections created with a different or older vehicle schema. */
export function normalizeInspectionData(data: InspectionData): InspectionData {
  const defaultChecklist = getDefaultChecklist(data.vehicleType);
  const existingChecklist = new Map(
    (Array.isArray(data.checklist) ? data.checklist : [])
      .filter((item): item is ChecklistItem => Boolean(item && typeof item.id === "string"))
      .map((item) => [item.id, item]),
  );
  const hasCanonicalChecklist =
    existingChecklist.size === defaultChecklist.length &&
    defaultChecklist.every(
      (item) => existingChecklist.get(item.id)?.section === item.section,
    );
  const checklist = hasCanonicalChecklist
    ? data.checklist
    : defaultChecklist.map((item) => {
        const existing = existingChecklist.get(item.id);
        return existing
          ? {
              ...item,
              status: isItemStatus(existing.status) ? existing.status : item.status,
              comment: typeof existing.comment === "string" ? existing.comment : item.comment,
              photoKey: typeof existing.photoKey === "string" ? existing.photoKey : null,
            }
          : item;
      });

  const defaultPhotos = getDefaultMandatoryPhotos(data.vehicleType);
  const existingPhotos = new Map(
    (Array.isArray(data.mandatoryPhotos) ? data.mandatoryPhotos : [])
      .filter((photo) => Boolean(photo && typeof photo.id === "string"))
      .map((photo) => [photo.id, photo]),
  );
  const hasCanonicalPhotos =
    existingPhotos.size === defaultPhotos.length &&
    defaultPhotos.every((photo) => existingPhotos.has(photo.id));
  const mandatoryPhotos = hasCanonicalPhotos
    ? data.mandatoryPhotos
    : defaultPhotos.map((photo) => ({
        ...photo,
        photoKey:
          typeof existingPhotos.get(photo.id)?.photoKey === "string"
            ? existingPhotos.get(photo.id)?.photoKey ?? null
            : null,
      }));

  if (checklist === data.checklist && mandatoryPhotos === data.mandatoryPhotos) {
    return data;
  }
  return { ...data, checklist, mandatoryPhotos };
}

export function stampInspection(data: InspectionData): InspectionData {
  return { ...data, updatedAt: new Date().toISOString() };
}

export async function loadInspection(): Promise<InspectionData | null> {
  const stored = await idbGet<InspectionData>("kv", CURRENT_INSPECTION_KEY);
  if (!stored) return null;
  const normalized = normalizeInspectionData(stored);
  if (normalized !== stored) await saveInspection(normalized);
  return normalized;
}

export async function clearInspection(): Promise<void> {
  const current = await loadInspection();
  await idbDelete("kv", CURRENT_INSPECTION_KEY);

  if (current) {
    const reports = await loadSavedReports();
    const retained = new Set<string>();
    for (const report of reports) {
      collectPhotoKeys(report.inspection).forEach((k) => retained.add(k));
    }
    await deleteUnreferencedInspectionPhotos(current.id, retained);
  }
}

export function applyVehicleDetails(
  data: InspectionData,
  vehicle: VehicleDetails,
): InspectionData {
  return { ...data, vehicleType: vehicle.vehicleType, vehicle };
}

export function applyChecklistItemUpdate(
  data: InspectionData,
  itemId: string,
  updates: Partial<Pick<ChecklistItem, "status" | "comment" | "photoKey">>,
): InspectionData {
  return {
    ...data,
    checklist: data.checklist.map((item) =>
      item.id === itemId ? { ...item, ...updates } : item,
    ),
  };
}

export function applyMandatoryPhotoUpdate(
  data: InspectionData,
  photoId: string,
  photoKey: string | null,
): InspectionData {
  return {
    ...data,
    mandatoryPhotos: data.mandatoryPhotos.map((p) =>
      p.id === photoId ? { ...p, photoKey } : p,
    ),
  };
}

export function applyInspectionChange(
  data: InspectionData,
  change: InspectionChange,
): InspectionData {
  if (change.path.kind === "vehicle") {
    const vehicle = { ...data.vehicle, [change.path.key]: change.value } as VehicleDetails;
    return {
      ...data,
      vehicle,
      vehicleType:
        change.path.key === "vehicleType"
          ? (change.value as VehicleType)
          : data.vehicleType,
    };
  }
  if (change.path.kind === "checklist") {
    return applyChecklistItemUpdate(data, change.path.itemId, {
      [change.path.key]: change.value,
    } as Partial<Pick<ChecklistItem, "status" | "comment" | "photoKey">>);
  }
  if (change.path.kind === "mandatoryPhoto") {
    return applyMandatoryPhotoUpdate(data, change.path.photoId, change.value);
  }
  return { ...data, completedAt: change.value };
}

export function getInspectionStats(data: InspectionData) {
  const total = data.checklist.length;
  const passed = data.checklist.filter((i) => i.status === "pass").length;
  const issues = data.checklist.filter((i) => i.status === "issue").length;
  const pending = data.checklist.filter((i) => i.status === "pending").length;
  const photosUploaded = data.mandatoryPhotos.filter((p) => p.photoKey).length;
  const totalPhotos = data.mandatoryPhotos.length;
  return { total, passed, issues, pending, photosUploaded, totalPhotos };
}

export async function loadSavedReports(): Promise<SavedReport[]> {
  const reports = await idbGetAll<SavedReport>("savedReports");
  return reports.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function replaceSavedReportsCache(
  reports: SavedReport[],
): Promise<void> {
  const existing = await idbGetAll<SavedReport>("savedReports");
  const pendingUpserts =
    (await idbGet<Record<string, SavedReport>>("kv", "pending-report-upserts")) ?? {};
  const pendingDeletes =
    (await idbGet<string[]>("kv", "pending-report-deletes")) ?? [];
  const merged = new Map(reports.map((report) => [report.id, report]));
  for (const local of existing) {
    const remote = merged.get(local.id);
    // Keep a locally newer report while an offline upsert is still retrying.
    if (
      !pendingDeletes.includes(local.id) &&
      (local.savedAt > (remote?.savedAt ?? "") || pendingUpserts[local.id])
    ) {
      merged.set(local.id, local);
    }
  }
  for (const report of existing) {
    await idbDelete("savedReports", report.id);
  }
  for (const report of merged.values()) {
    await idbPut("savedReports", report);
  }
}

export async function mergeRemoteInspectionState(
  remote: InspectionData | null,
): Promise<InspectionData | null> {
  const local = await loadInspection();
  if (!remote) return local;
  const normalizedRemote = normalizeInspectionData(remote);
  if (
    local?.updatedAt &&
    normalizedRemote.updatedAt &&
    local.updatedAt > normalizedRemote.updatedAt
  ) {
    return local;
  }
  await saveInspection(normalizedRemote);
  return normalizedRemote;
}

export async function saveReport(
  inspection: InspectionData,
): Promise<SavedReport> {
  const existing = await loadSavedReports();
  const duplicate = existing.find((r) => r.inspection.id === inspection.id);
  const report: SavedReport = {
    id: duplicate?.id ?? `report-${Date.now()}`,
    savedAt: new Date().toISOString(),
    inspection,
  };
  await idbPut("savedReports", report);
  return report;
}

export async function deleteSavedReport(reportId: string): Promise<void> {
  const reports = await loadSavedReports();
  const target = reports.find((r) => r.id === reportId);
  await idbDelete("savedReports", reportId);

  if (target) {
    const active = await loadInspection();
    const retained = new Set<string>();
    if (active) {
      collectPhotoKeys(active).forEach((k) => retained.add(k));
    }
    for (const report of reports) {
      if (report.id !== reportId) {
        collectPhotoKeys(report.inspection).forEach((k) => retained.add(k));
      }
    }
    await deleteUnreferencedInspectionPhotos(target.inspection.id, retained);
  }
}
