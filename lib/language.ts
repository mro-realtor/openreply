import { prisma } from "./db/client";
import { matchKeywords, stripSpecialCharacters } from "./utils/keyword-matcher";
import { isInstagramWindowOpen } from "./sequences/rules";
import type { Contact } from "@/app/generated/prisma/client";

export const prompt = "English / Español";
export const choices = [
  { title: "English", payload: "language:en" },
  { title: "Español", payload: "language:es" },
];

export function languageReply(text: string, retry: boolean, fallback: string) {
  const code = stripSpecialCharacters(text).toLowerCase();
  if (code === "en" || code === "es") return code;
  const en = matchKeywords(text, ["English", "ingles"]).matched;
  const es = matchKeywords(text, ["Español", "Spanish"]).matched;
  return en !== es ? (es ? "es" : "en") : retry ? fallback : null;
}

export async function askLanguage(
  automation: { id: string; instagramAccountId: string },
  recipientId: string,
  testRun?: string,
  messageId?: string,
) {
  const key = { instagramAccountId: automation.instagramAccountId, recipientId };
  const data = {
    choiceAutomationId: automation.id,
    choiceAt: new Date(),
    choiceRetry: false,
    choiceTestRun: testRun ?? null,
    choiceMessageId: messageId ?? null,
    testFollowId: null,
  };
  await prisma.contact.upsert({
    where: { instagramAccountId_recipientId: key },
    create: { ...key, ...data },
    update: data,
  });
}

export async function resolveChoice(contact: Contact, text: string, messageId: string, at: number) {
  if (
    !contact.choiceAutomationId ||
    !contact.choiceAt ||
    at < contact.choiceAt.getTime() ||
    !isInstagramWindowOpen(contact.choiceAt.getTime(), at)
  )
    return false;
  const targetId = contact.choiceAutomationId;
  const testRun = contact.choiceTestRun ?? undefined;
  const campaign = await prisma.automation.findFirst({
    where: {
      id: targetId,
      instagramAccountId: contact.instagramAccountId,
      languageChoice: true,
      ...(testRun ? {} : { isActive: true }),
    },
    select: { defaultLanguage: true },
  });
  if (!campaign) return false;
  const language = languageReply(text, contact.choiceRetry, campaign.defaultLanguage);
  const claimed = await prisma.contact.updateMany({
    where: {
      id: contact.id,
      choiceAt: contact.choiceAt,
      choiceRetry: contact.choiceRetry,
      choiceAutomationId: targetId,
    },
    data: {
      choiceMessageId: messageId,
      ...(language ? { language, choiceAutomationId: null } : { choiceRetry: true }),
    },
  });
  return claimed.count ? { language, targetId, testRun } : true;
}
