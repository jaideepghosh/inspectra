import { useState, useRef } from "react";
import { ChecklistItem, ItemStatus, VehicleType } from "@/lib/types";
import { getSectionNames } from "@/lib/inspection-data";
import { useStoredPhotoUrl } from "@/hooks/use-stored-photo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import ProgressBar from "@/components/ProgressBar";
import {
  ArrowLeft,
  ChevronRight,
  Check,
  AlertTriangle,
  Camera,
  MessageSquare,
  X,
  Undo2,
} from "lucide-react";

interface ItemPhotoThumbnailProps {
  photoKey: string | null;
  onRemove: () => void;
}

const ItemPhotoThumbnail = ({ photoKey, onRemove }: ItemPhotoThumbnailProps) => {
  const photoUrl = useStoredPhotoUrl(photoKey);
  if (!photoKey) return null;

  return (
    <div className="mt-3 relative w-20 h-20">
      {photoUrl ? (
        <img
          src={photoUrl}
          alt="Evidence"
          className="w-20 h-20 rounded-md object-cover"
        />
      ) : (
        <div className="w-20 h-20 rounded-md bg-secondary animate-pulse" />
      )}
      <button
        onClick={onRemove}
        aria-label="Remove item photo"
        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive rounded-full flex items-center justify-center"
      >
        <X className="w-3 h-3 text-destructive-foreground" />
      </button>
    </div>
  );
};

interface InspectionChecklistProps {
  vehicleType: VehicleType;
  items: ChecklistItem[];
  currentSection: number;
  onUpdateItem: (
    itemId: string,
    updates: Partial<Pick<ChecklistItem, "status" | "comment" | "photoKey">>,
  ) => void;
  onUploadItemPhoto: (itemId: string, file: File) => Promise<void>;
  onRemoveItemPhoto: (itemId: string) => Promise<void>;
  onSectionChange: (index: number) => void;
  onComplete: () => void;
  onBack: () => void;
}

const InspectionChecklist = ({
  vehicleType,
  items,
  currentSection,
  onUpdateItem,
  onUploadItemPhoto,
  onRemoveItemPhoto,
  onSectionChange,
  onComplete,
  onBack,
}: InspectionChecklistProps) => {
  const sectionNames = getSectionNames(vehicleType);
  const safeSectionIndex = Math.min(
    Math.max(currentSection, 0),
    Math.max(sectionNames.length - 1, 0),
  );
  const sectionItems = items.filter(
    (i) => i.section === sectionNames[safeSectionIndex],
  );
  const completedItems = items.filter((i) => i.status !== "pending").length;
  const [expandedComment, setExpandedComment] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activePhotoItem, setActivePhotoItem] = useState<string | null>(null);

  const isLastSection = safeSectionIndex === sectionNames.length - 1;

  const handlePhotoCapture = (itemId: string) => {
    setActivePhotoItem(itemId);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetItem = activePhotoItem;
    e.target.value = "";
    if (file && targetItem) {
      await onUploadItemPhoto(targetItem, file);
      setActivePhotoItem(null);
    }
  };

  const handleStatus = (itemId: string, status: ItemStatus, currentStatus: ItemStatus) => {
    onUpdateItem(itemId, {
      status: currentStatus === status ? "pending" : status,
    });
  };

  return (
    <div className="min-h-screen px-4 py-6 animate-slide-up">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />

      <button
        onClick={onBack}
        className="flex items-center text-muted-foreground mb-4 text-sm"
      >
        <ArrowLeft className="w-4 h-4 mr-1" /> Back
      </button>

      <ProgressBar
        current={completedItems}
        total={items.length}
        label="INSPECTION PROGRESS"
      />

      {/* Section tabs */}
      <div className="flex overflow-x-auto gap-2 mt-4 mb-6 pb-2 -mx-4 px-4 scrollbar-hide">
        {sectionNames.map((name, idx) => {
          const sItems = items.filter((i) => i.section === name);
          const done = sItems.every((i) => i.status !== "pending");
          const hasIssue = sItems.some((i) => i.status === "issue");
          return (
            <button
              key={name}
              onClick={() => onSectionChange(idx)}
              className={`flex-shrink-0 px-3 py-2 rounded-lg text-xs font-display font-medium transition-colors border ${
                idx === safeSectionIndex
                  ? "bg-primary text-primary-foreground border-primary"
                  : done
                    ? hasIssue
                      ? "bg-destructive/10 text-destructive border-destructive/30"
                      : "bg-success/10 text-success border-success/30"
                    : "bg-secondary text-secondary-foreground border-border"
              }`}
            >
              {name}
            </button>
          );
        })}
      </div>

      <h3 className="text-lg font-display font-bold text-foreground mb-4">
        {sectionNames[safeSectionIndex]}
      </h3>

      <div className="space-y-3">
        {sectionItems.map((item) => (
          <div
            key={item.id}
            className={`bg-card rounded-lg border p-4 transition-colors ${
              item.status === "pass"
                ? "border-success/30"
                : item.status === "issue"
                  ? "border-destructive/30"
                  : "border-border"
            }`}
          >
            <p className="text-sm text-foreground mb-3">{item.description}</p>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleStatus(item.id, "pass", item.status)}
                aria-label={item.status === "pass" ? "Undo Pass" : "Mark Pass"}
                aria-pressed={item.status === "pass"}
                title={item.status === "pass" ? "Undo Pass" : "Mark Pass"}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  item.status === "pass"
                    ? "bg-success text-success-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-success/20"
                }`}
              >
                {item.status === "pass" ? (
                  <Undo2 className="w-3.5 h-3.5" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {item.status === "pass" ? "Undo Pass" : "Pass"}
              </button>
              <button
                onClick={() => handleStatus(item.id, "issue", item.status)}
                aria-label={item.status === "issue" ? "Undo Issue" : "Mark Issue"}
                aria-pressed={item.status === "issue"}
                title={item.status === "issue" ? "Undo Issue" : "Mark Issue"}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${
                  item.status === "issue"
                    ? "bg-destructive text-destructive-foreground"
                    : "bg-secondary text-secondary-foreground hover:bg-destructive/20"
                }`}
              >
                {item.status === "issue" ? (
                  <Undo2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {item.status === "issue" ? "Undo Issue" : "Issue"}
              </button>
              <button
                onClick={() =>
                  setExpandedComment(
                    expandedComment === item.id ? null : item.id,
                  )
                }
                className={`p-2 rounded-md text-xs transition-colors ${
                  item.comment
                    ? "bg-primary/10 text-primary"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handlePhotoCapture(item.id)}
                className={`p-2 rounded-md text-xs transition-colors ${
                  item.photoKey
                    ? "bg-primary/10 text-primary"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            {expandedComment === item.id && (
              <div className="mt-3">
                <Textarea
                  placeholder="Add a note about this item..."
                  value={item.comment}
                  onChange={(e) =>
                    onUpdateItem(item.id, { comment: e.target.value })
                  }
                  className="bg-secondary border-border text-foreground text-sm min-h-[60px]"
                />
              </div>
            )}

            <ItemPhotoThumbnail
              photoKey={item.photoKey}
              onRemove={() => void onRemoveItemPhoto(item.id)}
            />
          </div>
        ))}
      </div>

      <div className="flex gap-3 mt-6 pb-8">
        {safeSectionIndex > 0 && (
          <Button
            variant="outline"
            onClick={() => onSectionChange(safeSectionIndex - 1)}
            className="flex-1 h-12 font-display border-border"
          >
            PREVIOUS
          </Button>
        )}
        <Button
          onClick={() =>
            isLastSection ? onComplete() : onSectionChange(safeSectionIndex + 1)
          }
          className="flex-1 h-12 font-display font-semibold"
        >
          {isLastSection ? "NEXT: PHOTOS" : "NEXT SECTION"}
          <ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </div>
  );
};

export default InspectionChecklist;
