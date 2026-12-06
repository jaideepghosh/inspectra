import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import {
  getDefaultChecklist,
  getDefaultMandatoryPhotos,
  getSectionNames,
} from "@/lib/inspection-data";
import {
  applyChecklistItemUpdate,
  applyMandatoryPhotoUpdate,
  createEmptyVehicleDetails,
  createNewInspection,
  deleteDraft,
  deleteSavedReport,
  findDraftsByVin,
  getInspectionStats,
  loadDrafts,
  loadInspection,
  loadSavedReports,
  loadVehicleDetails,
  saveReport,
  saveInspection,
  saveVehicleDetails,
} from "@/lib/inspection-store";
import { clearAllStoresForTesting } from "@/lib/idb";
import {
  buildPhotoKey,
  clearPhotoObjectUrlCache,
  getPhotoBytes,
  savePhotoFile,
} from "@/lib/media-store";
import BrandModelSelector from "@/components/BrandModelSelector";
import VehicleDetailsForm from "@/components/VehicleDetailsForm";

// Polyfill scrollIntoView & ResizeObserver for cmdk in jsdom
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

describe("Vehicle catalogs", () => {
  it("includes Volkswagen Taigun 1.5 GT Plus Sport DSG 2026 in public/cars.json", () => {
    const carsPath = path.resolve(process.cwd(), "public/cars.json");
    const cars = JSON.parse(fs.readFileSync(carsPath, "utf-8")) as Array<{
      brand_name: string;
      models: Array<{ id: number; name: string; tags: string }>;
    }>;

    const vw = cars.find((b) => b.brand_name === "Volkswagen");
    expect(vw).toBeDefined();
    expect(
      vw?.models.some(
        (m) => m.name === "Volkswagen Taigun 1.5 GT Plus Sport DSG 2026",
      ),
    ).toBe(true);
  });

  it("keeps public/bikes.json valid", () => {
    const bikesPath = path.resolve(process.cwd(), "public/bikes.json");
    const bikes = JSON.parse(fs.readFileSync(bikesPath, "utf-8")) as Array<{
      brand_name: string;
      models: Array<{ id: number; name: string; tags: string }>;
    }>;
    expect(bikes.length).toBeGreaterThan(0);
    expect(bikes[0].brand_name).toBeTruthy();
  });
});

describe("Inspection checklists & mandatory photos", () => {
  it("generates unique car checklist items mapped to car sections", () => {
    const sections = getSectionNames("car");
    const items = getDefaultChecklist("car");

    expect(sections).toHaveLength(9);
    expect(sections).toContain("Engine, DSG & Drivetrain");
    expect(sections).toContain("Climate Control & Infotainment");
    expect(items.length).toBeGreaterThan(50);

    const ids = new Set(items.map((i) => i.id));
    expect(ids.size).toBe(items.length);
    expect(items.every((i) => sections.includes(i.section))).toBe(true);
    expect(items.every((i) => i.photoKey === null)).toBe(true);
  });

  it("generates unique motorcycle checklist items mapped to motorcycle sections", () => {
    const sections = getSectionNames("motorcycle");
    const items = getDefaultChecklist("motorcycle");

    expect(sections).toHaveLength(9);
    expect(sections).toContain("Bike Identity");

    const ids = new Set(items.map((i) => i.id));
    expect(ids.size).toBe(items.length);
    expect(items.every((i) => sections.includes(i.section))).toBe(true);
  });

  it("returns 8 mandatory photos for cars and 6 for motorcycles", () => {
    const carPhotos = getDefaultMandatoryPhotos("car");
    const motoPhotos = getDefaultMandatoryPhotos("motorcycle");

    expect(carPhotos).toHaveLength(8);
    expect(carPhotos.map((p) => p.id)).toContain("mp-engine");
    expect(carPhotos.map((p) => p.id)).toContain("mp-interior");
    expect(motoPhotos).toHaveLength(6);
  });
});

describe("IndexedDB inspection & media store", () => {
  beforeEach(async () => {
    await clearAllStoresForTesting();
    clearPhotoObjectUrlCache();
  });

  it("creates and persists car inspections separately from motorcycle defaults", async () => {
    await saveVehicleDetails({
      vehicleType: "motorcycle",
      brand: "Triumph",
      model: "Speed 400",
      vin: "MOTO-VIN-1",
      engineNumber: "MOTO-ENG-1",
      color: "Black",
      dealerName: "Triumph Mumbai",
      odometer: "5",
    });

    const carInspection = await createNewInspection("car");
    expect(carInspection.vehicleType).toBe("car");
    expect(carInspection.vehicle.vin).toBe("");
    expect(carInspection.mandatoryPhotos).toHaveLength(8);

    const loaded = await loadInspection();
    expect(loaded?.id).toBe(carInspection.id);
    expect(loaded?.vehicleType).toBe("car");

    const motoDefaults = await loadVehicleDetails("motorcycle");
    expect(motoDefaults?.vin).toBe("MOTO-VIN-1");
  });

  it("repairs an empty persisted car checklist before rendering", async () => {
    const inspection = await createNewInspection("car");
    await saveInspection({ ...inspection, checklist: [], mandatoryPhotos: [] });

    const loaded = await loadInspection();
    expect(loaded?.checklist.length).toBeGreaterThan(50);
    expect(loaded?.checklist[0].section).toBe("Vehicle Identity & Documents");
    expect(loaded?.mandatoryPhotos).toHaveLength(8);
  });

  it("persists and finds multiple drafts by normalized VIN", async () => {
    const first = await createNewInspection("car");
    const second = await createNewInspection("motorcycle");
    await saveInspection({
      ...first,
      vehicle: { ...first.vehicle, vin: " vin-123 " },
    });
    await saveInspection({
      ...second,
      vehicle: { ...second.vehicle, vin: "MOTO-456" },
    });

    const drafts = await loadDrafts();
    expect(drafts.map((draft) => draft.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect((await findDraftsByVin("VIN-123")).map((draft) => draft.id)).toContain(first.id);
    await deleteDraft(first.id);
    expect((await loadDrafts()).map((draft) => draft.id)).not.toContain(first.id);
    expect((await loadDrafts()).map((draft) => draft.id)).toContain(second.id);
  });

  it("stores photo blobs, reads bytes for PDF, and cleans up unreferenced photos on report deletion", async () => {
    const inspection = await createNewInspection("car");
    const photoKey = buildPhotoKey(inspection.id, "mp-front");
    const file = new File([new Uint8Array([137, 80, 78, 71])], "front.png", {
      type: "image/png",
    });

    await savePhotoFile(photoKey, file);
    const bytesResult = await getPhotoBytes(photoKey);
    expect(bytesResult).not.toBeNull();
    expect(bytesResult?.bytes).toEqual(new Uint8Array([137, 80, 78, 71]));

    let updated = applyMandatoryPhotoUpdate(inspection, "mp-front", photoKey);
    updated = applyChecklistItemUpdate(updated, updated.checklist[0].id, {
      status: "pass",
    });
    expect(getInspectionStats(updated).photosUploaded).toBe(1);
    expect(getInspectionStats(updated).passed).toBe(1);

    const { saveInspection, clearInspection } = await import(
      "@/lib/inspection-store"
    );
    await saveInspection(updated);

    const report = await saveReport(updated);
    const reports = await loadSavedReports();
    expect(reports).toHaveLength(1);

    // Deleting the saved report retains the photo because the active inspection still references it
    await deleteSavedReport(report.id);
    expect(await loadSavedReports()).toHaveLength(0);
    expect(await getPhotoBytes(photoKey)).not.toBeNull();

    // Clearing the active inspection now cleans up the unreferenced photo
    await clearInspection();
    expect(await getPhotoBytes(photoKey)).toBeNull();
  });
});

describe("BrandModelSelector & VehicleDetailsForm UI", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("allows switching to Car and selecting Volkswagen Taigun 1.5 GT Plus Sport DSG 2026", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) => {
        const url = String(input);
        if (url === "/cars.json") {
          return Promise.resolve(
            new Response(
              JSON.stringify([
                {
                  brand_name: "Volkswagen",
                  models: [
                    {
                      id: 963,
                      name: "Volkswagen Taigun 1.5 GT Plus Sport DSG 2026",
                      tags: "suv",
                    },
                  ],
                },
              ]),
              { status: 200 },
            ),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                brand_name: "Triumph",
                models: [{ id: 1, name: "Speed 400", tags: "bikes" }],
              },
            ]),
            { status: 200 },
          ),
        );
      });

    const onSubmit = vi.fn();
    render(
      <BrandModelSelector
        initialVehicleType="motorcycle"
        onSubmit={onSubmit}
        onBack={vi.fn()}
      />,
    );

    // Toggle to Car
    fireEvent.click(screen.getByRole("radio", { name: /car/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith("/cars.json");
    });

    expect(screen.getByText("SELECT CAR")).toBeInTheDocument();

    // Open brand combobox and choose Volkswagen
    await waitFor(() => {
      expect(screen.getAllByRole("combobox")[0]).not.toBeDisabled();
    });
    fireEvent.click(screen.getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByRole("option", { name: "Volkswagen" }));

    // Wait for model combobox to become enabled, open it, and choose Taigun
    await waitFor(() => {
      expect(screen.getAllByRole("combobox")[1]).not.toBeDisabled();
    });
    fireEvent.click(screen.getAllByRole("combobox")[1]);
    fireEvent.click(
      await screen.findByRole("option", {
        name: "Volkswagen Taigun 1.5 GT Plus Sport DSG 2026",
      }),
    );

    const nextBtn = screen.getByRole("button", { name: /next: car details/i });
    await waitFor(() => {
      expect(nextBtn).not.toBeDisabled();
    });
    fireEvent.click(nextBtn);

    expect(onSubmit).toHaveBeenCalledWith(
      "car",
      "Volkswagen",
      "Volkswagen Taigun 1.5 GT Plus Sport DSG 2026",
    );
  });

  it("renders Car Details heading and Volkswagen placeholders in VehicleDetailsForm", () => {
    const initial = {
      ...createEmptyVehicleDetails("car"),
      brand: "Volkswagen",
      model: "Volkswagen Taigun 1.5 GT Plus Sport DSG 2026",
    };

    const onSubmit = vi.fn();
    render(
      <VehicleDetailsForm
        vehicleType="car"
        initial={initial}
        onSubmit={onSubmit}
        onBack={vi.fn()}
      />,
    );

    expect(screen.getByText("CAR DETAILS")).toBeInTheDocument();
    expect(
      screen.getByText("Enter the car information from documents."),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("e.g. Volkswagen Downtown"),
    ).toBeInTheDocument();

    const startBtn = screen.getByRole("button", { name: /start inspection/i });
    expect(startBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/vin \/ chassis number/i), {
      target: { value: "MEXA26CW9RT000999" },
    });
    fireEvent.change(screen.getByLabelText(/engine number/i), {
      target: { value: "DADA-999111" },
    });
    fireEvent.change(screen.getByLabelText(/dealer name/i), {
      target: { value: "Volkswagen Mumbai" },
    });

    expect(startBtn).not.toBeDisabled();
    fireEvent.click(startBtn);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        vehicleType: "car",
        vin: "MEXA26CW9RT000999",
        engineNumber: "DADA-999111",
        dealerName: "Volkswagen Mumbai",
      }),
    );
  });
});
