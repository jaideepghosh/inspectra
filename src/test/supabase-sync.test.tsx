import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clearAllStoresForTesting, idbGet } from "@/lib/idb";
import { registerAuthTokenProvider } from "@/lib/auth-token";
import {
  flushPendingDataSync,
  pullRemoteState,
  syncDraftToRemote,
  deleteDraftRemote,
  syncActiveInspectionToRemote,
  syncSavedReportToRemote,
  deleteSavedReportRemote,
} from "@/lib/data-sync";
import type { InspectionData, SavedReport } from "@/lib/types";
import WelcomeScreen from "@/components/WelcomeScreen";

const mockVerifyAuth0Request = vi.hoisted(() => vi.fn());
const mockDbQuery = vi.hoisted(() => vi.fn());
const mockDbConnect = vi.hoisted(() => vi.fn());

vi.mock("../../api/_lib/auth", () => ({
  verifyAuth0Request: mockVerifyAuth0Request,
  AuthError: class AuthError extends Error {
    status = 401;
  },
}));

vi.mock("pg", () => ({
  Pool: class Pool {
    query = mockDbQuery;
    connect = mockDbConnect;
  },
}));

import inspectionsHandler from "../../api/inspections/index";
import draftsHandler from "../../api/drafts/index";
import reportsHandler from "../../api/reports/index";
import { AuthError } from "../../api/_lib/auth";

function createMockResponse() {
  const response = {
    statusCode: 200,
    body: null as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      response.statusCode = code;
      return response;
    },
    json(value: unknown) {
      response.body = value;
      return response;
    },
    setHeader(name: string, value: string) {
      response.headers[name] = value;
    },
  };
  return response as unknown as VercelResponse & typeof response;
}

const inspection: InspectionData = {
  id: "insp-sync-1",
  vehicleType: "car",
  vehicle: {
    vehicleType: "car",
    brand: "Volkswagen",
    model: "Taigun",
    vin: "VIN-1",
    engineNumber: "ENG-1",
    color: "White",
    dealerName: "Dealer",
    odometer: "0",
  },
  checklist: [],
  mandatoryPhotos: [],
  startedAt: new Date().toISOString(),
  completedAt: null,
  currentStep: 1,
  currentSection: 0,
  updatedAt: new Date().toISOString(),
};

const report: SavedReport = {
  id: "report-sync-1",
  savedAt: new Date().toISOString(),
  inspection,
};

describe("Supabase API handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_CONNECTION_STRING =
      "postgres://user:password@localhost:5432/inspectra";
    process.env.AUTH0_DOMAIN = "example.us.auth0.com";
    mockDbConnect.mockResolvedValue({
      query: mockDbQuery,
      release: vi.fn(),
    });
  });

  it("requires Auth0 authentication and validates inspection payloads", async () => {
    const authError = new AuthError("Missing token");
    mockVerifyAuth0Request.mockRejectedValueOnce(authError);
    const unauthenticated = createMockResponse();
    await inspectionsHandler(
      { method: "GET", headers: {} } as unknown as VercelRequest,
      unauthenticated,
    );
    expect(unauthenticated.statusCode).toBe(401);

    mockVerifyAuth0Request.mockResolvedValue({ sub: "auth0|user-1" });
    mockDbQuery.mockResolvedValue({ rows: [] });
    const invalid = createMockResponse();
    await inspectionsHandler(
      {
        method: "PUT",
        headers: { authorization: "Bearer token" },
        body: { inspection: { id: "not-valid" } },
      } as unknown as VercelRequest,
      invalid,
    );
    expect(invalid.statusCode).toBe(400);
  });

  it("accepts browser preflight requests for collaborative inspection calls", async () => {
    const response = createMockResponse();
    await inspectionsHandler(
      { method: "OPTIONS", headers: { origin: "https://inspectra.example" } } as unknown as VercelRequest,
      response,
    );
    expect(response.statusCode).toBe(204);
    expect(response.headers["Access-Control-Allow-Methods"]).toContain("PATCH");
    expect(response.headers["Access-Control-Allow-Headers"]).toContain("Authorization");
  });

  it("scopes inspection writes and report reads to the verified Auth0 subject", async () => {
    mockVerifyAuth0Request.mockResolvedValue({ sub: "auth0|user-42" });
    mockDbQuery.mockResolvedValue({ rows: [] });
    const putResponse = createMockResponse();
    await inspectionsHandler(
      {
        method: "PUT",
        headers: { authorization: "Bearer token" },
        body: { inspection },
      } as unknown as VercelRequest,
      putResponse,
    );
    expect(putResponse.statusCode).toBe(200);
    const writeCalls = mockDbQuery.mock.calls.filter((call) =>
      String(call[0]).includes("INSERT INTO inspections"),
    );
    expect(writeCalls[0][1][0]).toBe("auth0|user-42");

    const reportsResponse = createMockResponse();
    await reportsHandler(
      { method: "GET", headers: { authorization: "Bearer token" } } as unknown as VercelRequest,
      reportsResponse,
    );
    const reportRead = mockDbQuery.mock.calls.find((call) =>
      String(call[0]).includes("FROM saved_reports"),
    );
    expect(reportRead?.[1]).toEqual(["auth0|user-42"]);
  });

  it("accepts authenticated draft upserts without replacing other drafts", async () => {
    mockVerifyAuth0Request.mockResolvedValue({ sub: "auth0|draft-owner" });
    const response = createMockResponse();
    await draftsHandler(
      {
        method: "PUT",
        headers: { authorization: "Bearer token" },
        body: { draft: inspection },
      } as unknown as VercelRequest,
      response,
    );

    expect(response.statusCode).toBe(200);
    const draftWrite = mockDbQuery.mock.calls.find((call) =>
      String(call[0]).includes("INSERT INTO inspections") && String(call[0]).includes("is_draft"),
    );
    expect(draftWrite?.[1][0]).toBe("auth0|draft-owner");
  });
});

describe("Offline-first data sync", () => {
  beforeEach(async () => {
    await clearAllStoresForTesting();
    registerAuthTokenProvider(async () => "auth-token");
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
  });

  it("queues offline inspection and report mutations, then flushes them", async () => {
    await syncActiveInspectionToRemote(inspection);
    await syncDraftToRemote(inspection);
    await syncSavedReportToRemote(report);
    await deleteSavedReportRemote(report.id);

    expect(await idbGet("kv", "pending-inspection-sync")).toEqual(inspection);
    expect(await idbGet("kv", "pending-draft-upserts")).toHaveProperty(inspection.id);
    expect(await idbGet("kv", "pending-report-upserts")).toHaveProperty(report.id);
    expect(await idbGet("kv", "pending-report-deletes")).toContain(report.id);
    await deleteDraftRemote(inspection.id);
    expect(await idbGet("kv", "pending-draft-deletes")).toContain(inspection.id);

    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    await flushPendingDataSync();
    expect(await idbGet("kv", "pending-inspection-sync")).toBeNull();
    expect(await idbGet("kv", "pending-draft-upserts")).toEqual({});
    expect(await idbGet("kv", "pending-draft-deletes")).toEqual([]);
  });

  it("pulls remote inspection and report state", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input) === "/api/inspections") {
        return new Response(
          JSON.stringify({
            activeInspection: inspection,
            vehicleDefaults: { car: inspection.vehicle, motorcycle: null },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ reports: [report] }), { status: 200 });
    });
    const state = await pullRemoteState();
    expect(state?.activeInspection?.id).toBe(inspection.id);
    expect(state?.reports[0].id).toBe(report.id);
  });
});

describe("Saved reports UI", () => {
  it("opens and deletes a synced report", () => {
    const onOpenReport = vi.fn();
    const onDeleteReport = vi.fn();
    render(
      <WelcomeScreen
        onStart={vi.fn()}
        onResume={vi.fn()}
        hasExisting={false}
        savedReports={[report]}
        onOpenReport={onOpenReport}
        onDeleteReport={onDeleteReport}
      />,
    );
    expect(screen.getByText("SAVED REPORTS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /view \/ pdf/i }));
    fireEvent.click(screen.getByRole("button", { name: /delete report/i }));
    expect(onOpenReport).toHaveBeenCalledWith(report);
    expect(onDeleteReport).toHaveBeenCalledWith(report.id);
  });

  it("renders drafts beside saved reports", () => {
    const onResumeDraft = vi.fn();
    const onDeleteDraft = vi.fn();
    render(
      <WelcomeScreen
        onStart={vi.fn()}
        onResume={vi.fn()}
        hasExisting
        drafts={[inspection]}
        onResumeDraft={onResumeDraft}
        onDeleteDraft={onDeleteDraft}
        savedReports={[report]}
        onOpenReport={vi.fn()}
        onDeleteReport={vi.fn()}
      />,
    );

    expect(screen.getByText("DRAFTS")).toBeInTheDocument();
    expect(screen.getByText("SAVED REPORTS")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /delete draft/i }));
    expect(onResumeDraft).toHaveBeenCalledWith(inspection);
    expect(onDeleteDraft).toHaveBeenCalledWith(inspection.id);
  });
});
