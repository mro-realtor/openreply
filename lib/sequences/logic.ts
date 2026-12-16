import { z } from "zod";
import { matchKeywords } from "@/lib/utils/keyword-matcher";

const key = z.string().trim().min(1).max(100);
export const logicSchema = z.discriminatedUnion("type", [
  z
    .object({ type: z.literal("condition"), check: z.enum(["tag", "field", "keyword", "language"]), key })
    .refine((s) => s.check !== "language" || ["en", "es"].includes(s.key), "Choose en or es."),
  z
    .object({
      type: z.literal("action"),
      action: z.enum(["addTag", "removeTag", "setField", "automation", "sequence", "handoff"]),
      key: key.optional(),
      value: z.string().trim().min(1).max(1000).optional(),
    })
    .refine(
      (s) => s.action === "handoff" || (!!s.key && (s.action !== "setField" || !!s.value)),
      "Complete the action fields.",
    ),
  z.object({
    type: z.literal("randomizer"),
    weights: z.array(z.number().positive().max(1000000)).min(2).max(10),
  }),
]);
export type Logic = z.infer<typeof logicSchema>;
type Profile = { tags: string[]; language: string | null; customFields: unknown };

function fields(profile: Profile) {
  const value = profile.customFields;
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function condition(step: Extract<Logic, { type: "condition" }>, profile: Profile) {
  const data = fields(profile);
  switch (step.check) {
    case "tag":
      return profile.tags.includes(step.key);
    case "field":
      return Object.hasOwn(data, step.key) && data[step.key] != null && data[step.key] !== "";
    case "language":
      return profile.language === step.key;
    case "keyword":
      return matchKeywords(String(data.lastMessage ?? ""), [step.key]).matched;
  }
}

export function weightedBranch(weights: number[], random = Math.random) {
  let remaining = random() * weights.reduce((a, b) => a + b, 0);
  for (const [index, weight] of weights.entries()) {
    remaining -= weight;
    if (remaining < 0) return String(index);
  }
  return String(weights.length - 1);
}

export function outputs(logic?: Logic) {
  if (logic?.type === "condition") return ["yes", "no"];
  if (logic?.type === "randomizer") return logic.weights.map((_, i) => String(i));
  return ["next"];
}
