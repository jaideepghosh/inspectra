import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { clearAllStoresForTesting, idbDelete, idbGet } from "@/lib/idb";
import { registerAuthTokenProvider } from "@/lib/auth-token";
import {
  buildPhotoKey,
  clearPhotoObjectUrlCache,
  deletePhoto,
  flushPendingPhotoSync,
  getPhotoBytes,
  savePhotoFile,
} from "@/lib/media-store";

const { mockJwtVerify, mockGetSignedUrl, mockS3Send } = vi.hoisted(() => ({
  mockJwtVerify: vi.fn(),
  mockGetSignedUrl: vi.fn(),
  mockS3Send: vi.fn(),
}));

vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn(() => "mock-jwks"),
  jwtVerify: mockJwtVerify,
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send = mockS3Send;
  }
  class PutObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class GetObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class DeleteObjectCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  class DeleteObjectsCommand {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  return {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
    DeleteObjectsCommand,
  };
});

import presignHandler from "../../api/photos/presign";
import deleteHandler from "../../api/photos/index";

function createMockResponse() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res as unknown as VercelResponse & {
    statusCode: number;
    body: unknown;
  };
}

describe("Vercel Tigris API handlers", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH0_DOMAIN = "example.us.auth0.com";
    process.env.AUTH0_CLIENT_ID = "test-client-id";
    process.env.TIGRIS_STORAGE_ACCESS_KEY_ID = "tid_test";
    process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY = "tsec_test";
    process.env.TIGRIS_STORAGE_BUCKET = "inspectra-test-bucket";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("rejects unauthenticated presign requests with 401", async () => {
    const req = {
      method: "POST",
      headers: {},
      body: { action: "put", photoKey: "insp-1/mp-front" },
    } as unknown as VercelRequest;
    const res = createMockResponse();

    await presignHandler(req, res);
    expect(res.statusCode).toBe(401);
  });

  it("rejects path traversal and non-image content types", async () => {
    mockJwtVerify.mockResolvedValue({ payload: { sub: "auth0|user123" } });

    const badKeyReq = {
      method: "POST",
      headers: { authorization: "Bearer valid-jwt" },
      body: { action: "put", photoKey: "../other-user/secret" },
    } as unknown as VercelRequest;
    const badKeyRes = createMockResponse();
    await presignHandler(badKeyReq, badKeyRes);
    expect(badKeyRes.statusCode).toBe(400);

    const badTypeReq = {
      method: "POST",
      headers: { authorization: "Bearer valid-jwt" },
      body: {
        action: "put",
        photoKey: "insp-1/mp-front",
        contentType: "application/javascript",
      },
    } as unknown as VercelRequest;
    const badTypeRes = createMockResponse();
    await presignHandler(badTypeReq, badTypeRes);
    expect(badTypeRes.statusCode).toBe(400);
  });

  it("issues user-scoped presigned PUT and GET URLs for Tigris", async () => {
    mockJwtVerify.mockResolvedValue({ payload: { sub: "auth0|user-42" } });
    mockGetSignedUrl.mockResolvedValue("https://t3.storage.dev/signed-url");

    const putReq = {
      method: "POST",
      headers: { authorization: "Bearer valid-jwt" },
      body: {
        action: "put",
        photoKey: "insp-99/mp-front",
        contentType: "image/jpeg",
      },
    } as unknown as VercelRequest;
    const putRes = createMockResponse();
    await presignHandler(putReq, putRes);

    expect(putRes.statusCode).toBe(200);
    expect(putRes.body).toEqual({
      url: "https://t3.storage.dev/signed-url",
      objectKey: "inspections/auth0_user-42/insp-99/mp-front",
      expiresIn: 300,
    });
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
    const putCmd = mockGetSignedUrl.mock.calls[0][1] as { input: unknown };
    expect(putCmd.input).toEqual({
      Bucket: "inspectra-test-bucket",
      Key: "inspections/auth0_user-42/insp-99/mp-front",
      ContentType: "image/jpeg",
    });

    const getReq = {
      method: "POST",
      headers: { authorization: "Bearer valid-jwt" },
      body: { action: "get", photoKey: "insp-99/mp-front" },
    } as unknown as VercelRequest;
    const getRes = createMockResponse();
    await presignHandler(getReq, getRes);
    expect(getRes.statusCode).toBe(200);
  });

  it("deletes user-scoped objects in Tigris via DELETE /api/photos", async () => {
    mockJwtVerify.mockResolvedValue({ payload: { sub: "auth0|user-42" } });
    mockS3Send.mockResolvedValue({});

    const req = {
      method: "DELETE",
      headers: { authorization: "Bearer valid-jwt" },
      body: { photoKeys: ["insp-99/mp-front", "insp-99/mp-rear"] },
    } as unknown as VercelRequest;
    const res = createMockResponse();

    await deleteHandler(req, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      deleted: [
        "inspections/auth0_user-42/insp-99/mp-front",
        "inspections/auth0_user-42/insp-99/mp-rear",
      ],
    });
    expect(mockS3Send).toHaveBeenCalledTimes(1);
  });
});

describe("Hybrid IndexedDB + Tigris media-store sync", () => {
  const originalOnLine = navigator.onLine;

  beforeEach(async () => {
    await clearAllStoresForTesting();
    clearPhotoObjectUrlCache();
    registerAuthTokenProvider(async () => "mock-auth0-jwt");
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    registerAuthTokenProvider(null);
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: originalOnLine,
    });
    vi.restoreAllMocks();
  });

  it("uploads captured photo to Tigris via presigned PUT and clears pending queue", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input, init) => {
        const url = String(input);
        if (url === "/api/photos/presign") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ url: "https://t3.storage.dev/upload-1" }),
              { status: 200 },
            ),
          );
        }
        if (url === "https://t3.storage.dev/upload-1" && init?.method === "PUT") {
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      });

    const key = buildPhotoKey("insp-10", "mp-front");
    const file = new File([new Uint8Array([1, 2, 3])], "front.jpg", {
      type: "image/jpeg",
    });

    await savePhotoFile(key, file);

    await vi.waitFor(async () => {
      const pending = await idbGet<Record<string, string>>(
        "kv",
        "pending-photo-uploads",
      );
      expect(pending).toEqual({});
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/photos/presign",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://t3.storage.dev/upload-1",
      expect.objectContaining({ method: "PUT" }),
    );
  });

  it("queues uploads and deletes when offline, then flushes when back online", async () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: false,
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input, init) => {
        const url = String(input);
        if (url === "/api/photos/presign") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ url: "https://t3.storage.dev/upload-retry" }),
              { status: 200 },
            ),
          );
        }
        if (
          url === "https://t3.storage.dev/upload-retry" &&
          init?.method === "PUT"
        ) {
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        if (url === "/api/photos" && init?.method === "DELETE") {
          return Promise.resolve(
            new Response(JSON.stringify({ deleted: [] }), { status: 200 }),
          );
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      });

    const uploadKey = buildPhotoKey("insp-11", "mp-front");
    const deleteKey = buildPhotoKey("insp-11", "mp-rear");

    await savePhotoFile(
      uploadKey,
      new File([new Uint8Array([4, 5, 6])], "front.jpg", { type: "image/jpeg" }),
    );
    await deletePhoto(deleteKey);

    // Nothing called while offline
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(
      await idbGet<Record<string, string>>("kv", "pending-photo-uploads"),
    ).toHaveProperty(uploadKey);
    expect(
      await idbGet<string[]>("kv", "pending-photo-deletes"),
    ).toContain(deleteKey);

    // Go back online and flush
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });
    await flushPendingPhotoSync();

    expect(
      await idbGet<Record<string, string>>("kv", "pending-photo-uploads"),
    ).toEqual({});
    expect(await idbGet<string[]>("kv", "pending-photo-deletes")).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/photos",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("falls back to Tigris presigned GET on IndexedDB cache miss and caches locally", async () => {
    const remoteBytes = new Uint8Array([255, 216, 255, 224]);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation((input) => {
        const url = String(input);
        if (url === "/api/photos/presign") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ url: "https://t3.storage.dev/download-1" }),
              { status: 200 },
            ),
          );
        }
        if (url === "https://t3.storage.dev/download-1") {
          return Promise.resolve(
            new Response(remoteBytes, {
              status: 200,
              headers: { "Content-Type": "image/jpeg" },
            }),
          );
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`));
      });

    const key = buildPhotoKey("insp-12", "mp-odometer");
    await idbDelete("photos", key);

    const first = await getPhotoBytes(key);
    expect(first?.bytes).toEqual(remoteBytes);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Second read should hit IndexedDB without calling fetch again
    fetchSpy.mockClear();
    const second = await getPhotoBytes(key);
    expect(second?.bytes).toEqual(remoteBytes);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
