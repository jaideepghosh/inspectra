import { getAuthToken } from "./auth-token";
import {
  idbDelete,
  idbGet,
  idbPut,
} from "./idb";
import type {
  InspectionData,
  InspectionPatchBatch,
  InspectionPatchResponse,
  InspectionDelta,
  InspectionChange,
  SavedReport,
  VehicleDetails,
  VehicleType,
} from "./types";

const PENDING_INSPECTION_KEY = "pending-inspection-sync";
const PENDING_INSPECTION_DELETE_KEY = "pending-inspection-delete";
const PENDING_DRAFT_UPSERTS_KEY = "pending-draft-upserts";
const PENDING_DRAFT_DELETES_KEY = "pending-draft-deletes";
const PENDING_REPORT_UPSERTS_KEY = "pending-report-upserts";
const PENDING_REPORT_DELETES_KEY = "pending-report-deletes";
const PENDING_DEFAULTS_KEY = "pending-defaults-sync";
const PENDING_COLLABORATIVE_PATCHES_KEY = "pending-collaborative-patches";
const PENDING_COLLABORATIVE_DELETES_KEY = "pending-collaborative-deletes";
let collaborativePatchInFlight: Promise<InspectionPatchResponse | null> | null = null;

export interface RemoteState {
  activeInspection: InspectionData | null;
  drafts: InspectionData[];
  vehicleDefaults: Record<VehicleType, VehicleDetails | null>;
  reports: SavedReport[];
}

export interface CollaborativeRemoteState {
  inspection: InspectionData | null;
  revision: number;
  changes: InspectionDelta[];
  retryAfterMs?: number;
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

export async function syncDraftToRemote(draft: InspectionData): Promise<boolean> {
  const response = await authorizedFetch("/api/drafts", {
    method: "PUT",
    body: JSON.stringify({ draft }),
  });
  if (!response?.ok) {
    const pending =
      (await idbGet<Record<string, InspectionData>>("kv", PENDING_DRAFT_UPSERTS_KEY)) ?? {};
    pending[draft.id] = draft;
    await idbPut("kv", pending, PENDING_DRAFT_UPSERTS_KEY);
    return false;
  }
  const pending =
    (await idbGet<Record<string, InspectionData>>("kv", PENDING_DRAFT_UPSERTS_KEY)) ?? {};
  delete pending[draft.id];
  await idbPut("kv", pending, PENDING_DRAFT_UPSERTS_KEY);
  const pendingDeletes = (await idbGet<string[]>("kv", PENDING_DRAFT_DELETES_KEY)) ?? [];
  await idbPut("kv", pendingDeletes.filter((id) => id !== draft.id), PENDING_DRAFT_DELETES_KEY);
  return true;
}

export async function deleteDraftRemote(draftId: string): Promise<boolean> {
  const response = await authorizedFetch(`/api/drafts?id=${encodeURIComponent(draftId)}`, {
    method: "DELETE",
  });
  if (!response?.ok) {
    const pending = (await idbGet<string[]>("kv", PENDING_DRAFT_DELETES_KEY)) ?? [];
    await idbPut("kv", Array.from(new Set([...pending, draftId])), PENDING_DRAFT_DELETES_KEY);
    return false;
  }
  const pending = (await idbGet<string[]>("kv", PENDING_DRAFT_DELETES_KEY)) ?? [];
  await idbPut("kv", pending.filter((id) => id !== draftId), PENDING_DRAFT_DELETES_KEY);
  const pendingUpserts =
    (await idbGet<Record<string, InspectionData>>("kv", PENDING_DRAFT_UPSERTS_KEY)) ?? {};
  delete pendingUpserts[draftId];
  await idbPut("kv", pendingUpserts, PENDING_DRAFT_UPSERTS_KEY);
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

  const pendingDraftDeletes = (await idbGet<string[]>("kv", PENDING_DRAFT_DELETES_KEY)) ?? [];
  for (const draftId of pendingDraftDeletes) await deleteDraftRemote(draftId);

  const pendingDrafts =
    (await idbGet<Record<string, InspectionData>>("kv", PENDING_DRAFT_UPSERTS_KEY)) ?? {};
  for (const draft of Object.values(pendingDrafts)) {
    if (!pendingDraftDeletes.includes(draft.id)) await syncDraftToRemote(draft);
  }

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
  await flushPendingCollaborativeDeletes();
  await flushPendingCollaborativePatches();
}

export async function pullRemoteState(): Promise<RemoteState | null> {
  const [inspectionResponse, draftsResponse, reportsResponse] = await Promise.all([
    authorizedFetch("/api/inspections"),
    authorizedFetch("/api/drafts"),
    authorizedFetch("/api/reports"),
  ]);
  if (!inspectionResponse?.ok || !draftsResponse?.ok || !reportsResponse?.ok) return null;

  try {
    const inspection = (await inspectionResponse.json()) as {
      activeInspection?: InspectionData | null;
      vehicleDefaults?: Record<VehicleType, VehicleDetails | null>;
    };
    const draftsBody = (await draftsResponse.json()) as { drafts?: InspectionData[] };
    const reports = (await reportsResponse.json()) as { reports?: SavedReport[] };
    return {
      activeInspection: inspection.activeInspection ?? null,
      drafts: draftsBody.drafts ?? [],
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

function collaborativePath(inspectionId: string, since?: number): string {
  const query = new URLSearchParams({ id: inspectionId });
  if (since !== undefined) query.set("since", String(since));
  return `/api/inspections?${query.toString()}`;
}

export async function joinCollaborativeInspection(
  inspectionId: string,
): Promise<boolean> {
  const response = await authorizedFetch(collaborativePath(inspectionId), {
    method: "POST",
  });
  return Boolean(response?.ok);
}

export async function pullCollaborativeInspection(
  inspectionId: string,
  since?: number,
): Promise<CollaborativeRemoteState | null> {
  const response = await authorizedFetch(collaborativePath(inspectionId, since));
  if (!response) return null;
  if (response.status === 204) {
    return { inspection: null, revision: since ?? 0, changes: [] };
  }
  if (response.status === 429) {
    const retryAfter = response.headers.get("Retry-After");
    const seconds = retryAfter ? Number(retryAfter) : NaN;
    return {
      inspection: null,
      revision: since ?? 0,
      changes: [],
      retryAfterMs: Number.isFinite(seconds) ? Math.max(1000, seconds * 1000) : 30000,
    };
  }
  if (!response.ok) return null;
  try {
    const body = (await response.json()) as {
      inspection?: InspectionData;
      revision?: number;
      changes?: Array<{
        revision: number;
        mutationId: string;
        path: InspectionChange["path"];
        value: string | null;
        changedAt: string;
      }>;
    };
    return {
      inspection: body.inspection ?? null,
      revision: Number(body.revision ?? since ?? 0),
      changes: (body.changes ?? []).map((change) => ({
        inspectionId,
        revision: Number(change.revision),
        changes: [
          {
            mutationId: change.mutationId,
            path: change.path,
            value: change.value,
            changedAt: change.changedAt,
          },
        ],
      })),
    };
  } catch {
    return null;
  }
}

async function getPendingCollaborativePatches(): Promise<Record<string, InspectionPatchBatch[]>> {
  return (await idbGet<Record<string, InspectionPatchBatch[]>>("kv", PENDING_COLLABORATIVE_PATCHES_KEY)) ?? {};
}

async function queueCollaborativePatch(batch: InspectionPatchBatch): Promise<void> {
  const pending = await getPendingCollaborativePatches();
  const current = pending[batch.inspectionId] ?? [];
  const byPath = new Map(current.flatMap((item) => item.changes).map((change) => [JSON.stringify(change.path), change]));
  for (const change of batch.changes) byPath.set(JSON.stringify(change.path), change);
  const previousReplacement = current.find((item) => item.replacement)?.replacement;
  pending[batch.inspectionId] = [{
    ...batch,
    replacement: batch.replacement ?? previousReplacement,
    changes: Array.from(byPath.values()),
  }];
  await idbPut("kv", pending, PENDING_COLLABORATIVE_PATCHES_KEY);
}

async function removePendingCollaborativePatch(inspectionId: string, mutationIds: string[]): Promise<void> {
  const pending = await getPendingCollaborativePatches();
  const batches = pending[inspectionId] ?? [];
  if (mutationIds.length === 0 && batches.some((batch) => batch.replacement)) {
    delete pending[inspectionId];
    await idbPut("kv", pending, PENDING_COLLABORATIVE_PATCHES_KEY);
    return;
  }
  const remaining = batches.flatMap((batch) => batch.changes).filter((change) => !mutationIds.includes(change.mutationId));
  if (remaining.length > 0) {
    pending[inspectionId] = [{ ...batches[0], changes: remaining }];
  } else {
    delete pending[inspectionId];
  }
  await idbPut("kv", pending, PENDING_COLLABORATIVE_PATCHES_KEY);
}

export async function syncInspectionPatch(batch: InspectionPatchBatch): Promise<InspectionPatchResponse | null> {
  const run = async (): Promise<InspectionPatchResponse | null> => {
    const response = await authorizedFetch(`/api/inspections?id=${encodeURIComponent(batch.inspectionId)}`, {
      method: "PATCH",
      body: JSON.stringify(batch),
    });
    if (!response?.ok) {
      await queueCollaborativePatch(batch);
      return null;
    }
    try {
      const result = (await response.json()) as InspectionPatchResponse;
      await removePendingCollaborativePatch(batch.inspectionId, result.acceptedMutationIds ?? []);
      return result;
    } catch {
      await queueCollaborativePatch(batch);
      return null;
    }
  };
  if (collaborativePatchInFlight) await collaborativePatchInFlight;
  collaborativePatchInFlight = run();
  try {
    return await collaborativePatchInFlight;
  } finally {
    collaborativePatchInFlight = null;
  }
}

export async function flushPendingCollaborativePatches(): Promise<void> {
  const pending = await getPendingCollaborativePatches();
  for (const batches of Object.values(pending)) {
    for (const batch of batches) await syncInspectionPatch(batch);
  }
}

async function flushPendingCollaborativeDeletes(): Promise<void> {
  const pending = (await idbGet<string[]>("kv", PENDING_COLLABORATIVE_DELETES_KEY)) ?? [];
  for (const inspectionId of pending) await deleteCollaborativeInspection(inspectionId);
}

export async function deleteCollaborativeInspection(inspectionId: string): Promise<boolean> {
  const response = await authorizedFetch(`/api/inspections?id=${encodeURIComponent(inspectionId)}`, {
    method: "DELETE",
  });
  if (response?.ok) {
    const pending = (await idbGet<string[]>("kv", PENDING_COLLABORATIVE_DELETES_KEY)) ?? [];
    await idbPut("kv", pending.filter((id) => id !== inspectionId), PENDING_COLLABORATIVE_DELETES_KEY);
    return true;
  }
  const pending = (await idbGet<string[]>("kv", PENDING_COLLABORATIVE_DELETES_KEY)) ?? [];
  await idbPut("kv", Array.from(new Set([...pending, inspectionId])), PENDING_COLLABORATIVE_DELETES_KEY);
  return false;
}
