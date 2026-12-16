import { describe, expect, it, vi } from "vitest";
import type { Contact } from "@/app/generated/prisma/client";
import { languageReply, resolveChoice } from "@/lib/language";
import { condition, weightedBranch } from "@/lib/sequences/logic";
import { applyAction } from "@/lib/sequences/actions";
import { sequenceSteps } from "@/lib/sequences/rules";

const { update, claim } = vi.hoisted(() => ({ update: vi.fn(), claim: vi.fn(async () => ({ count: 1 })) }));
vi.mock("@/lib/db/client", () => ({
  prisma: {
    contact: { update, updateMany: claim },
    automation: { findFirst: async () => ({ defaultLanguage: "es" }) },
  },
}));

const profile = {
  id: "person",
  instagramAccountId: "ig",
  recipientId: "sender",
  language: "es",
  tags: ["member"],
  customFields: { city: "Madrid", lastMessage: "Más CAFÉ!", empty: "" },
} as unknown as Contact;

describe("language choice", () => {
  it.each([
    ["INGLÉS", "en"],
    ["English", "en"],
    ["ESPANOL", "es"],
    ["Español", "es"],
  ])("recognizes %s", (text, expected) => {
    expect(languageReply(text, false, "en")).toBe(expected);
  });
  it("claims a single retry then saves the configured fallback on this contact", async () => {
    const at = Date.now();
    const contact = {
      ...profile,
      choiceAutomationId: "flow",
      choiceAt: new Date(at - 100),
      choiceRetry: false,
    };
    expect(await resolveChoice(contact, "?", "m1", at)).toMatchObject({ language: null });
    expect(claim).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { choiceMessageId: "m1", choiceRetry: true } }),
    );
    expect(await resolveChoice({ ...contact, choiceRetry: true }, "?", "m2", at + 1)).toMatchObject({
      language: "es",
      targetId: "flow",
    });
    expect(claim).toHaveBeenLastCalledWith({
      where: expect.objectContaining({ id: "person", choiceRetry: true }),
      data: expect.objectContaining({ language: "es", choiceAutomationId: null }),
    });
  });
});

describe("sequence logic", () => {
  it.each([
    ["tag", "member", "missing"],
    ["field", "city", "empty"],
    ["keyword", "cafe", "ca"],
    ["language", "es", "en"],
  ] as const)("checks both %s outcomes", (check, yes, no) => {
    expect(condition({ type: "condition", check, key: yes }, profile)).toBe(true);
    expect(condition({ type: "condition", check, key: no }, profile)).toBe(false);
  });
  it.each([
    ["addTag", "vip", { tags: ["member", "vip"] }],
    ["removeTag", "member", { tags: [] }],
    ["setField", "size", { customFields: { ...(profile.customFields as object), size: "large" } }],
    [
      "handoff",
      "",
      {
        tags: ["member", "needs-human"],
        lead: {
          upsert: {
            create: { recipientId: "sender", handoff: true, state: "stopped" },
            update: { handoff: true },
          },
        },
      },
    ],
  ] as const)("executes %s", async (action, key, data) => {
    await applyAction({ type: "action", action, key, value: "large" }, profile, vi.fn());
    expect(update).toHaveBeenLastCalledWith({ where: { id: "person" }, data });
  });
  it.each(["automation", "sequence"] as const)("starts the selected %s", async (action) => {
    const start = vi.fn();
    await applyAction({ type: "action", action, key: "target" }, profile, start);
    expect(start).toHaveBeenCalledExactlyOnceWith(action, "target");
  });
  it("splits 10,000 seeded draws across relative weights", () => {
    let seed = 123;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const counts = [0, 0, 0];
    for (let i = 0; i < 10000; i++) counts[Number(weightedBranch([1, 2, 7], random))]++;
    counts.forEach((count, i) => expect(Math.abs(count - [1000, 2000, 7000][i])).toBeLessThan(150));
  });
  it("accepts logic alongside messages and rejects cycles, missing outputs and invalid weights", () => {
    const branch = {
      id: "check",
      delayMinutes: 0,
      logic: { type: "condition", check: "tag", key: "vip" },
      routes: { yes: "split", no: null },
    };
    const split = {
      id: "split",
      delayMinutes: 0,
      logic: { type: "randomizer", weights: [1, 2] },
      routes: { 0: "end", 1: null },
    };
    const end = { id: "end", delayMinutes: 0, message: "hello" };
    expect(sequenceSteps.safeParse([branch, split, end]).success).toBe(true);
    expect(sequenceSteps.safeParse([{ ...branch, routes: { yes: "check", no: null } }]).success).toBe(false);
    expect(sequenceSteps.safeParse([{ ...branch, routes: { yes: null } }]).success).toBe(false);
    expect(
      sequenceSteps.safeParse([{ ...split, logic: { ...split.logic, weights: [0, 0] } }, end]).success,
    ).toBe(false);
    expect(sequenceSteps.parse([{ message: "legacy", delayMinutes: 1 }])).toEqual([
      { message: "legacy", delayMinutes: 1 },
    ]);
  });
});
