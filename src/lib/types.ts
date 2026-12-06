export type ItemStatus = "pass" | "issue" | "pending";

export type VehicleType = "motorcycle" | "car";

export interface VehicleDetails {
  vehicleType: VehicleType;
  brand: string;
  vin: string;
  engineNumber: string;
  model: string;
  color: string;
  dealerName: string;
  odometer: string;
}

export interface ChecklistItem {
  id: string;
  section: string;
  description: string;
  status: ItemStatus;
  comment: string;
  /**
   * Media key (`${inspectionId}/${id}`) stored locally in IndexedDB and synced
   * to Tigris under `inspections/${safeUserId}/${inspectionId}/${id}`.
   */
  photoKey: string | null;
}

export interface MandatoryPhoto {
  id: string;
  label: string;
  description: string;
  /**
   * Media key (`${inspectionId}/${id}`) stored locally in IndexedDB and synced
   * to Tigris under `inspections/${safeUserId}/${inspectionId}/${id}`.
   */
  photoKey: string | null;
}

export interface InspectionData {
  id: string;
  vehicleType: VehicleType;
  vehicle: VehicleDetails;
  checklist: ChecklistItem[];
  mandatoryPhotos: MandatoryPhoto[];
  startedAt: string;
  completedAt: string | null;
  currentStep: number; // 0=welcome, 1=brand/model, 2=vehicle details, 3=checklist, 4=photos, 5=summary, 6=report
  currentSection: number;
  /** Last local/remote mutation time used for deterministic conflict resolution. */
  updatedAt?: string;
  /** Server revision for collaborative inspections. Navigation fields remain local. */
  revision?: number;
}

export interface DraftConflict {
  currentDraftId: string;
  existingDraft: InspectionData;
}

export type DraftConflictChoice = "continue" | "new";

export type InspectionFieldPath =
  | { kind: "vehicle"; key: keyof VehicleDetails }
  | {
      kind: "checklist";
      itemId: string;
      key: "status" | "comment" | "photoKey";
    }
  | { kind: "mandatoryPhoto"; photoId: string; key: "photoKey" }
  | { kind: "inspection"; key: "completedAt" };

export interface InspectionChange {
  mutationId: string;
  path: InspectionFieldPath;
  value: string | null;
  changedAt: string;
}

export interface InspectionPatchBatch {
  inspectionId: string;
  baseRevision: number;
  changes: InspectionChange[];
  /** Vehicle-specific arrays must be replaced atomically when the type changes. */
  replacement?: Pick<
    InspectionData,
    "vehicleType" | "vehicle" | "checklist" | "mandatoryPhotos"
  >;
}

export interface InspectionDelta {
  inspectionId: string;
  revision: number;
  changes: InspectionChange[];
}

export interface InspectionPatchResponse {
  inspection: InspectionData;
  revision: number;
  acceptedMutationIds: string[];
}

export interface SavedReport {
  id: string;
  savedAt: string;
  inspection: InspectionData;
}
