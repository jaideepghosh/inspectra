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
  InspectionChange,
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
  applyInspectionChange,
  collectPhotoKeys,
  saveReport,
  loadSavedReports,
  deleteSavedReport,
  stampInspection,
  normalizeInspectionData,
  mergeRemoteInspectionState,
  replaceSavedReportsCache,
} from "./inspection-store";
import {
  deleteActiveInspectionRemote,
  deleteSavedReportRemote,
  flushPendingDataSync,
  pullRemoteState,
  syncActiveInspectionToRemote,
  syncSavedReportToRemote,
  syncVehicleDefaultsToRemote,
  joinCollaborativeInspection,
  pullCollaborativeInspection,
  syncInspectionPatch,
  flushPendingCollaborativePatches,
  deleteCollaborativeInspection,
} from "./data-sync";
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
  handleNewInspection: () => Promise<InspectionData>;
  handleResume: () => Promise<InspectionData | null>;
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
  viewingReport: SavedReport | null;
  openSavedReport: (report: SavedReport) => void;
  closeSavedReport: () => void;
  refreshFromRemote: () => Promise<void>;
  loadSharedInspection: (inspectionId: string) => Promise<boolean>;
  stopSharedInspection: () => void;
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
  const [viewingReport, setViewingReport] = useState<SavedReport | null>(null);
  const [vehicleDefaults, setVehicleDefaults] = useState<
    Record<VehicleType, VehicleDetails | null>
  >({
    motorcycle: null,
    car: null,
  });

  const dataRef = useRef<InspectionData | null>(null);
  const inspectionSyncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collaborativeIdRef = useRef<string | null>(null);
  const collaborativeRevisionRef = useRef(0);
  const collaborativePollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collaborativePollBackoff = useRef(0);
  // TODO: Add member presence and recent activity indicators as a separate feature.

  const createInspectionChanges = useCallback(
    (previous: InspectionData, next: InspectionData): InspectionChange[] => {
      const changedAt = new Date().toISOString();
      const changes: InspectionChange[] = [];
      const mutation = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      (Object.keys(next.vehicle) as Array<keyof typeof next.vehicle>).forEach((key) => {
        if (previous.vehicle[key] !== next.vehicle[key]) {
          changes.push({ mutationId: mutation(), path: { kind: "vehicle", key }, value: next.vehicle[key], changedAt });
        }
      });
      next.checklist.forEach((item) => {
        const old = previous.checklist.find((candidate) => candidate.id === item.id);
        if (!old) return;
        (["status", "comment", "photoKey"] as const).forEach((key) => {
          if (old[key] !== item[key]) {
            changes.push({ mutationId: mutation(), path: { kind: "checklist", itemId: item.id, key }, value: item[key], changedAt });
          }
        });
      });
      next.mandatoryPhotos.forEach((photo) => {
        const old = previous.mandatoryPhotos.find((candidate) => candidate.id === photo.id);
        if (old?.photoKey !== photo.photoKey) {
          changes.push({ mutationId: mutation(), path: { kind: "mandatoryPhoto", photoId: photo.id, key: "photoKey" }, value: photo.photoKey, changedAt });
        }
      });
      if (previous.completedAt !== next.completedAt) {
        changes.push({ mutationId: mutation(), path: { kind: "inspection", key: "completedAt" }, value: next.completedAt, changedAt });
      }
      return changes;
    },
    [],
  );

  const scheduleInspectionSync = useCallback((inspection: InspectionData) => {
    if (inspectionSyncTimer.current) clearTimeout(inspectionSyncTimer.current);
    inspectionSyncTimer.current = setTimeout(() => {
      void syncActiveInspectionToRemote(inspection);
    }, 800);
  }, []);

  const commitInspection = useCallback(
    (next: InspectionData) => {
      const previous = dataRef.current;
      const stamped = stampInspection(next);
      if (collaborativeIdRef.current) {
        stamped.revision = collaborativeRevisionRef.current;
      }
      dataRef.current = stamped;
      setData(stamped);
      void saveInspection(stamped);
      if (collaborativeIdRef.current && previous) {
        const checklistShapeChanged =
          previous.vehicleType !== stamped.vehicleType ||
          previous.checklist.map((item) => item.id).join("\u0000") !==
            stamped.checklist.map((item) => item.id).join("\u0000") ||
          previous.mandatoryPhotos.map((photo) => photo.id).join("\u0000") !==
            stamped.mandatoryPhotos.map((photo) => photo.id).join("\u0000");
        const batch = {
          inspectionId: collaborativeIdRef.current,
          baseRevision: collaborativeRevisionRef.current,
          changes: createInspectionChanges(previous, stamped),
          ...(checklistShapeChanged
            ? {
                replacement: {
                  vehicleType: stamped.vehicleType,
                  vehicle: stamped.vehicle,
                  checklist: stamped.checklist,
                  mandatoryPhotos: stamped.mandatoryPhotos,
                },
              }
            : {}),
        };
        if (batch.changes.length > 0 || checklistShapeChanged) {
          void syncInspectionPatch(batch).then((result) => {
            if (!result) return;
            collaborativeRevisionRef.current = result.revision;
            const current = dataRef.current;
            if (current) {
              const remote = result.inspection;
              dataRef.current = {
                ...remote,
                currentStep: current.currentStep,
                currentSection: current.currentSection,
                revision: result.revision,
              };
              setData(dataRef.current);
              void saveInspection(dataRef.current);
            }
          });
        }
      } else {
        scheduleInspectionSync(stamped);
      }
      return stamped;
    },
    [createInspectionChanges, scheduleInspectionSync],
  );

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

  const refreshFromRemote = useCallback(async () => {
    await flushPendingDataSync();
    const remote = await pullRemoteState();
    if (!remote) return;

    const mergedInspection = await mergeRemoteInspectionState(
      remote.activeInspection,
    );
    await replaceSavedReportsCache(remote.reports);
    const localDefaults = {
      motorcycle: await loadVehicleDetails("motorcycle"),
      car: await loadVehicleDetails("car"),
    };
    const mergedDefaults = {
      motorcycle: remote.vehicleDefaults.motorcycle ?? localDefaults.motorcycle,
      car: remote.vehicleDefaults.car ?? localDefaults.car,
    };
    await Promise.all(
      (Object.values(mergedDefaults) as Array<VehicleDetails | null>)
        .filter((vehicle): vehicle is VehicleDetails => Boolean(vehicle))
        .map(saveVehicleDetails),
    );

    if (!collaborativeIdRef.current) {
      dataRef.current = mergedInspection;
      setData(mergedInspection);
      setHasExisting(Boolean(mergedInspection));
    }
    setSavedReports(await loadSavedReports());
    setVehicleDefaults(mergedDefaults);
  }, []);

  const stopSharedInspection = useCallback(() => {
    collaborativeIdRef.current = null;
    if (collaborativePollTimer.current) clearTimeout(collaborativePollTimer.current);
    collaborativePollTimer.current = null;
    collaborativePollBackoff.current = 0;
  }, []);

  const applyCollaborativeSnapshot = useCallback((remote: InspectionData, revision: number) => {
    const current = dataRef.current;
    const normalizedRemote = normalizeInspectionData(remote);
    const merged = {
      ...normalizedRemote,
      currentStep: current?.currentStep ?? normalizedRemote.currentStep ?? 1,
      currentSection: current?.currentSection ?? 0,
      revision,
    };
    collaborativeRevisionRef.current = revision;
    dataRef.current = merged;
    setData(merged);
    setHasExisting(true);
    void saveInspection(merged);

    if (normalizedRemote !== remote && collaborativeIdRef.current) {
      void syncInspectionPatch({
        inspectionId: collaborativeIdRef.current,
        baseRevision: revision,
        changes: [],
        replacement: {
          vehicleType: merged.vehicleType,
          vehicle: merged.vehicle,
          checklist: merged.checklist,
          mandatoryPhotos: merged.mandatoryPhotos,
        },
      }).then((result) => {
        if (!result) return;
        collaborativeRevisionRef.current = result.revision;
        const latest = dataRef.current;
        if (!latest) return;
        const repaired = {
          ...result.inspection,
          currentStep: latest.currentStep,
          currentSection: latest.currentSection,
          revision: result.revision,
        };
        dataRef.current = repaired;
        setData(repaired);
        void saveInspection(repaired);
      });
    }
  }, []);

  const pollSharedInspection = useCallback(async (inspectionId: string) => {
    if (collaborativeIdRef.current !== inspectionId) return;
    const state = await pullCollaborativeInspection(
      inspectionId,
      collaborativeRevisionRef.current,
    );
    if (state?.inspection) {
      applyCollaborativeSnapshot(state.inspection, state.revision);
      collaborativePollBackoff.current = 0;
    } else if (state?.changes?.length) {
      let next = dataRef.current;
      for (const delta of state.changes) {
        if (!next) break;
        for (const change of delta.changes) next = applyInspectionChange(next, change);
        collaborativeRevisionRef.current = Math.max(collaborativeRevisionRef.current, delta.revision);
      }
      if (next) {
        next = { ...next, revision: collaborativeRevisionRef.current };
        dataRef.current = next;
        setData(next);
        void saveInspection(next);
      }
      collaborativePollBackoff.current = 0;
    } else if (state) {
      collaborativePollBackoff.current = 0;
    } else {
      collaborativePollBackoff.current = Math.min(collaborativePollBackoff.current + 1, 4);
    }
    const hidden = typeof document !== "undefined" && document.hidden;
    const base = state?.retryAfterMs ?? (hidden ? 15000 : Math.min(2000 * 2 ** collaborativePollBackoff.current, 30000));
    const jitter = Math.floor(Math.random() * 250);
    collaborativePollTimer.current = setTimeout(() => void pollSharedInspection(inspectionId), base + jitter);
  }, [applyCollaborativeSnapshot]);

  const loadSharedInspection = useCallback(async (inspectionId: string): Promise<boolean> => {
    stopSharedInspection();
    collaborativeIdRef.current = inspectionId;
    const joined = await joinCollaborativeInspection(inspectionId);
    if (!joined) {
      stopSharedInspection();
      return false;
    }
    await flushPendingCollaborativePatches();
    const state = await pullCollaborativeInspection(inspectionId);
    if (!state?.inspection) {
      stopSharedInspection();
      return false;
    }
    applyCollaborativeSnapshot(state.inspection, state.revision);
    setStep(Math.max(1, Math.min(state.inspection.currentStep || 1, 5)));
    void pollSharedInspection(inspectionId);
    return true;
  }, [applyCollaborativeSnapshot, pollSharedInspection, stopSharedInspection]);

  useEffect(() => {
    const onRemoteReady = () => {
      if (!collaborativeIdRef.current) void refreshFromRemote();
    };
    const onOnline = () => {
      if (!collaborativeIdRef.current) void refreshFromRemote();
      else void flushPendingCollaborativePatches();
    };
    window.addEventListener("inspectra:auth-ready", onRemoteReady);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("inspectra:auth-ready", onRemoteReady);
      window.removeEventListener("online", onOnline);
    };
  }, [refreshFromRemote]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden || !collaborativeIdRef.current) return;
      if (collaborativePollTimer.current) clearTimeout(collaborativePollTimer.current);
      void pollSharedInspection(collaborativeIdRef.current);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [pollSharedInspection]);

  useEffect(() => {
    if (isReady) void refreshFromRemote();
  }, [isReady, refreshFromRemote]);

  // ── Navigation ──────────────────────────────
  const goTo = useCallback(
    (s: number) => {
      setStep(s);
      const current = dataRef.current;
      if (current) {
        const next = commitInspection({ ...current, currentStep: s });
        if (!collaborativeIdRef.current) {
          void syncActiveInspectionToRemote(next).then(() => flushPendingDataSync());
        }
      }
      window.scrollTo(0, 0);
    },
    [commitInspection],
  );

  // ── Lifecycle ───────────────────────────────
  const handleNewInspection = useCallback(async (): Promise<InspectionData> => {
    stopSharedInspection();
    await clearInspection();
    await deleteActiveInspectionRemote();
    const fresh = await createNewInspection("motorcycle");
    dataRef.current = fresh;
    setData(fresh);
    setHasExisting(true);
    setStep(1);
    await syncActiveInspectionToRemote(fresh);
    window.scrollTo(0, 0);
    return fresh;
  }, [stopSharedInspection]);

  const handleResume = useCallback(async (): Promise<InspectionData | null> => {
    const existing = await loadInspection();
    if (existing) {
      dataRef.current = existing;
      setData(existing);
      setStep(existing.currentStep || 1);
    }
    return existing;
  }, []);

  const handleFullReset = useCallback(async () => {
    await clearInspection();
    if (collaborativeIdRef.current) {
      await deleteCollaborativeInspection(collaborativeIdRef.current);
      stopSharedInspection();
    } else {
      await deleteActiveInspectionRemote();
    }
    dataRef.current = null;
    setData(null);
    setStep(0);
    setHasExisting(false);
    await flushPendingDataSync();
  }, [stopSharedInspection]);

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
      void syncVehicleDefaultsToRemote(next.vehicle);
      setVehicleDefaults((prev) => ({ ...prev, [vehicleType]: next.vehicle }));
      const committed = commitInspection({ ...next, currentStep: 2 });
      if (!collaborativeIdRef.current) {
        void syncActiveInspectionToRemote(committed).then(() => flushPendingDataSync());
      }
      setStep(2);
      window.scrollTo(0, 0);
    },
    [commitInspection, vehicleDefaults],
  );

  const updateVehicleDraft = useCallback(
    (vehicle: VehicleDetails) => {
      void saveVehicleDetails(vehicle);
      void syncVehicleDefaultsToRemote(vehicle);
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
      void syncVehicleDefaultsToRemote(vehicle);
      setVehicleDefaults((prev) => ({
        ...prev,
        [vehicle.vehicleType]: vehicle,
      }));
      const current = dataRef.current;
      if (current) {
        const committed = commitInspection({
          ...applyVehicleDetails(current, vehicle),
          currentStep: 3,
        });
        if (!collaborativeIdRef.current) {
          void syncActiveInspectionToRemote(committed).then(() => flushPendingDataSync());
        }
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
      const committed = commitInspection({ ...current, currentStep: 4 });
      if (!collaborativeIdRef.current) {
        void syncActiveInspectionToRemote(committed).then(() => flushPendingDataSync());
      }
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
      const committed = commitInspection({
        ...current,
        completedAt: new Date().toISOString(),
        currentStep: 5,
      });
      if (!collaborativeIdRef.current) {
        void syncActiveInspectionToRemote(committed).then(() => flushPendingDataSync());
      }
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
    await syncSavedReportToRemote(report);
    await flushPendingDataSync();
    return report;
  }, []);

  const removeReport = useCallback(async (reportId: string) => {
    await deleteSavedReport(reportId);
    setSavedReports(await loadSavedReports());
    await deleteSavedReportRemote(reportId);
    await flushPendingDataSync();
  }, []);

  const openSavedReport = useCallback((report: SavedReport) => {
    setViewingReport(report);
  }, []);

  const closeSavedReport = useCallback(() => {
    setViewingReport(null);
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
        viewingReport,
        openSavedReport,
        closeSavedReport,
        refreshFromRemote,
        loadSharedInspection,
        stopSharedInspection,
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
