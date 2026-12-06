import { InspectionData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface DraftConflictDialogProps {
  draft: InspectionData;
  onContinue: () => void;
  onStartNew: () => void;
  onCancel: () => void;
}

const DraftConflictDialog = ({
  draft,
  onContinue,
  onStartNew,
  onCancel,
}: DraftConflictDialogProps) => (
  <Dialog open onOpenChange={(open) => !open && onCancel()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Draft already exists</DialogTitle>
        <DialogDescription>
          An inspection draft already exists for VIN {draft.vehicle.vin}. Would you like to continue it or replace it with this new inspection?
        </DialogDescription>
      </DialogHeader>
      <div className="rounded-lg border border-border bg-card p-3 text-sm">
        <p className="font-medium text-foreground">
          {draft.vehicle.brand || "Unknown brand"} {draft.vehicle.model || "vehicle"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Last updated {new Date(draft.updatedAt ?? draft.startedAt).toLocaleString()}
        </p>
      </div>
      <DialogFooter className="gap-2 sm:gap-2">
        <Button type="button" variant="outline" onClick={onContinue}>
          Continue Draft
        </Button>
        <Button type="button" onClick={onStartNew}>
          Start New
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export default DraftConflictDialog;
