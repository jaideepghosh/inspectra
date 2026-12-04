import { useEffect, useState } from "react";
import { useInspection } from "@/lib/inspection-context";
import WelcomeScreen from "@/components/WelcomeScreen";
import BrandModelSelector from "@/components/BrandModelSelector";
import VehicleDetailsForm from "@/components/VehicleDetailsForm";
import InspectionChecklist from "@/components/InspectionChecklist";
import PhotoCapture from "@/components/PhotoCapture";
import InspectionSummary from "@/components/InspectionSummary";
import ReportGenerator from "@/components/ReportGenerator";

const Index = () => {
  const {
    isReady,
    data,
    step,
    hasExisting,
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
    openSavedReport,
    closeSavedReport,
    viewingReport,
    removeReport,
  } = useInspection();
  const [viewingStep, setViewingStep] = useState<5 | 6>(5);

  useEffect(() => {
    if (viewingReport) setViewingStep(5);
  }, [viewingReport]);

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (viewingReport) {
    return (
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
      </div>
    );
  }

  if (step === 0) {
    return (
      <div className="max-w-lg mx-auto">
        <WelcomeScreen
          onStart={() => void handleNewInspection()}
          onResume={() => void handleResume()}
          hasExisting={hasExisting}
          savedReports={savedReports}
          onOpenReport={openSavedReport}
          onDeleteReport={(reportId) => void removeReport(reportId)}
        />
      </div>
    );
  }

  if (!data) return null;

  if (step === 1) {
    return (
      <div className="max-w-lg mx-auto">
        <BrandModelSelector
          initialVehicleType={data.vehicleType}
          initialBrand={data.vehicle.brand}
          initialModel={data.vehicle.model}
          onSubmit={(vehicleType, brand, model) =>
            void submitBrandModel(vehicleType, brand, model)
          }
          onBack={() => goTo(0)}
        />
      </div>
    );
  }

  if (step === 2) {
    return (
      <div className="max-w-lg mx-auto">
        <VehicleDetailsForm
          key={data.vehicleType}
          vehicleType={data.vehicleType}
          initial={data.vehicle}
          onDraftChange={updateVehicleDraft}
          onSubmit={submitVehicleDetails}
          onBack={() => goTo(1)}
        />
      </div>
    );
  }

  if (step === 3) {
    return (
      <div className="max-w-lg mx-auto">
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
      </div>
    );
  }

  if (step === 4) {
    return (
      <div className="max-w-lg mx-auto">
        <PhotoCapture
          photos={data.mandatoryPhotos}
          onUploadPhoto={uploadPhoto}
          onRemovePhoto={removePhoto}
          onComplete={completePhotos}
          onBack={() => goTo(3)}
        />
      </div>
    );
  }

  if (step === 5) {
    return (
      <div className="max-w-lg mx-auto">
        <InspectionSummary
          data={data}
          onGenerateReport={() => goTo(6)}
          onBack={() => goTo(4)}
        />
      </div>
    );
  }

  if (step === 6) {
    return (
      <div className="max-w-lg mx-auto">
        <ReportGenerator
          data={data}
          onBack={() => goTo(5)}
          onNewInspection={() => void handleFullReset()}
        />
      </div>
    );
  }

  return null;
};

export default Index;
