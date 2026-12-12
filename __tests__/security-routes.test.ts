import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as disconnect } from "@/app/api/instagram/disconnect/route";
import { POST as instagramWebhook } from "@/app/api/webhook/route";
import { POST as messengerWebhook } from "@/app/api/messenger/webhook/route";
import { GET as connect } from "@/app/api/instagram/connect/route";
import { GET as callback } from "@/app/api/instagram/callback/route";
import { GET as health } from "@/app/api/health/route";
import { GET as diagnostics } from "@/app/api/admin/diagnostics/route";
import { INSTAGRAM_CALLBACK_PATH, OAUTH_NONCE_COOKIE } from "@/lib/meta/oauth";

const mocks = vi.hoisted(() => ({
  context: vi.fn(),
  auth: vi.fn(),
  deleteMany: vi.fn(),
  createWebhookEvent: vi.fn(),
  updateWebhookEvent: vi.fn(),
  createOperationalEvent: vi.fn(),
  findOperationalEvents: vi.fn(),
  findMessengerPages: vi.fn(),
  createMessengerEvents: vi.fn(),
  queryRaw: vi.fn(),
  queueCounts: vi.fn(),
  ping: vi.fn(),
  redisSet: vi.fn(),
  redisDel: vi.fn(),
  workerHealth: vi.fn(),
  workerAlerts: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: {
    instagramAccount: { deleteMany: mocks.deleteMany },
    webhookEvent: {
      create: mocks.createWebhookEvent,
      update: mocks.updateWebhookEvent,
      findMany: vi.fn().mockResolvedValue([]),
    },
    operationalEvent: { create: mocks.createOperationalEvent, findMany: mocks.findOperationalEvents },
    messengerPage: { findMany: mocks.findMessengerPages },
    messengerEvent: { createMany: mocks.createMessengerEvents },
    dmLog: { findMany: vi.fn().mockResolvedValue([]) },
    $queryRaw: mocks.queryRaw,
  },
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/workspace-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/workspace-access")>(),
  getCurrentWorkspaceContext: mocks.context,
}));
vi.mock("@/lib/queue/client", () => ({
  getDMQueue: () => ({ getJobCounts: mocks.queueCounts }),
  getRedisConnection: () => ({ ping: mocks.ping, set: mocks.redisSet, del: mocks.redisDel }),
}));
vi.mock("@/lib/ops/worker-health", () => ({
  getWorkerHealth: mocks.workerHealth,
  getWorkerAlerts: mocks.workerAlerts,
}));

const baseUrl = "https://openreply.test";
const webhookSecret = "test-webhook-secret";

function post(path: string, body: string, headers?: HeadersInit) {
  return new NextRequest(baseUrl + path, { method: "POST", body, headers });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.context.mockResolvedValue({ workspaceId: "workspace-a", role: "OWNER" });
  vi.stubEnv("NEXTAUTH_URL", baseUrl);
  vi.stubEnv("NEXTAUTH_SECRET", "test-state-secret");
  vi.stubEnv("FACEBOOK_APP_SECRET", webhookSecret);
  vi.stubEnv("INSTAGRAM_APP_SECRET", webhookSecret);
  vi.stubEnv("MESSENGER_APP_SECRET", webhookSecret);
  vi.stubEnv("INSTAGRAM_APP_ID", "test-app-id");
  vi.stubEnv("ENCRYPTION_KEY", "0".repeat(64));
});

afterEach(() => vi.unstubAllEnvs());

describe("Instagram disconnect", () => {
  const path = "/api/instagram/disconnect";

  it.each(["{", "null", "{}", '{"accountId":42}', '{"accountId":""}', '{"accountId":"  "}'])(
    "rejects malformed input %s without deleting anything",
    async (body) => {
      expect((await disconnect(post(path, body))).status).toBe(400);
      expect(mocks.deleteMany).not.toHaveBeenCalled();
    }
  );

  it.each([[0, 404], [1, 200]])("scopes deletion to the account and workspace", async (count, status) => {
    mocks.deleteMany.mockResolvedValue({ count });
    expect((await disconnect(post(path, '{"accountId":"account-a"}'))).status).toBe(status);
    expect(mocks.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "account-a", workspaceId: "workspace-a" },
    });
  });
});

describe.each([
  { path: "/api/webhook", handler: instagramWebhook },
  { path: "/api/messenger/webhook", handler: messengerWebhook },
])("$path", ({ path, handler }) => {
  it.each([{}, { "x-hub-signature-256": "sha256=" + "0".repeat(64) }])(
    "rejects unauthenticated payloads without writes",
    async (headers) => {
      expect((await handler(post(path, '{"message":"untrusted"}', headers as HeadersInit))).status).toBe(401);
      expect(mocks.createWebhookEvent).not.toHaveBeenCalled();
      expect(mocks.createOperationalEvent).not.toHaveBeenCalled();
      expect(mocks.createMessengerEvents).not.toHaveBeenCalled();
    }
  );

  it.each([
    { body: "{}", length: "1048577" },
    { body: "é".repeat(524289), length: "2" },
  ])("rejects oversized payloads using both declared and actual byte size", async ({ body, length }) => {
    expect((await handler(post(path, body, { "content-length": length }))).status).toBe(413);
    expect(mocks.createWebhookEvent).not.toHaveBeenCalled();
    expect(mocks.createOperationalEvent).not.toHaveBeenCalled();
    expect(mocks.createMessengerEvents).not.toHaveBeenCalled();
  });

  it("processes authenticated payloads at the byte limit", async () => {
    const payload = path === "/api/webhook"
      ? { object: "instagram", entry: [] }
      : { object: "page", entry: [{ id: "page", messaging: [{
          sender: { id: "contact" }, recipient: { id: "page" }, timestamp: Date.now(),
          message: { mid: "message-id", text: "Hello" },
        }] }] };
    const body = JSON.stringify(payload).padEnd(1048576);
    const signature = "sha256=" + createHmac("sha256", webhookSecret).update(body).digest("hex");
    mocks.createWebhookEvent.mockResolvedValue({ id: "event" });
    mocks.findMessengerPages.mockResolvedValue([{ id: "page" }]);
    const response = await handler(post(path, body, { "x-hub-signature-256": signature }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    if (path === "/api/webhook") {
      expect(mocks.createWebhookEvent).toHaveBeenCalledOnce();
      expect(mocks.updateWebhookEvent).toHaveBeenCalledOnce();
    } else {
      expect(mocks.createMessengerEvents).toHaveBeenCalledOnce();
    }
  });
});

describe("Instagram OAuth callback", () => {
  it("sets a browser nonce and consumes it once even if callbacks arrive together", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await connect();
    const cookie = response.cookies.get(OAUTH_NONCE_COOKIE)!;
    expect(cookie).toMatchObject({
      httpOnly: true, secure: true, sameSite: "lax", path: INSTAGRAM_CALLBACK_PATH, maxAge: 600,
    });
    expect(cookie.value).toMatch(/^[\w-]{43}$/);
    expect(mocks.redisSet).toHaveBeenCalledWith(
      `oauth:instagram:nonce:${cookie.value}`, "pending", "EX", 600
    );

    const url = new URL(INSTAGRAM_CALLBACK_PATH, baseUrl);
    url.searchParams.set("state", new URL(response.headers.get("location")!).searchParams.get("state")!);
    url.searchParams.set("code", "test-code");

    for (const value of [undefined, "wrong"]) {
      const headers = value ? { cookie: `${OAUTH_NONCE_COOKIE}=${value}` } : undefined;
      const invalid = await callback(new NextRequest(url, { headers }));
      expect(invalid.headers.get("location")).toContain("instagram=invalid");
      expect(invalid.cookies.get(OAUTH_NONCE_COOKIE)).toMatchObject({
        path: INSTAGRAM_CALLBACK_PATH, maxAge: 0,
      });
    }
    expect(mocks.redisDel).not.toHaveBeenCalled();

    mocks.redisDel.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const headers = { cookie: `${OAUTH_NONCE_COOKIE}=${cookie.value}` };
    const results = await Promise.all([
      callback(new NextRequest(url, { headers })),
      callback(new NextRequest(url, { headers })),
    ]);
    expect(results.map((result) => result.headers.get("location"))).toEqual([
      baseUrl + "/login", baseUrl + "/settings?instagram=invalid",
    ]);
    expect(mocks.auth).toHaveBeenCalledOnce();
    for (const result of results) {
      expect(result.cookies.get(OAUTH_NONCE_COOKIE)).toMatchObject({
        path: INSTAGRAM_CALLBACK_PATH, maxAge: 0,
      });
    }
  });
});

describe("Health and diagnostics", () => {
  beforeEach(() => {
    mocks.ping.mockResolvedValue("PONG");
    mocks.queueCounts.mockResolvedValue({ waiting: 42 });
    mocks.workerHealth.mockResolvedValue({ healthy: true, heartbeat: { hostname: "internal-worker" } });
    mocks.workerAlerts.mockResolvedValue([{ message: "Internal worker alert" }]);
    mocks.findOperationalEvents.mockResolvedValue([]);
  });

  it("returns only coarse health status with the corresponding HTTP code", async () => {
    const healthy = await health();
    expect(healthy.status).toBe(200);
    expect(await healthy.json()).toEqual({ status: "ok" });

    mocks.queryRaw.mockRejectedValue(new Error("Internal database error"));
    const degraded = await health();
    expect(degraded.status).toBe(503);
    expect(await degraded.json()).toEqual({ status: "degraded" });
  });

  it.each([["MEMBER", false], ["ADMIN", true], ["OWNER", true]])(
    "checks the %s role before fetching global alerts",
    async (role, allowed) => {
      mocks.context.mockResolvedValue({ workspaceId: "workspace-a", role });
      const response = await diagnostics();
      expect(response.status).toBe(200);
      const { data } = await response.json();
      expect(data.workerAlerts).toHaveLength(allowed ? 1 : 0);
      expect(mocks.workerAlerts).toHaveBeenCalledTimes(allowed ? 1 : 0);
      expect(mocks.findOperationalEvents.mock.lastCall?.[0].where.OR).toEqual(
        allowed ? [{ workspaceId: "workspace-a" }, { workspaceId: null }] : [{ workspaceId: "workspace-a" }]
      );
    }
  );
});
