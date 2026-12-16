import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/contacts/export/route";
import { delivery } from "@/lib/leads";

const { workspace, findMany, findUnique, findFirst } = vi.hoisted(() => ({
  workspace: vi.fn(),
  findMany: vi.fn(),
  findUnique: vi.fn(),
  findFirst: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getCurrentWorkspaceId: workspace }));
vi.mock("@/lib/db/client", () => ({
  prisma: { phoneLead: { findMany, findUnique }, automation: { findFirst } },
}));
const row = {
  id: "lead",
  recipientId: "ig-user",
  automationId: "automation",
  phone: "+16196650511",
  afterCaptureLinkUrl: "https://example.org/guide",
  afterCaptureLinkSent: true,
  keyword: "=2+2",
  createdAt: new Date(),
  updatedAt: new Date(),
  contact: {
    username: "test",
    instagramAccount: {
      id: "a",
      username: "account",
      instagramId: "ig",
      accessToken: "hidden",
      captureSettings: { url: "account-url", secret: "hidden" },
    },
  },
};
it("requires authentication before querying contacts", async () => {
  workspace.mockResolvedValueOnce(null);
  expect((await GET(new Request("https://example.org"))).status).toBe(401);
  expect(findMany).not.toHaveBeenCalled();
});
it("scopes both platforms and exports only safe fields", async () => {
  workspace.mockResolvedValueOnce("w");
  findMany.mockResolvedValueOnce([row]);
  const res = await GET(new Request("https://example.org?q=test"));
  expect(findMany.mock.calls[0][0].where.OR).toEqual([
    { contact: { instagramAccount: { workspaceId: "w" } } },
    { page: { workspaceId: "w" } },
  ]);
  const csv = await res.text();
  expect(csv).toContain("'=2+2");
  expect(csv).not.toContain("hidden");
});
it("selects the override as a pair and falls back to the account", async () => {
  findUnique.mockResolvedValue(row);
  findFirst.mockResolvedValueOnce({
    captureSettings: { url: "override", secret: "override-secret" },
  });
  const target = await delivery("lead");
  expect(target).toMatchObject({ url: "override", secret: "override-secret" });
  expect(JSON.parse(target!.body)).toMatchObject({
    afterCaptureLinkUrl: row.afterCaptureLinkUrl, afterCaptureLinkSent: true,
  });
  expect(target?.body).not.toContain("hidden");
  expect(await delivery("lead")).toMatchObject({
    url: "account-url",
    secret: "hidden",
  });
});
