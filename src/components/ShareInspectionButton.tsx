import { useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ShareInspectionButtonProps {
  inspectionId: string;
  compact?: boolean;
}

export default function ShareInspectionButton({ inspectionId, compact = false }: ShareInspectionButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const shareUrl = `${window.location.origin}/inspection/${encodeURIComponent(inspectionId)}`;

  const share = async () => {
    try {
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

  const label = status === "copied" ? "Link ready" : status === "failed" ? "Share failed" : "Share inspection";

  return compact ? (
    <Button
      type="button"
      size="icon"
      variant="default"
      aria-label={label}
      title={label}
      onClick={() => void share()}
      className="h-14 w-14 rounded-full shadow-lg"
    >
      <Share2 className="h-5 w-5" />
    </Button>
  ) : (
    <Button type="button" size="sm" variant="outline" onClick={() => void share()}>
      <Share2 className="w-3.5 h-3.5 mr-1.5" />
      {status === "copied" ? "LINK READY" : status === "failed" ? "SHARE FAILED" : "SHARE INSPECTION"}
    </Button>
  );
}
