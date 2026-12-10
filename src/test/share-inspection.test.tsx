import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ShareInspectionButton from "@/components/ShareInspectionButton";

const mockEnsureInspectionReadyForSharing = vi.hoisted(() => vi.fn());

describe("ShareInspectionButton", () => {
  it("syncs the inspection before copying the share link", async () => {
    mockEnsureInspectionReadyForSharing.mockResolvedValue(true);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <ShareInspectionButton
        inspectionId="insp-share-1"
        onEnsureReady={mockEnsureInspectionReadyForSharing}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /share inspection/i }));

    await waitFor(() => {
      expect(mockEnsureInspectionReadyForSharing).toHaveBeenCalledWith("insp-share-1");
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/inspection/insp-share-1`,
      );
    });
  });

  it("does not share when the inspection cannot be synchronized", async () => {
    mockEnsureInspectionReadyForSharing.mockResolvedValue(false);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <ShareInspectionButton
        inspectionId="insp-share-2"
        onEnsureReady={mockEnsureInspectionReadyForSharing}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /share inspection/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /sync required/i })).toBeInTheDocument());
    expect(writeText).not.toHaveBeenCalled();
  });
});
