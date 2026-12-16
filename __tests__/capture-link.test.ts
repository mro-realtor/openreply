import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/automations/route";

vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/workspace-access", () => ({
  getCurrentWorkspaceContext: async () => ({ workspaceId: "w", role: "OWNER" }),
  canManageWorkspace: () => true,
}));

it.each(["javascript:alert(1)", "ftp://example.org", "https://", "/guide"])(
  "rejects invalid after-capture URL %s before saving",
  async (afterCaptureLinkUrl) => {
    const response = await PATCH(new NextRequest("https://example.org/api/automations?id=a", {
      method: "PATCH",
      body: JSON.stringify({ afterCaptureLinkUrl }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).details.fieldErrors.afterCaptureLinkUrl).toBeDefined();
  },
);
