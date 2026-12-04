import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import {
  InspectionData,
  VehicleDetails,
  VehicleType,
  ChecklistItem,
  SavedReport,
} from "./types";
import {
  getDefaultChecklist,
  getDefaultMandatoryPhotos,
} from "./inspection-data";
import {
  createEmptyVehicleDetails,
  createNewInspection,
  loadInspection,
  loadVehicleDetails,
  saveVehicleDetails,
  saveInspection,
  clearInspection,
  applyVehicleDetails,
  applyChecklistItemUpdate,
  applyMandatoryPhotoUpdate,
  collectPhotoKeys,
  saveReport,
  loadSavedReports,
  deleteSavedReport,
} from "./inspection-store";
import {
  buildPhotoKey,
  deletePhoto,
  deleteUnreferencedInspectionPhotos,
  savePhotoFile,
} from "./media-store";

// ─────────────────────────────────────────────
// Shape
// ─────────────────────────────────────────────
interface InspectionContextValue {
  isReady: boolean;

  // Current live inspection
  data: InspectionData | null;
  step: number;
  hasExisting: boolean;
  vehicleDefaults: Record<VehicleType, VehicleDetails | null>;

  // Navigation
  goTo: (step: number) => void;

  // Inspection lifecycle
  handleNewInspection: () => Promise<void>;
  handleResume: () => Promise<void>;
  handleFullReset: () => Promise<void>;

  // Data mutations
  submitBrandModel: (
    vehicleType: VehicleType,
    brand: string,
    model: string,
  ) => Promise<void>;
  submitVehicleDetails: (vehicle: VehicleDetails) => void;
  updateVehicleDraft: (vehicle: VehicleDetails) => void;
  updateChecklistItem: (
    itemId: string,
    updates: Partial<Pick<ChecklistItem, "status" | "comment" | "photoKey">>,
  ) => void;
  uploadItemPhoto: (itemId: string, file: File) => Promise<void>;
  removeItemPhoto: (itemId: string) => Promise<void>;
  updateSectionIndex: (idx: number) => void;
  completeChecklist: () => void;
  uploadPhoto: (photoId: string, file: File) => Promise<void>;
  removePhoto: (photoId: string) => Promise<void>;
  completePhotos: () => void;

  // Saved reports
  savedReports: SavedReport[];
  saveCurrentReport: () => Promise<SavedReport | null>;
  removeReport: (reportId: string) => Promise<void>;
}

// ─────────────────────────────────────────────
// Context
// ─────────────────────────────────────────────
const InspectionContext = createContext<InspectionContextValue | null>(null);

export function InspectionProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [data, setData] = useState<InspectionData | null>(null);
  const [step, setStep] = useState(0);
  const [hasExisting, setHasExisting] = useState(false);
  const [savedReports, setSavedReports] = useState<SavedReport[]>([]);
  const [vehicleDefaults, setVehicleDefaults] = useState<
    Record<VehicleType, VehicleDetails | null>
  >({
    motorcycle: null,
    car: null,
  });

  const dataRef = useRef<InspectionData | null>(null);

  const commitInspection = useCallback((next: InspectionData) => {
    dataRef.current = next;
    setData(next);
    void saveInspection(next);
  }, []);

  // Bootstrap from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [existing, reports, motoDefaults, carDefaults] = await Promise.all([
        loadInspection(),
        loadSavedReports(),
        loadVehicleDetails("motorcycle"),
        loadVehicleDetails("car"),
      ]);
      if (cancelled) return;
      if (existing) setHasExisting(true);
      setSavedReports(reports);
      setVehicleDefaults({ motorcycle: motoDefaults, car: carDefaults });
      setIsReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ── Navigation ──────────────────────────────
  const goTo = useCallback(
    (s: number) => {
      setStep(s);
      const current = dataRef.current;
      if (current) {
        commitInspection({ ...current, currentStep: s });
      }
      window.scrollTo(0, 0);
    },
    [commitInspection],
  );

  // ── Lifecycle ───────────────────────────────
  const handleNewInspection = useCallback(async () => {
    await clearInspection();
    const fresh = await createNewInspection("motorcycle");
    dataRef.current = fresh;
    setData(fresh);
    setHasExisting(true);
    setStep(1);
    window.scrollTo(0, 0);
  }, []);

  const handleResume = useCallback(async () => {
    const existing = await loadInspection();
    if (existing) {
      dataRef.current = existing;
      setData(existing);
      setStep(existing.currentStep || 1);
    }
  }, []);

  const handleFullReset = useCallback(async () => {
    await clearInspection();
    dataRef.current = null;
    setData(null);
    setStep(0);
    setHasExisting(false);
  }, []);

  // ── Mutations ───────────────────────────────
  const submitBrandModel = useCallback(
    async (vehicleType: VehicleType, brand: string, model: string) => {
      const current = dataRef.current;
      if (!current) return;

      let next: InspectionData;
      if (vehicleType !== current.vehicleType) {
        const defaults =
          vehicleDefaults[vehicleType] ??
          (await loadVehicleDetails(vehicleType)) ??
          createEmptyVehicleDetails(vehicleType);
        const updatedVehicle: VehicleDetails = {
          ...defaults,
          vehicleType,
          brand,
          model,
        };
        next = {
          ...current,
          vehicleType,
          vehicle: updatedVehicle,
          checklist: getDefaultChecklist(vehicleType),
          mandatoryPhotos: getDefaultMandatoryPhotos(vehicleType),
          currentSection: 0,
        };

        // Clean up any orphaned photos from the previous vehicle type
        const reports = await loadSavedReports();
        const retained = new Set<string>();
        reports.forEach((r) =>
          collectPhotoKeys(r.inspection).forEach((k) => retained.add(k)),
        );
        await deleteUnreferencedInspectionPhotos(current.id, retained);
      } else {
        const updatedVehicle: VehicleDetails = {
          ...current.vehicle,
          vehicleType,
          brand,
          model,
        };
        next = applyVehicleDetails(current, updatedVehicle);
      }

      void saveVehicleDetails(next.vehicle);
      setVehicleDefaults((prev) => ({ ...prev, [vehicleType]: next.vehicle }));
      commitInspection({ ...next, currentStep: 2 });
      setStep(2);
      window.scrollTo(0, 0);
    },
    [commitInspection, vehicleDefaults],
  );

  const updateVehicleDraft = useCallback(
    (vehicle: VehicleDetails) => {
      void saveVehicleDetails(vehicle);
      setVehicleDefaults((prev) => ({
        ...prev,
        [vehicle.vehicleType]: vehicle,
      }));
      const current = dataRef.current;
      if (current) {
        commitInspection(applyVehicleDetails(current, vehicle));
      }
    },
    [commitInspection],
  );

  const submitVehicleDetails = useCallback(
    (vehicle: VehicleDetails) => {
      void saveVehicleDetails(vehicle);
      setVehicleDefaults((prev) => ({
        ...prev,
        [vehicle.vehicleType]: vehicle,
      }));
      const current = dataRef.current;
      if (current) {
        commitInspection({
          ...applyVehicleDetails(current, vehicle),
          currentStep: 3,
        });
      }
      setStep(3);
      window.scrollTo(0, 0);
    },
    [commitInspection],
  );

  const updateChecklistItem = useCallback(
    (
      itemId: string,
      updates: Partial<Pick<ChecklistItem, "status" | "comment" | "photoKey">>,
    ) => {
      const current = dataRef.current;
      if (!current) return;
      commitInspection(applyChecklistItemUpdate(current, itemId, updates));
    },
    [commitInspection],
  );

  const uploadItemPhoto = useCallback(
    async (itemId: string, file: File) => {
      const current = dataRef.current;
      if (!current) return;
      const photoKey = buildPhotoKey(current.id, itemId);
      await savePhotoFile(photoKey, file);
      const latest = dataRef.current ?? current;
      commitInspection(
        applyChecklistItemUpdate(latest, itemId, { photoKey }),
      );
    },
    [commitInspection],
  );

  const removeItemPhoto = useCallback(
    async (itemId: string) => {
      const current = dataRef.current;
      if (!current) return;
      const item = current.checklist.find((i) => i.id === itemId);
      const keyToDelete = item?.photoKey ?? null;
      commitInspection(
        applyChecklistItemUpdate(current, itemId, { photoKey: null }),
      );
      if (keyToDelete) {
        await deletePhoto(keyToDelete);
      }
    },
    [commitInspection],
  );

  const updateSectionIndex = useCallback(
    (idx: number) => {
      const current = dataRef.current;
      if (!current) return;
      commitInspection({ ...current, currentSection: idx });
    },
    [commitInspection],
  );

  const completeChecklist = useCallback(() => {
    const current = dataRef.current;
    if (current) {
      commitInspection({ ...current, currentStep: 4 });
    }
    setStep(4);
    window.scrollTo(0, 0);
  }, [commitInspection]);

  const uploadPhoto = useCallback(
    async (photoId: string, file: File) => {
      const current = dataRef.current;
      if (!current) return;
      const photoKey = buildPhotoKey(current.id, photoId);
      await savePhotoFile(photoKey, file);
      const latest = dataRef.current ?? current;
      commitInspection(applyMandatoryPhotoUpdate(latest, photoId, photoKey));
    },
    [commitInspection],
  );

  const removePhoto = useCallback(
    async (photoId: string) => {
      const current = dataRef.current;
      if (!current) return;
      const photo = current.mandatoryPhotos.find((p) => p.id === photoId);
      const keyToDelete = photo?.photoKey ?? null;
      commitInspection(applyMandatoryPhotoUpdate(current, photoId, null));
      if (keyToDelete) {
        await deletePhoto(keyToDelete);
      }
    },
    [commitInspection],
  );

  const completePhotos = useCallback(() => {
    const current = dataRef.current;
    if (current) {
      commitInspection({
        ...current,
        completedAt: new Date().toISOString(),
        currentStep: 5,
      });
    }
    setStep(5);
    window.scrollTo(0, 0);
  }, [commitInspection]);

  // ── Saved reports ───────────────────────────
  const saveCurrentReport = useCallback(async (): Promise<SavedReport | null> => {
    const current = dataRef.current;
    if (!current) return null;
    const report = await saveReport(current);
    setSavedReports(await loadSavedReports());
    return report;
  }, []);

  const removeReport = useCallback(async (reportId: string) => {
    await deleteSavedReport(reportId);
    setSavedReports(await loadSavedReports());
  }, []);

  return (
    <InspectionContext.Provider
      value={{
        isReady,
        data,
        step,
        hasExisting,
        vehicleDefaults,
        goTo,
        handleNewInspection,
        handleResume,
        handleFullReset,
        submitBrandModel,
        submitVehicleDetails,
        updateVehicleDraft,
        updateChecklistItem,
        uploadItemPhoto,
        removeItemPhoto,
        updateSectionIndex,
        completeChecklist,
        uploadPhoto,
        removePhoto,
        completePhotos,
        savedReports,
        saveCurrentReport,
        removeReport,
      }}
    >
      {children}
    </InspectionContext.Provider>
  );
}

// ─────────────────────────────────────────────
// Hook
// ─────────────────────────────────────────────
export function useInspection(): InspectionContextValue {
  const ctx = useContext(InspectionContext);
  if (!ctx)
    throw new Error("useInspection must be used within InspectionProvider");
  return ctx;
}
