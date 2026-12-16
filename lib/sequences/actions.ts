import type { Prisma, Contact } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";
import type { Logic } from "./logic";

export async function applyAction(
  step: Extract<Logic, { type: "action" }>,
  contact: Contact,
  start: (kind: "automation" | "sequence", id: string) => Promise<unknown>,
) {
  const key = step.key!;
  if (step.action === "automation" || step.action === "sequence") {
    await start(step.action, key);
    return;
  }
  const tags = new Set(contact.tags);
  const data: Prisma.ContactUpdateInput = {};
  if (step.action === "setField") {
    const fields = contact.customFields;
    data.customFields = {
      ...(fields && typeof fields === "object" && !Array.isArray(fields) ? fields : {}),
      [key]: step.value!,
    };
  } else {
    if (step.action === "removeTag") tags.delete(key);
    else tags.add(step.action === "handoff" ? "needs-human" : key);
    data.tags = [...tags];
    if (step.action === "handoff") {
      data.lead = {
        upsert: {
          create: { recipientId: contact.recipientId, handoff: true, state: "stopped" },
          update: { handoff: true },
        },
      };
    }
  }
  await prisma.contact.update({ where: { id: contact.id }, data });
}
