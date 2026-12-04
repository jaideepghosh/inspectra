import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllStoresForTesting, idbGet } from "@/lib/idb";
import { registerAuthTokenProvider } from "@/lib/auth-token";
import { applyInspectionChange } from "@/lib/inspection-store";
import {
  pullCollaborativeInspection,
  syncInspectionPatch,
} from "@/lib/data-sync";
import type { InspectionData } from "@/lib/types";

const inspection: InspectionData = {
  id: "insp-collab-1",
  vehicleType: "motorcycle",
  vehicle: {
    vehicleType: "motorcycle",
    brand: "Honda",
    model: "CB350",
    vin: "VIN-1",
    engineNumber: "ENG-1",
    color: "Black",
    dealerName: "Dealer",
    odometer: "0",
  },
  checklist: [
    {
      id: "item-1",
      section: "Bike Identity",
      description: "Verify VIN",
      status: "pending",
      comment: "",
      photoKey: null,
    },
    {
      id: "item-2",
      section: "Wheels & Tyres",
      description: "Check tyre",
      status: "pending",
      comment: "",
      photoKey: null,
    },
  ],
  mandatoryPhotos: [],
  startedAt: new Date().toISOString(),
  completedAt: null,
  currentStep: 3,
  currentSection: 0,
};

describe("collaborative inspection state", () => {
  beforeEach(async () => {
    await clearAllStoresForTesting();
    registerAuthTokenProvider(async () => "auth-token");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("merges independent checkpoint changes without changing navigation", () => {
    const bike = applyInspectionChange(inspection, {
      mutationId: "m1",
      path: { kind: "checklist", itemId: "item-1", key: "status" },
      value: "pass",
      changedAt: new Date().toISOString(),
    });
    const wheels = applyInspectionChange(bike, {
      mutationId: "m2",
      path: { kind: "checklist", itemId: "item-2", key: "status" },
      value: "issue",
      changedAt: new Date().toISOString(),
    });

    expect(wheels.checklist.map((item) => item.status)).toEqual(["pass", "issue"]);
    expect(wheels.currentSection).toBe(0);
  });

  it("maps revision deltas and handles an empty 204 poll", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({
        inspectionId: inspection.id,
        revision: 2,
        changes: [{
          revision: 2,
          mutationId: "m1",
          path: { kind: "checklist", itemId: "item-1", key: "status" },
          value: "pass",
          changedAt: new Date().toISOString(),
        }],
      }), { status: 200 }),
    );
    const delta = await pullCollaborativeInspection(inspection.id, 1);
    expect(delta?.revision).toBe(2);
    expect(delta?.changes[0].changes[0].path).toEqual({
      kind: "checklist", itemId: "item-1", key: "status",
    });

    fetchSpy.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const empty = await pullCollaborativeInspection(inspection.id, 2);
    expect(empty).toEqual({ inspection: null, revision: 2, changes: [] });
  });

  it("queues a patch when offline", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    await syncInspectionPatch({
      inspectionId: inspection.id,
      baseRevision: 0,
      changes: [{
        mutationId: "offline-1",
        path: { kind: "checklist", itemId: "item-1", key: "comment" },
        value: "Needs a closer look",
        changedAt: new Date().toISOString(),
      }],
    });
    const pending = await idbGet<Record<string, unknown>>("kv", "pending-collaborative-patches");
    expect(pending?.[inspection.id]).toBeTruthy();
  });

  it("transmits a vehicle schema replacement atomically", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({
        inspection: { ...inspection, vehicleType: "car" },
        revision: 3,
        acceptedMutationIds: [],
      }), { status: 200 }),
    );

    const replacement = {
      vehicleType: "car" as const,
      vehicle: { ...inspection.vehicle, vehicleType: "car" as const },
      checklist: [{ ...inspection.checklist[0], id: "car-item-1" }],
      mandatoryPhotos: [],
    };
    await syncInspectionPatch({
      inspectionId: inspection.id,
      baseRevision: 2,
      changes: [],
      replacement,
    });

    const request = fetchSpy.mock.calls[0]?.[1];
    const body = JSON.parse(String(request?.body)) as { replacement?: typeof replacement };
    expect(body.replacement).toEqual(replacement);
  });
});
