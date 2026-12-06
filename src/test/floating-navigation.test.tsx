import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import FloatingNavigation from "@/components/FloatingNavigation";

describe("FloatingNavigation", () => {
  it("shows Home, New Inspection, and Settings outside an inspection", () => {
    const onNewInspection = vi.fn();
    render(
      <FloatingNavigation
        isInspectionActive={false}
        onHome={vi.fn()}
        onNewInspection={onNewInspection}
      />,
    );

    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New inspection" }));
    expect(onNewInspection).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("replaces New Inspection with Share during an inspection", () => {
    render(
      <FloatingNavigation
        isInspectionActive
        inspectionId="insp-123"
        onHome={vi.fn()}
        onNewInspection={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Share inspection" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New inspection" })).not.toBeInTheDocument();
  });

  it("disables New Inspection while a draft is being created", () => {
    const onNewInspection = vi.fn();
    render(
      <FloatingNavigation
        isInspectionActive={false}
        onHome={vi.fn()}
        onNewInspection={onNewInspection}
        newInspectionLoading
      />,
    );

    const button = screen.getByRole("button", { name: "New inspection" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onNewInspection).not.toHaveBeenCalled();
  });
});
