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
}

export interface SavedReport {
  id: string;
  savedAt: string;
  inspection: InspectionData;
}
