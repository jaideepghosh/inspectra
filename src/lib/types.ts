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
   * Local IndexedDB media key (`${inspectionId}/${id}`).
   * TODO(post-MVP: Cloudflare R2): Maps 1:1 to remote R2 object key
   * `inspections/${userId}/${inspectionId}/${id}.jpg` (paired with remoteKey / syncStatus).
   */
  photoKey: string | null;
}

export interface MandatoryPhoto {
  id: string;
  label: string;
  description: string;
  /**
   * Local IndexedDB media key (`${inspectionId}/${id}`).
   * TODO(post-MVP: Cloudflare R2): Maps 1:1 to remote R2 object key.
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
}

export interface SavedReport {
  id: string;
  savedAt: string;
  inspection: InspectionData;
}
