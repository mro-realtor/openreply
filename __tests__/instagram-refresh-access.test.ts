import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const {
  mockPrisma,
  mockContext,
  mockRefreshToken,
  mockGetUserInfo,
  mockSubscribe,
} = vi.hoisted(() => ({
  mockPrisma: {
    instagramAccount: { findFirst: vi.fn(), update: vi.fn() },
  },
  mockContext: vi.fn(),
  mockRefreshToken: vi.fn(),
  mockGetUserInfo: vi.fn(),
  mockSubscribe: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/workspace-access", () => ({
  getCurrentWorkspaceContext: mockContext,
  canManageWorkspace: vi.fn((role: string) => role === "OWNER" || role === "ADMIN"),
}));
vi.mock("@/lib/meta/oauth", () => ({
  decryptToken: vi.fn(() => "old-token"),
  encryptToken: vi.fn(() => "encrypted-new-token"),
}));
vi.mock("@/lib/meta/client", () => ({
  MetaApiError: class MetaApiError extends Error {
    constructor(
      public code: number,
      _subcode: number | undefined,
      _traceId: string | undefined,
      message: string
    ) {
      super(message);
    }
  },
  getUserInfo: mockGetUserInfo,
  refreshLongLivedToken: mockRefreshToken,
  subscribeInstagramAccountToWebhooks: mockSubscribe,
}));

import { POST } from "../app/api/instagram/refresh-access/route";

function makeRequest(instagramAccountId = "account_1") {
  return new NextRequest("https://openreply.test/api/instagram/refresh-access", {
    method: "POST",
    body: JSON.stringify({ instagramAccountId }),
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockContext.mockResolvedValue({ workspaceId: "workspace_1", role: "ADMIN" });
  mockPrisma.instagramAccount.findFirst.mockResolvedValue({
    id: "account_1",
    username: "mro.realtor",
    instagramId: "ig_1",
    accessToken: "encrypted-old-token",
  });
  mockRefreshToken.mockResolvedValue({ accessToken: "new-token", expiresIn: 5184000 });
  mockGetUserInfo.mockResolvedValue({ id: "app_id", user_id: "ig_1" });
  mockSubscribe.mockResolvedValue({ success: true });
  mockPrisma.instagramAccount.update.mockResolvedValue({ id: "account_1" });
});

describe("Instagram repair access endpoint", () => {
  it("refreshes the selected workspace account and restores its webhook", async () => {
    const response = await POST(makeRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      data: { username: "mro.realtor", webhookSubscribed: true },
    });
    expect(mockPrisma.instagramAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "account_1", workspaceId: "workspace_1" },
      })
    );
    expect(mockSubscribe).toHaveBeenCalledWith("ig_1", "new-token");
    expect(mockPrisma.instagramAccount.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "account_1" },
        data: expect.objectContaining({
          accessToken: "encrypted-new-token",
          webhookSubscribed: true,
        }),
      })
    );
  });

  it("asks the client to run targeted OAuth when Meta has revoked the token", async () => {
    const { MetaApiError } = await import("@/lib/meta/client");
    mockRefreshToken.mockRejectedValue(
      new MetaApiError(190, undefined, undefined, "Token expired")
    );

    const response = await POST(makeRequest());
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.reconnectRequired).toBe(true);
    expect(mockPrisma.instagramAccount.update).not.toHaveBeenCalled();
  });

  it("never repairs an Instagram account outside the active workspace", async () => {
    mockPrisma.instagramAccount.findFirst.mockResolvedValue(null);

    const response = await POST(makeRequest());

    expect(response.status).toBe(404);
    expect(mockRefreshToken).not.toHaveBeenCalled();
  });
});
