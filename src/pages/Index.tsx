import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useInspection } from "@/lib/inspection-context";
import WelcomeScreen from "@/components/WelcomeScreen";
import BrandModelSelector from "@/components/BrandModelSelector";
import VehicleDetailsForm from "@/components/VehicleDetailsForm";
import InspectionChecklist from "@/components/InspectionChecklist";
import PhotoCapture from "@/components/PhotoCapture";
import InspectionSummary from "@/components/InspectionSummary";
import ReportGenerator from "@/components/ReportGenerator";
import FloatingNavigation from "@/components/FloatingNavigation";
import DraftConflictDialog from "@/components/DraftConflictDialog";

const ActiveInspectionShell = ({ children }: { children: ReactNode }) => (
  <div className="max-w-lg mx-auto pb-24">{children}</div>
);

const Index = () => {
  const navigate = useNavigate();
  const { inspectionId } = useParams<{ inspectionId?: string }>();
  const {
    isReady,
    data,
    step,
    hasExisting,
    drafts,
    draftConflict,
    goTo,
    handleNewInspection,
    handleResume,
    resumeDraft,
    removeDraft,
    resolveDraftConflict,
    cancelDraftConflict,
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
    openSavedReport,
    closeSavedReport,
    viewingReport,
    removeReport,
    loadSharedInspection,
    stopSharedInspection,
    ensureInspectionReadyForSharing,
  } = useInspection();
  const [viewingStep, setViewingStep] = useState<5 | 6>(5);
  const [startingInspection, setStartingInspection] = useState(false);
  const [sharedLoadState, setSharedLoadState] = useState<"idle" | "loading" | "ready" | "missing">("idle");

  useEffect(() => {
    if (!inspectionId || !isReady) return;
    let active = true;
    const localInspectionReady = data?.id === inspectionId && step > 0;
    setSharedLoadState(localInspectionReady ? "ready" : "loading");
    void loadSharedInspection(inspectionId).then((ok) => {
      if (active) setSharedLoadState(ok || localInspectionReady ? "ready" : "missing");
    });
    return () => {
      active = false;
      stopSharedInspection();
    };
  }, [inspectionId, isReady, loadSharedInspection, stopSharedInspection]);

  useEffect(() => {
    if (viewingReport) setViewingStep(5);
  }, [viewingReport]);

  const goHome = () => {
    if (viewingReport) {
      closeSavedReport();
    } else if (step > 0) {
      goTo(0);
    }
    if (inspectionId) navigate("/");
  };

  const startNewInspection = () => {
    if (startingInspection) return;
    setStartingInspection(true);
    closeSavedReport();
    void handleNewInspection().then((created) => {
      navigate(`/inspection/${created.id}`);
    }).catch((error) => {
      console.error("Unable to start inspection", error);
    }).finally(() => setStartingInspection(false));
  };

  const renderWithNavigation = (content: ReactNode) => (
    <>
      {content}
      <FloatingNavigation
        isInspectionActive={Boolean(data && step > 0 && !viewingReport)}
        inspectionId={data?.id}
        onHome={goHome}
        onNewInspection={startNewInspection}
        onEnsureInspectionReadyForSharing={ensureInspectionReadyForSharing}
        newInspectionLoading={startingInspection}
      />
      {draftConflict && (
        <DraftConflictDialog
          draft={draftConflict.existingDraft}
          onContinue={() =>
            void resolveDraftConflict("continue").then(
              (draft) => draft && navigate(`/inspection/${draft.id}`),
            )
          }
          onStartNew={() => void resolveDraftConflict("new")}
          onCancel={cancelDraftConflict}
        />
      )}
    </>
  );

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (inspectionId && sharedLoadState === "loading") {
    return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  }

  if (inspectionId && sharedLoadState === "missing") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl font-display font-bold text-foreground mb-2">Inspection unavailable</h1>
        <p className="text-sm text-muted-foreground mb-5">This inspection was reset or the link is invalid.</p>
        <button className="text-sm text-primary" onClick={() => navigate("/")}>Return home</button>
      </div>
    );
  }

  if (viewingReport) {
    return renderWithNavigation(
      <div className="max-w-lg mx-auto">
        {viewingStep === 5 ? (
          <InspectionSummary
            data={viewingReport.inspection}
            onGenerateReport={() => setViewingStep(6)}
            onBack={closeSavedReport}
          />
        ) : (
          <ReportGenerator
            data={viewingReport.inspection}
            isSaved
            onBack={() => setViewingStep(5)}
            onBackToHome={closeSavedReport}
            onNewInspection={closeSavedReport}
          />
        )}
      </div>,
    );
  }

  if (step === 0) {
    return renderWithNavigation(
      <div className="max-w-lg mx-auto">
        <WelcomeScreen
          onStart={() =>
            startNewInspection()
          }
          isStarting={startingInspection}
          onResume={() => void handleResume().then((existing) => existing && navigate(`/inspection/${existing.id}`))}
          hasExisting={hasExisting}
          drafts={drafts}
          onResumeDraft={(draft) =>
            void resumeDraft(draft.id).then((loaded) =>
              loaded && navigate(`/inspection/${loaded.id}`),
            )
          }
          onDeleteDraft={(draftId) => {
            if (window.confirm("Delete this inspection draft?")) void removeDraft(draftId);
          }}
          savedReports={savedReports}
          onOpenReport={openSavedReport}
          onDeleteReport={(reportId) => void removeReport(reportId)}
        />
      </div>,
    );
  }

  if (!data) return null;

  if (step === 1) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <BrandModelSelector
          initialVehicleType={data.vehicleType}
          initialBrand={data.vehicle.brand}
          initialModel={data.vehicle.model}
          onSubmit={(vehicleType, brand, model) =>
            void submitBrandModel(vehicleType, brand, model)
          }
          onBack={goHome}
        />
      </ActiveInspectionShell>,
    );
  }

  if (step === 2) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <VehicleDetailsForm
          key={data.vehicleType}
          vehicleType={data.vehicleType}
          initial={data.vehicle}
          onDraftChange={updateVehicleDraft}
          onSubmit={submitVehicleDetails}
          onBack={() => goTo(1)}
        />
      </ActiveInspectionShell>,
    );
  }

  if (step === 3) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <InspectionChecklist
          vehicleType={data.vehicleType}
          items={data.checklist}
          currentSection={data.currentSection}
          onUpdateItem={updateChecklistItem}
          onUploadItemPhoto={uploadItemPhoto}
          onRemoveItemPhoto={removeItemPhoto}
          onSectionChange={updateSectionIndex}
          onComplete={completeChecklist}
          onBack={() => goTo(2)}
        />
      </ActiveInspectionShell>,
    );
  }

  if (step === 4) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <PhotoCapture
          photos={data.mandatoryPhotos}
          onUploadPhoto={uploadPhoto}
          onRemovePhoto={removePhoto}
          onComplete={completePhotos}
          onBack={() => goTo(3)}
        />
      </ActiveInspectionShell>,
    );
  }

  if (step === 5) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <InspectionSummary
          data={data}
          onGenerateReport={() => goTo(6)}
          onBack={() => goTo(4)}
        />
      </ActiveInspectionShell>,
    );
  }

  if (step === 6) {
    return renderWithNavigation(
      <ActiveInspectionShell>
        <ReportGenerator
          data={data}
          onBack={() => goTo(5)}
          onNewInspection={() =>
            startNewInspection()
          }
        />
      </ActiveInspectionShell>,
    );
  }

  return null;
};

export default Index;
