import { it, expect, vi, afterEach } from "vitest";
import { facebookReply, queueCaptures } from "@/lib/capture";
const { event, lead, add } = vi.hoisted(() => ({
  event: { findUnique: vi.fn(), createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  lead: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  add: vi.fn(),
}));
vi.mock("@/lib/db/client", () => ({
  prisma: { messengerEvent: event, phoneLead: lead },
}));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "test" }));
vi.mock("@/lib/queue/client", () => ({ getDMQueue: () => ({ add }) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("captures a Page reply and records one confirmation", async () => {
  const send = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ message_id: "out" }) });
  vi.stubGlobal("fetch", send);
  event.findUnique.mockResolvedValue({
    kind: "MESSAGE",
    recipientId: "person",
    text: "6196650511",
    receivedAt: new Date(),
    page: { captureSettings: { enabled: true, confirmEn: "Thanks!" } },
  });
  lead.findUnique
    .mockResolvedValueOnce({ id: "l", state: "waiting", openedAt: new Date(0) })
    .mockResolvedValueOnce({ id: "l", handoff: true });
  lead.updateMany.mockResolvedValue({ count: 1 });
  await facebookReply("page", "in");
  await facebookReply("page", "in");
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(send.mock.calls[0][1].body).message.text).toBe("Thanks!");
  expect(event.createMany).toHaveBeenCalledOnce();
  expect(lead.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ handoff: true, phone: "+16196650511" }),
    }),
  );
});
it("queues only an ID with retries and keeps the outbox pending on failure", async () => {
  lead.findMany.mockResolvedValue([{ id: "lead", updatedAt: new Date() }]);
  add.mockRejectedValueOnce(new Error("offline"));
  await expect(queueCaptures()).rejects.toThrow("offline");
  expect(lead.update).not.toHaveBeenCalled();
  await queueCaptures();
  expect(add).toHaveBeenCalledWith(
    "contact-webhook",
    { leadId: "lead" },
    {
      jobId: "capture_lead",
      attempts: 5,
      backoff: { type: "exponential", delay: 30000 },
    },
  );
  expect(lead.update).toHaveBeenCalledOnce();
});
