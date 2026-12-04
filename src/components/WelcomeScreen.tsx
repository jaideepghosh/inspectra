import { ChevronRight, FileText, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SavedReport } from "@/lib/types";
import { getInspectionStats } from "@/lib/inspection-store";

interface WelcomeScreenProps {
  onStart: () => void;
  onResume: () => void;
  hasExisting: boolean;
  savedReports: SavedReport[];
  onOpenReport: (report: SavedReport) => void;
  onDeleteReport: (reportId: string) => void;
}

const WelcomeScreen = ({
  onStart,
  onResume,
  hasExisting,
  savedReports,
  onOpenReport,
  onDeleteReport,
}: WelcomeScreenProps) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-12 animate-slide-up">
      <h1 className="text-2xl font-display font-bold text-foreground text-center mb-10">
        <img src="/logo.png" width={200} />
      </h1>
      <p className="text-sm text-muted-foreground text-center mb-10 max-w-xs">
        Complete a professional Pre-Delivery Inspection before accepting your
        vehicle.
      </p>

      <div className="w-full max-w-xs space-y-3">
        <Button
          onClick={onStart}
          className="w-full h-14 text-base font-display font-semibold"
          size="lg"
        >
          NEW INSPECTION
          <ChevronRight className="w-5 h-5 ml-2" />
        </Button>

        {hasExisting && (
          <Button
            onClick={onResume}
            variant="outline"
            className="w-full h-14 text-base font-display border-primary/30 text-primary hover:bg-primary/10 hover:text-white"
            size="lg"
          >
            RESUME INSPECTION
          </Button>
        )}
      </div>

      {savedReports.length > 0 && (
        <section className="w-full max-w-lg mt-10">
          <h2 className="text-xs font-display text-primary mb-3">SAVED REPORTS</h2>
          <div className="space-y-3">
            {savedReports.map((report) => {
              const stats = getInspectionStats(report.inspection);
              const vehicle = report.inspection.vehicle;
              return (
                <div
                  key={report.id}
                  className="rounded-lg border border-border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] font-display px-2 py-0.5 rounded bg-primary/15 text-primary border border-primary/30 uppercase">
                          {report.inspection.vehicleType === "car" ? "Car" : "Motorcycle"}
                        </span>
                        <span className={`text-[10px] font-display ${stats.issues > 0 ? "text-warning" : "text-success"}`}>
                          {stats.issues > 0 ? "REVIEW" : "CLEAR"}
                        </span>
                      </div>
                      <p className="text-sm text-foreground truncate">
                        {vehicle.brand || "Unknown brand"} {vehicle.model || "vehicle"}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        VIN: {vehicle.vin || "—"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(report.savedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="outline" onClick={() => onOpenReport(report)}>
                        <FileText className="w-3.5 h-3.5 mr-1" /> View / PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete report for ${vehicle.model || "vehicle"}`}
                        onClick={() => onDeleteReport(report.id)}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <p className="text-xs text-muted-foreground mt-10 text-center">
        Synced securely to your account with offline support.
      </p>
    </div>
  );
};

export default WelcomeScreen;
