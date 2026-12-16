import { beforeEach, describe, expect, it, vi } from "vitest";

const { enrollment, send, sendQuickReply, sendAttachment, usage } = vi.hoisted(() => ({
  enrollment: {
    createMany: vi.fn(),
    updateMany: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  send: vi.fn(),
  sendQuickReply: vi.fn(),
  sendAttachment: vi.fn(),
  usage: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  prisma: { phoneLead: { findFirst: async () => null }, sequenceEnrollment: enrollment, sequence: { findFirst: async () => ({ id: "seq", steps }) } },
}));
vi.mock("@/lib/meta/client", () => ({ sendDirectMessage: send, sendDirectMessageWithAttachment: sendAttachment, sendDirectMessageWithQuickReplies: sendQuickReply }));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: () => "token" }));
vi.mock("@/lib/billing/usage", () => ({
  reserveWorkspaceDMSend: usage,
  releaseWorkspaceDMReservation: vi.fn(),
}));

import { cancelOnReply, deliverDueSequenceSteps, enrollInSequence } from "@/lib/sequences/delivery";
import { resolveSequenceRoute, validateSequenceGraph } from "@/lib/sequences/graph";
import { sequenceSteps } from "@/lib/sequences/rules";

const steps = [{ message: "First", delayMinutes: 0 }, { message: "Second", delayMinutes: 2 }];
const campaign = { id: "campaign", sequenceId: "seq", workspaceId: "workspace", instagramAccountId: "account" };

describe("sequence delivery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    enrollment.findMany.mockResolvedValue([{ id: "entry" }]);
    enrollment.findUnique.mockResolvedValue({
      status: "PENDING",
      sequence: { id: "seq", enabled: true, workspaceId: "workspace" },
      automation: { ...campaign, isActive: true },
      account: { instagramId: "ig", accessToken: "encrypted" },
      nextStep: 0,
      recipientId: "contact",
      recipientName: null,
      interactionAt: new Date(Date.now() - 1_000),
      steps,
    });
    enrollment.updateMany.mockResolvedValue({ count: 1 });
    enrollment.findFirst.mockResolvedValue({ id: "entry" });
    usage.mockResolvedValue({ allowed: true });
  });

  it("requires a qualifying interaction and deduplicates enrollment", async () => {
    await enrollInSequence(campaign, "contact", null);
    expect(enrollment.createMany).not.toHaveBeenCalled();
    await enrollInSequence(campaign, "contact", null, Date.now() - 100);
    expect(enrollment.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
  });

  it("runs a paused test snapshot for its sender without reserving a production send", async () => {
    await enrollInSequence(campaign, "tester", null, Date.now() - 10, "run");
    expect(enrollment.createMany.mock.calls[0][0].data[0]).toMatchObject({
      recipientId: "test:run",
      testRecipient: "tester",
    });
    const entry = await enrollment.findUnique();
    enrollment.findUnique.mockResolvedValue({
      ...entry,
      recipientId: "test:run",
      testRecipient: "tester",
      sequence: { ...entry.sequence, enabled: false },
    });
    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledExactlyOnceWith("token", "ig", "tester", "First");
    expect(usage).not.toHaveBeenCalled();
  });

  it("advances a logic step without a send or reservation", async () => {
    const entry = await enrollment.findUnique();
    enrollment.findUnique.mockResolvedValue({
      ...entry,
      steps: [
        {
          id: "split",
          delayMinutes: 0,
          logic: { type: "randomizer", weights: [1, 1] },
          routes: { 0: "next", 1: "next" },
        },
        { id: "next", message: "Next", delayMinutes: 3 },
      ],
    });
    await deliverDueSequenceSteps();
    expect(send).not.toHaveBeenCalled();
    expect(usage).not.toHaveBeenCalled();
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ nextStep: 1, status: "PENDING" }) }),
    );
  });

  it("delivers a claimed step and schedules the next one", async () => {
    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledWith("token", "ig", "contact", "First");
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "PENDING", nextStep: 1 }),
    }));
  });

  it("follows a saved route to a non-adjacent message on the next worker pass", async () => {
    const entry = await enrollment.findUnique();
    const routedSteps = [
      { id: "start", routes: { next: "finish" }, message: "Start", delayMinutes: 0 },
      { id: "skipped", routes: { next: null }, message: "Skip", delayMinutes: 1 },
      { id: "finish", routes: { next: null }, message: "Finish", delayMinutes: 7 },
    ];
    enrollment.findUnique.mockResolvedValue({ ...entry, steps: routedSteps });

    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledWith("token", "ig", "contact", "Start");
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "PENDING", nextStep: 2, dueAt: expect.any(Date) }),
    }));

    send.mockClear();
    enrollment.findUnique.mockResolvedValue({ ...entry, steps: routedSteps, nextStep: 2 });
    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("token", "ig", "contact", "Finish");
    expect(send).not.toHaveBeenCalledWith("token", "ig", "contact", "Skip");
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "COMPLETED" }),
    }));
  });

  it("validates and resolves quick-reply output routes", () => {
    const steps: Array<{ id: string; routes: Record<string, string | null>; quickReplies?: Array<{ id: string; title: string }> }> = [
      {
        id: "question",
        quickReplies: [{ id: "buy", title: "Buy" }, { id: "rent", title: "Rent" }],
        routes: { "quickReply:buy": "buy_path", "quickReply:rent": "rent_path" },
      },
      { id: "buy_path", routes: { next: null } },
      { id: "rent_path", routes: { next: null } },
    ];

    expect(() => validateSequenceGraph(steps)).not.toThrow();
    expect(resolveSequenceRoute(steps, 0, "quickReply:buy")).toBe(1);
    expect(resolveSequenceRoute(steps, 0, "quickReply:rent")).toBe(2);
  });

  it("validates quick reply limits and prevents mixing website buttons with quick replies", () => {
    const makeStep = (quickReplies: Array<{ id: string; title: string }>) => [{
      id: "question",
      routes: {},
      message: "Choose",
      delayMinutes: 0,
      quickReplies,
    }];
    const oneChoice = [{ id: "buy", title: "Buy" }];

    expect(sequenceSteps.safeParse(makeStep(oneChoice)).success).toBe(true);
    expect(sequenceSteps.safeParse(makeStep(Array.from({ length: 14 }, (_, i) => ({ id: "r" + i, title: "Choice " + i })))).success).toBe(false);
    expect(sequenceSteps.safeParse([{
      ...makeStep(oneChoice)[0],
      buttons: [{ title: "Open", url: "https://example.com" }],
    }]).success).toBe(false);
  });

  it("sends uploaded media to the test recipient while waiting for a quick reply", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://example.test");
    try {
      enrollment.findUnique.mockResolvedValue({
        ...await enrollment.findUnique(),
        recipientId: "test:run",
        testRecipient: "tester",
        steps: [{
          ...steps[0], id: "question",
          quickReplies: [{ id: "buy", title: "Buy" }],
          contentBlocks: [
            { type: "pdf", url: "/media/guide.pdf" },
            { type: "image", url: "https://cdn.example.test/photo.jpg" },
          ],
        }],
      });
      await deliverDueSequenceSteps();
      expect(usage).not.toHaveBeenCalled();
      expect(sendQuickReply).toHaveBeenCalledWith("token", "ig", "tester", "First", [
        { title: "Buy", payload: "sequence:entry:step:question:reply:buy" },
      ]);
      expect(sendAttachment.mock.calls).toEqual([
        ["token", "ig", "tester", "file", "https://example.test/media/guide.pdf"],
        ["token", "ig", "tester", "image", "https://cdn.example.test/photo.jpg"],
      ]);
      expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: "WAITING" }),
      }));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sends quick replies and holds the enrollment until a choice arrives", async () => {
    const entry = await enrollment.findUnique();
    enrollment.findUnique.mockResolvedValue({
      ...entry,
      steps: [{
        id: "question",
        routes: {},
        quickReplies: [{ id: "buy", title: "Buy" }],
        message: "What are you looking for?",
        delayMinutes: 0,
      }],
    });

    await deliverDueSequenceSteps();

    expect(sendQuickReply).toHaveBeenCalledWith("token", "ig", "contact", "What are you looking for?", [
      { title: "Buy", payload: "sequence:seq:step:question:reply:buy" },
    ]);
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: "SENDING", nextStep: 0 }),
      data: expect.objectContaining({ status: "WAITING", nextStep: 0 }),
    }));
  });

  it("routes a waiting enrollment to the selected quick-reply target", async () => {
    const routeQuickReply = Reflect.get(
      await import("@/lib/sequences/delivery"),
      "routeSequenceQuickReply",
    ) as (instagramId: string, recipientId: string, payload: string, interactionAt: number) => Promise<string[]>;
    expect(routeQuickReply).toBeTypeOf("function");
    const interactionAt = Date.now() - 1_000;
    enrollment.findMany.mockResolvedValue([{
      id: "entry",
      sequenceId: "seq",
      nextStep: 0,
      steps: [
        {
          id: "question",
          routes: { "quickReply:buy": "finish", "quickReply:stop": null },
          quickReplies: [{ id: "buy", title: "Buy" }, { id: "stop", title: "Stop" }],
          message: "Choose",
          delayMinutes: 0,
        },
        { id: "skipped", routes: { next: null }, message: "Skip", delayMinutes: 1 },
        { id: "finish", routes: { next: null }, message: "Finish", delayMinutes: 7 },
      ],
    }]);

    const routed = await routeQuickReply("ig", "contact", "sequence:seq:step:question:reply:buy", interactionAt);

    expect(routed).toEqual(["entry"]);
    expect(enrollment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "entry", nextStep: 0, status: "WAITING" },
      data: expect.objectContaining({ status: "PENDING", nextStep: 2, interactionAt: new Date(interactionAt) }),
    }));
  });

  it("delivers an Inbox subscription without a campaign", async () => {
    const entry = await enrollment.findUnique();
    enrollment.findUnique.mockResolvedValue({ ...entry, automation: null });
    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledWith("token", "ig", "contact", "First");
  });

  it("skips the send if another worker already claimed it", async () => {
    enrollment.updateMany.mockResolvedValue({ count: 0 });
    await deliverDueSequenceSteps();
    expect(send).not.toHaveBeenCalled();
  });

  it("skips the send if a reply cancelled it after the claim", async () => {
    enrollment.findFirst.mockResolvedValue(null);
    await deliverDueSequenceSteps();
    expect(send).not.toHaveBeenCalled();
  });

  it("cancels older enrollments when the contact replies", async () => {
    const now = Date.now();
    await cancelOnReply("ig", "contact", now);
    expect(enrollment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ interactionAt: { lt: new Date(now) }, recipientId: "contact", status: { in: ["PENDING", "SENDING", "WAITING"] } }),
      data: expect.objectContaining({ status: "CANCELLED" }),
    }));
  });

  it("ignores a quick-reply payload that does not belong to the waiting step", async () => {
    const routeQuickReply = Reflect.get(
      await import("@/lib/sequences/delivery"),
      "routeSequenceQuickReply",
    ) as (instagramId: string, recipientId: string, payload: string, interactionAt: number) => Promise<string[]>;
    enrollment.findMany.mockResolvedValue([{
      id: "entry", sequenceId: "seq", nextStep: 0,
      steps: [{
        id: "question", routes: { "quickReply:buy": null },
        quickReplies: [{ id: "buy", title: "Buy" }], message: "Choose", delayMinutes: 0,
      }],
    }]);
    const routed = await routeQuickReply("ig", "contact", "sequence:other:step:question:reply:buy", Date.now());
    expect(routed).toEqual([]);
    expect(enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("expires quick reply waits after the Instagram messaging window closes", async () => {
    await deliverDueSequenceSteps();

    expect(enrollment.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: "WAITING", interactionAt: { lt: expect.any(Date) } }),
      data: { status: "EXPIRED", reason: "Instagram messaging window closed" },
    }));
  });

  it("marks an ambiguous delivery as failed without advancing", async () => {
    send.mockRejectedValueOnce(new Error("network interrupted"));
    await deliverDueSequenceSteps();
    expect(send).toHaveBeenCalledTimes(1);
    expect(enrollment.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: { status: "FAILED", reason: "network interrupted" },
    }));
  });
});
