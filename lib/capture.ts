import { resolveChoice } from "./language";
import type {
  PhoneLead,
  CaptureSettings,
  Prisma,
} from "@/app/generated/prisma/client";
import { prisma } from "@/lib/db/client";
import { step } from "./phone";
import { buildLinkButtons } from "./link-buttons";
import { renderMessageWithoutLink } from "./tracking/message";
import { captureLabels, defaultFollowPrompt, defaults, isCaptureLink, linkMessages } from "./capture-defaults";
import { decryptToken } from "./meta/oauth";
import { getUserFollowStatus, sendDirectMessageWithButton, sendDirectMessage, sendDirectMessageWithLinkButton } from "./meta/client";
import { sendPageReply } from "./messenger/send";
import { isInstagramWindowOpen } from "./sequences/rules";
import { getDMQueue } from "./queue/client";

export async function handedOff(
  instagramAccountId: string,
  recipientId: string,
) {
  return !!(await prisma.phoneLead.findFirst({
    where: { contact: { instagramAccountId, recipientId }, handoff: true },
    select: { id: true },
  }));
}

export async function armInstagram(
  automation: { id: string; instagramAccountId: string },
  recipientId: string,
  username: string | null | undefined,
  keyword: string | null,
  mediaId: string | null,
  isTest = false,
) {
  const key = {
    instagramAccountId: automation.instagramAccountId,
    recipientId,
  };
  const contact = await prisma.contact.upsert({
    where: { instagramAccountId_recipientId: key },
    create: { ...key, username },
    update: { username: username ?? undefined },
  });
  await arm(recipientId, {
    contactId: contact.id,
    ...(isTest ? { isTest } : {}),
    automationId: automation.id,
    keyword,
    mediaId,
  });
}

export async function arm(
  recipientId: string,
  source:
    | { pageId: string }
    | {
        isTest?: boolean;
        contactId: string;
        automationId: string;
        keyword: string | null;
        mediaId: string | null;
      },
) {
  const key =
    "pageId" in source
      ? { pageId: source.pageId, recipientId }
      : { contactId: source.contactId };
  // Never replenish a retry or reopen a handed-off conversation.
  await prisma.phoneLead.createMany({
    data: [{ recipientId, ...source }],
    skipDuplicates: true,
  });
  await prisma.phoneLead.updateMany({
    where: { ...key, state: "stopped", handoff: false },
    data: {
      ...source,
      isTest: "contactId" in source && !!source.isTest,
      state: "waiting",
      openedAt: new Date(),
      reply: null,
      repliedAt: null,
    },
  });
}

async function consume(
  lead: PhoneLead,
  config: CaptureSettings | null,
  messageId: string,
  text: string,
  at: number | undefined,
  webhook: boolean,
  send: (text: string) => Promise<unknown>,
  link?: { url: string; send: () => Promise<boolean | null> },
): Promise<boolean> {
  if (lead.handoff || lead.messageId === messageId) return true;
  if (!config?.enabled || lead.state === "stopped") return false;
  if (
    !at ||
    at < lead.openedAt.getTime() ||
    (lead.repliedAt && at <= lead.repliedAt.getTime())
  )
    return true;
  const next = step(lead.state, text, at);
  if (!next) return false;
  const { send: action, ...fields } = next;
  const pendingLink = action === "confirm" && link && isCaptureLink(link.url)
    && isInstagramWindowOpen(at, Date.now()) ? link : undefined;
  const claimed = await prisma.phoneLead.updateMany({
    where: {
      id: lead.id,
      state: lead.state,
      openedAt: lead.openedAt,
      handoff: false,
    },
    data: {
      ...fields,
      reply: text,
      repliedAt: new Date(at),
      messageId,
      afterCaptureLinkUrl: link?.url ?? null,
      afterCaptureLinkSent: pendingLink ? null : false,
      webhookPending: webhook && next.handoff,
    },
  });
  if (!claimed.count) {
    // A valid reply may race the first invalid one. Retry against its new state.
    if (next.handoff && lead.state === "waiting") {
      const updated = await prisma.phoneLead.findUnique({
        where: { id: lead.id },
      });
      if (updated?.state === "retry")
        return consume(updated, config, messageId, text, at, webhook, send, link);
    }
    return true;
  }
  let sent: boolean | null = false;
  try {
    if (!action || !isInstagramWindowOpen(at, Date.now())) return true;
    const key =
      action === "confirm"
        ? config.language === "es"
          ? "confirmEs"
          : "confirmEn"
        : config.language === "es"
          ? "askEs"
          : "askEn";
    await send(config[key] || defaults[key]);
    if (pendingLink && isInstagramWindowOpen(at, Date.now())) {
      sent = await pendingLink.send();
    }
  } finally {
    if (pendingLink && sent !== null) {
      await prisma.phoneLead.update({
        where: { id: lead.id },
        data: { afterCaptureLinkSent: sent },
      });
    }
  }
  return true;
}

export async function instagramReply(
  instagramId: string,
  recipientId: string,
  messageId: string,
  text: string,
  at?: number,
  payload?: string,
) {
  const account = await prisma.instagramAccount.findUnique({
    where: { instagramId },
    select: {
      id: true,
      accessToken: true,
      captureSettings: { select: { url: true } },
    },
  });
  if (!account) return true;
  const key = { instagramAccountId: account.id, recipientId };
  const contact = await prisma.contact.upsert({
    where: { instagramAccountId_recipientId: key },
    create: { ...key },
    update: {},
    include: { lead: true },
  });
  if (contact.choiceMessageId === messageId) return true;
  const followTap = payload?.startsWith("capturefollow:") ?? false;
  const fields = contact.customFields;
  const customFields: Prisma.InputJsonObject = {
    ...(fields && typeof fields === "object" && !Array.isArray(fields)
      ? fields
      : {}),
    lastMessage: text,
  };
  if (at && at <= Date.now())
    await prisma.contact.updateMany({
      where: {
        id: contact.id,
        OR: [
          { lastInteractionAt: null },
          { lastInteractionAt: { lt: new Date(at) } },
        ],
      },
      data: { lastInteractionAt: new Date(at), customFields: followTap ? undefined : customFields },
    });
  const lead = contact.lead;
  if (followTap) {
    if (!lead?.handoff || lead.state !== "captured" || !lead.phone ||
        lead.afterCaptureLinkSent !== null || payload !== `capturefollow:${lead.automationId}` ||
        !isInstagramWindowOpen(at, Date.now())) return true;
  } else if (lead?.handoff) return true;
  if (!followTap && contact.choiceAutomationId && at && isInstagramWindowOpen(at, Date.now())) {
    const choice = await resolveChoice(contact, payload?.startsWith("language:") ? payload.slice(9) : text, messageId, at);
    if (choice) return choice;
  }
  if (payload?.startsWith("language:")) return true;
  if (!lead) return false;
  if (!lead.automationId) return false;
  const campaign = await prisma.automation.findFirst({
    where: {
      id: lead.automationId,
      instagramAccountId: account.id,
      ...(lead.isTest && !followTap ? {} : { isActive: true }),
    },
    select: {
      languageChoice: true,
      captureSettings: true,
      afterCaptureLinkUrl: true,
      afterCaptureLinkButtonLabelEn: true,
      afterCaptureLinkButtonLabelEs: true,
      afterCaptureRequireFollow: true,
      followPromptMessage: true,
      followPromptButtonLabel: true,
      afterCaptureMessageEn: true,
      afterCaptureMessageEs: true,
    },
  });
  if (lead.isTest) console.info("[TEST] capture", lead.automationId);
  if (!campaign) return followTap;
  const config = campaign.languageChoice && campaign.captureSettings && contact.language
    ? { ...campaign.captureSettings, language: contact.language }
    : campaign.captureSettings ?? null;
  const url = (followTap && lead.afterCaptureLinkUrl) || campaign.afterCaptureLinkUrl;
  const spanish = config?.language === "es";
  const body = spanish
    ? campaign.afterCaptureMessageEs || linkMessages.es
    : campaign.afterCaptureMessageEn || linkMessages.en;
  const label = spanish
    ? campaign.afterCaptureLinkButtonLabelEs?.trim() || captureLabels.es
    : campaign.afterCaptureLinkButtonLabelEn?.trim() || captureLabels.en;

  // null leaves the link pending while the recipient follows and taps again.
  const sendLink = async (url: string) => {
    const token = decryptToken(account.accessToken);
    const follows = campaign.afterCaptureRequireFollow
      ? await getUserFollowStatus(token, recipientId) : true;
    if (!isInstagramWindowOpen(at, Date.now())) return false;
    if (follows === false) {
      await sendDirectMessageWithButton(
        token, instagramId, recipientId,
        renderMessageWithoutLink({
          message: campaign.followPromptMessage?.trim() || defaultFollowPrompt,
          commenterName: contact.username,
        }),
        campaign.followPromptButtonLabel?.trim() || "i'm following",
        `capturefollow:${lead.automationId}`,
      );
      return null;
    }
    if (followTap) {
      // Only one concurrent tap can claim this pending version of the lead.
      const claim = await prisma.phoneLead.updateMany({
        where: { id: lead.id, updatedAt: lead.updatedAt, afterCaptureLinkSent: null },
        data: { updatedAt: new Date() },
      });
      if (!claim.count) return null;
    }
    await sendDirectMessageWithLinkButton(
      token, instagramId, recipientId, body, buildLinkButtons([{ url, label }], null),
    );
    return true;
  };
  if (followTap) {
    if (!url || !isCaptureLink(url)) return true;
    let sent: boolean | null = false;
    try {
      sent = await sendLink(url);
    } finally {
      if (sent !== null) await prisma.phoneLead.update({
        where: { id: lead.id }, data: { afterCaptureLinkSent: sent },
      });
    }
    return true;
  }
  return consume(
    lead,
    config,
    messageId,
    text,
    at,
    !lead.isTest && !!(config?.url || account.captureSettings?.url),
    (message) =>
      sendDirectMessage(
        decryptToken(account.accessToken),
        instagramId,
        recipientId,
        message,
      ),
    url ? { url, send: () => sendLink(url) } : undefined,
  );
}

export async function facebookReply(pageId: string, eventId: string) {
  const event = await prisma.messengerEvent.findUnique({
    where: { pageId_eventId: { pageId, eventId } },
    include: { page: { include: { captureSettings: true } } },
  });
  if (!event || event.kind !== "MESSAGE") return;
  const { recipientId, page } = event;
  const lead = await prisma.phoneLead.findUnique({
    where: { pageId_recipientId: { pageId, recipientId } },
  });
  if (!lead) return;
  await consume(
    lead,
    page.captureSettings,
    eventId,
    event.text ?? "",
    event.receivedAt.getTime(),
    !!page.captureSettings?.url,
    async (text) => {
      if (!(await sendPageReply(pageId, page.accessToken, recipientId, text)))
        throw new Error("Messenger capture reply failed");
    },
  );
}

// Durable outbox. A Redis outage leaves the flag set for the next sweep.
export async function queueCaptures() {
  const rows = await prisma.phoneLead.findMany({
    // Wait for link delivery, but recover a pending webhook after a worker crash.
    where: {
      webhookPending: true,
      OR: [
        { afterCaptureLinkSent: { not: null } },
        { updatedAt: { lt: new Date(Date.now() - 5 * 60_000) } },
      ],
    },
    select: { id: true, updatedAt: true },
    take: 100,
  });
  for (const { id, updatedAt } of rows) {
    await getDMQueue().add(
      "contact-webhook",
      { leadId: id },
      {
        jobId: "capture_" + id,
        attempts: 5,
        backoff: { type: "exponential", delay: 30000 },
      },
    );
    await prisma.phoneLead.update({
      where: { id },
      data: { webhookPending: false, updatedAt },
    });
  }
}
