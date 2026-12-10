import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ShareInspectionButtonProps {
  inspectionId: string;
  compact?: boolean;
  onEnsureReady?: (inspectionId: string) => Promise<boolean>;
}

export default function ShareInspectionButton({
  inspectionId,
  compact = false,
  onEnsureReady = async () => true,
}: ShareInspectionButtonProps) {
  const [status, setStatus] = useState<"idle" | "syncing" | "copied" | "failed" | "sync-failed">("idle");
  const shareUrl = `${window.location.origin}/inspection/${encodeURIComponent(inspectionId)}`;

  const share = async () => {
    if (status === "syncing") return;
    try {
      setStatus("syncing");
      const ready = await onEnsureReady(inspectionId);
      if (!ready) {
        setStatus("sync-failed");
        window.setTimeout(() => setStatus("idle"), 3000);
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "Inspectra inspection", url: shareUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        throw new Error("Clipboard unavailable");
      }
      setStatus("copied");
      window.setTimeout(() => setStatus("idle"), 2200);
    } catch {
      setStatus("failed");
      window.setTimeout(() => setStatus("idle"), 2200);
    }
  };

  const label = status === "syncing"
    ? "Syncing inspection"
    : status === "copied"
      ? "Link ready"
      : status === "sync-failed"
        ? "Sync required before sharing"
        : status === "failed"
          ? "Share failed"
          : "Share inspection";

  return compact ? (
    <Button
      type="button"
      size="icon"
      variant="default"
      aria-label={label}
      title={label}
      onClick={() => void share()}
      disabled={status === "syncing"}
      aria-busy={status === "syncing"}
      className="h-14 w-14 rounded-full shadow-lg"
    >
      <Share2 className="h-5 w-5" />
    </Button>
  ) : (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => void share()}
      disabled={status === "syncing"}
      aria-busy={status === "syncing"}
    >
      <Share2 className="w-3.5 h-3.5 mr-1.5" />
      {status === "syncing"
        ? "SYNCING INSPECTION…"
        : status === "copied"
          ? "LINK READY"
          : status === "sync-failed"
            ? "SYNC REQUIRED"
            : status === "failed"
              ? "SHARE FAILED"
              : "SHARE INSPECTION"}
    </Button>
  );
}
