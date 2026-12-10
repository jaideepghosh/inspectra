import { useState } from "react";
import { Home, Plus, Settings, X } from "lucide-react";
import ShareInspectionButton from "@/components/ShareInspectionButton";

interface FloatingNavigationProps {
  isInspectionActive: boolean;
  inspectionId?: string;
  onHome: () => void;
  onNewInspection: () => void;
  onEnsureInspectionReadyForSharing?: (inspectionId: string) => Promise<boolean>;
  newInspectionLoading?: boolean;
}

const FloatingNavigation = ({
  isInspectionActive,
  inspectionId,
  onHome,
  onNewInspection,
  onEnsureInspectionReadyForSharing,
  newInspectionLoading = false,
}: FloatingNavigationProps) => {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const goHome = () => {
    setSettingsOpen(false);
    onHome();
  };

  return (
    <>
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-background/70 px-4 pb-28 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="settings-title" className="font-display text-sm font-bold text-foreground">
                SETTINGS
              </h2>
              <button
                type="button"
                aria-label="Close settings"
                className="rounded-md p-2 text-muted-foreground hover:bg-secondary hover:text-foreground"
                onClick={() => setSettingsOpen(false)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Settings will be available here soon.
            </p>
          </div>
        </div>
      )}

      <nav
        aria-label="Primary navigation"
        className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-border bg-card/95 p-2 shadow-2xl backdrop-blur supports-[padding:env(safe-area-inset-bottom)]:bottom-[calc(1rem+env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          aria-label="Home"
          title="Home"
          onClick={goHome}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <Home className="h-5 w-5" />
        </button>

        {isInspectionActive && inspectionId ? (
          <ShareInspectionButton
            compact
            inspectionId={inspectionId}
            onEnsureReady={onEnsureInspectionReadyForSharing}
          />
        ) : (
          <button
            type="button"
            aria-label="New inspection"
            title="New inspection"
            onClick={onNewInspection}
            disabled={newInspectionLoading}
            aria-busy={newInspectionLoading}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
          >
            <Plus className="h-6 w-6" />
          </button>
        )}

        <button
          type="button"
          aria-label="Settings"
          title="Settings"
          onClick={() => setSettingsOpen(true)}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <Settings className="h-5 w-5" />
        </button>
      </nav>
    </>
  );
};

export default FloatingNavigation;
