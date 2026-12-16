import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/flow-code/route";

const { context, flow, save, disable } = vi.hoisted(() => ({
  context: vi.fn(),
  flow: vi.fn(),
  save: vi.fn(),
  disable: vi.fn(),
}));
vi.mock("@/lib/workspace-access", () => ({ getCurrentWorkspaceContext: context }));
vi.mock("@/lib/db/client", () => ({
  prisma: {
    sequence: { findFirst: flow },
    automation: { findFirst: flow },
    flowCode: { upsert: save, deleteMany: disable },
  },
}));

function request(action: string, kind = "sequence") {
  return POST(
    new Request("http://localhost/api/flow-code", {
      method: "POST",
      body: JSON.stringify({ kind, flowId: "flow", action }),
    }),
  );
}
it("rejects non-owners and flows outside the current workspace", async () => {
  context.mockResolvedValueOnce({ role: "ADMIN", workspaceId: "workspace" });
  expect((await request("generate")).status).toBe(403);
  context.mockResolvedValueOnce({ role: "OWNER", workspaceId: "workspace" });
  flow.mockResolvedValueOnce(null);
  expect((await request("read")).status).toBe(404);
  expect(flow).toHaveBeenCalledWith({
    where: { workspaceId: "workspace", id: "flow" },
    select: { id: true },
  });
  expect(save).not.toHaveBeenCalled();
});
it.each(["automation", "sequence"])("rotates and disables a saved %s code", async (kind) => {
  context.mockResolvedValue({ role: "OWNER", workspaceId: "workspace" });
  flow.mockResolvedValue({ id: "flow" });
  const first = await (await request("generate", kind)).json();
  const second = await (await request("generate", kind)).json();
  expect(first.code).toMatch(/^OR-[a-f0-9]{32}$/);
  expect(second.code).not.toEqual(first.code);
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({
      create: { kind, flowId: "flow", code: second.code },
      update: { code: second.code },
    }),
  );
  await request("disable", kind);
  expect(disable).toHaveBeenLastCalledWith({ where: { kind, flowId: "flow" } });
});
