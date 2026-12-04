import { getAuthToken } from "./auth-token";
import {
  idbDelete,
  idbGet,
  idbPut,
} from "./idb";
import type { InspectionData, SavedReport, VehicleDetails, VehicleType } from "./types";

const PENDING_INSPECTION_KEY = "pending-inspection-sync";
const PENDING_INSPECTION_DELETE_KEY = "pending-inspection-delete";
const PENDING_REPORT_UPSERTS_KEY = "pending-report-upserts";
const PENDING_REPORT_DELETES_KEY = "pending-report-deletes";
const PENDING_DEFAULTS_KEY = "pending-defaults-sync";

export interface RemoteState {
  activeInspection: InspectionData | null;
  vehicleDefaults: Record<VehicleType, VehicleDetails | null>;
  reports: SavedReport[];
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

async function authorizedFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response | null> {
  if (!isOnline() || typeof fetch !== "function") return null;
  const token = await getAuthToken();
  if (!token) return null;
  try {
    return await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    return null;
  }
}

async function putInspectionQueue(value: InspectionData): Promise<void> {
  await idbPut("kv", value, PENDING_INSPECTION_KEY);
  await idbDelete("kv", PENDING_INSPECTION_DELETE_KEY);
}

export async function syncActiveInspectionToRemote(
  inspection: InspectionData,
): Promise<boolean> {
  const response = await authorizedFetch("/api/inspections", {
    method: "PUT",
    body: JSON.stringify({ inspection }),
  });
  if (!response?.ok) {
    await putInspectionQueue(inspection);
    return false;
  }
  await idbDelete("kv", PENDING_INSPECTION_KEY);
  return true;
}

export async function deleteActiveInspectionRemote(): Promise<boolean> {
  const response = await authorizedFetch("/api/inspections", { method: "DELETE" });
  if (!response?.ok) {
    await idbPut("kv", true, PENDING_INSPECTION_DELETE_KEY);
    return false;
  }
  await idbDelete("kv", PENDING_INSPECTION_DELETE_KEY);
  await idbDelete("kv", PENDING_INSPECTION_KEY);
  return true;
}

export async function syncVehicleDefaultsToRemote(
  vehicle: VehicleDetails,
): Promise<boolean> {
  const response = await authorizedFetch("/api/inspections", {
    method: "PUT",
    body: JSON.stringify({ vehicleDefaults: vehicle }),
  });
  if (!response?.ok) {
    const pending =
      (await idbGet<Record<string, VehicleDetails>>("kv", PENDING_DEFAULTS_KEY)) ?? {};
    pending[vehicle.vehicleType] = vehicle;
    await idbPut("kv", pending, PENDING_DEFAULTS_KEY);
    return false;
  }
  const pending =
    (await idbGet<Record<string, VehicleDetails>>("kv", PENDING_DEFAULTS_KEY)) ?? {};
  delete pending[vehicle.vehicleType];
  await idbPut("kv", pending, PENDING_DEFAULTS_KEY);
  return true;
}

export async function syncSavedReportToRemote(report: SavedReport): Promise<boolean> {
  const response = await authorizedFetch("/api/reports", {
    method: "POST",
    body: JSON.stringify({ report }),
  });
  if (!response?.ok) {
    const pending =
      (await idbGet<Record<string, SavedReport>>("kv", PENDING_REPORT_UPSERTS_KEY)) ?? {};
    pending[report.id] = report;
    await idbPut("kv", pending, PENDING_REPORT_UPSERTS_KEY);
    return false;
  }
  const pending =
    (await idbGet<Record<string, SavedReport>>("kv", PENDING_REPORT_UPSERTS_KEY)) ?? {};
  delete pending[report.id];
  await idbPut("kv", pending, PENDING_REPORT_UPSERTS_KEY);
  return true;
}

export async function deleteSavedReportRemote(reportId: string): Promise<boolean> {
  const response = await authorizedFetch(
    `/api/reports?id=${encodeURIComponent(reportId)}`,
    { method: "DELETE" },
  );
  if (!response?.ok) {
    const pending =
      (await idbGet<string[]>("kv", PENDING_REPORT_DELETES_KEY)) ?? [];
    await idbPut(
      "kv",
      Array.from(new Set([...pending, reportId])),
      PENDING_REPORT_DELETES_KEY,
    );
    return false;
  }
  const pending =
    (await idbGet<string[]>("kv", PENDING_REPORT_DELETES_KEY)) ?? [];
  await idbPut(
    "kv",
    pending.filter((id) => id !== reportId),
    PENDING_REPORT_DELETES_KEY,
  );
  return true;
}

export async function flushPendingDataSync(): Promise<void> {
  if (!isOnline() || !(await getAuthToken())) return;

  const pendingDelete = await idbGet<boolean>("kv", PENDING_INSPECTION_DELETE_KEY);
  if (pendingDelete) await deleteActiveInspectionRemote();

  const pendingInspection = await idbGet<InspectionData>("kv", PENDING_INSPECTION_KEY);
  if (pendingInspection) await syncActiveInspectionToRemote(pendingInspection);

  const pendingDefaults =
    (await idbGet<Record<string, VehicleDetails>>("kv", PENDING_DEFAULTS_KEY)) ?? {};
  for (const vehicle of Object.values(pendingDefaults)) {
    await syncVehicleDefaultsToRemote(vehicle);
  }

  const pendingReports =
    (await idbGet<Record<string, SavedReport>>("kv", PENDING_REPORT_UPSERTS_KEY)) ?? {};
  for (const report of Object.values(pendingReports)) {
    await syncSavedReportToRemote(report);
  }

  const pendingDeletes =
    (await idbGet<string[]>("kv", PENDING_REPORT_DELETES_KEY)) ?? [];
  for (const reportId of pendingDeletes) {
    await deleteSavedReportRemote(reportId);
  }
}

export async function pullRemoteState(): Promise<RemoteState | null> {
  const [inspectionResponse, reportsResponse] = await Promise.all([
    authorizedFetch("/api/inspections"),
    authorizedFetch("/api/reports"),
  ]);
  if (!inspectionResponse?.ok || !reportsResponse?.ok) return null;

  try {
    const inspection = (await inspectionResponse.json()) as {
      activeInspection?: InspectionData | null;
      vehicleDefaults?: Record<VehicleType, VehicleDetails | null>;
    };
    const reports = (await reportsResponse.json()) as { reports?: SavedReport[] };
    return {
      activeInspection: inspection.activeInspection ?? null,
      vehicleDefaults: {
        motorcycle: inspection.vehicleDefaults?.motorcycle ?? null,
        car: inspection.vehicleDefaults?.car ?? null,
      },
      reports: reports.reports ?? [],
    };
  } catch {
    return null;
  }
}
