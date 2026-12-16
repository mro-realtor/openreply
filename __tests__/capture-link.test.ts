import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/automations/route";

vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ prisma: { automation: {
    findFirst: async () => ({ matchAnyPost: true, isActive: true }),
    update: async ({ data }: { data: unknown }) => data,
  } } }));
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

function patch(fields: object) {
  return PATCH(new NextRequest("https://example.org/api/automations?id=a", {
    method: "PATCH", body: JSON.stringify(fields),
  }));
}

it("normalizes post-capture labels and preserves activation", async () => {
  const response = await patch({
    afterCaptureLinkButtonLabelEn: "  Get offer ", afterCaptureLinkButtonLabelEs: "  ",
    afterCaptureRequireFollow: true, requireFollow: false, followPromptMessage: "Follow first",
  });
  expect(response.status).toBe(200);
  const { data } = await response.json();
  expect(data).toMatchObject({
    afterCaptureLinkButtonLabelEn: "Get offer", afterCaptureLinkButtonLabelEs: null,
    afterCaptureRequireFollow: true, followPromptMessage: "Follow first",
  });
  expect(data).not.toHaveProperty("isActive");
});

it.each([
  { afterCaptureLinkButtonLabelEn: "a".repeat(21) },
  { afterCaptureLinkButtonLabelEs: "a".repeat(21) },
  { afterCaptureRequireFollow: "false" },
])("rejects invalid capture settings %o", async fields => {
  expect((await patch(fields)).status).toBe(400);
});
