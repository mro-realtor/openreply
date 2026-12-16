import { prisma } from "./db/client";

const include = {
  contact: {
    select: {
      username: true,
      instagramAccount: { select: { instagramId: true, username: true } },
    },
  },
  page: { select: { name: true } },
} as const;

export async function leads(workspaceId: string, q: string) {
  const filter = { contains: q, mode: "insensitive" } as const;
  const rows = await prisma.phoneLead.findMany({
    include,
    where: {
      phone: { not: null },
      isTest: false,
      OR: [
        { contact: { instagramAccount: { workspaceId } } },
        { page: { workspaceId } },
      ],
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { recipientId: filter },
                  { phone: filter },
                  { keyword: filter },
                  { contact: { username: filter } },
                  { contact: { instagramAccount: { username: filter } } },
                  { page: { name: filter } },
                ],
              },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(publicLead);
}

export function publicLead(
  row: import("@/app/generated/prisma/client").Prisma.PhoneLeadGetPayload<{
    include: typeof include;
  }>,
) {
  const {
    id,
    recipientId,
    phone,
    keyword,
    automationId,
    mediaId,
    createdAt,
    updatedAt,
    handoff,
    contact,
    page,
    pageId,
  } = row;
  return {
    id,
    platform: pageId ? "facebook" : "instagram",
    accountId: pageId ?? contact?.instagramAccount.instagramId,
    account: page?.name ?? contact?.instagramAccount.username,
    recipientId,
    username: contact?.username ?? null,
    phone,
    keyword,
    automationId,
    mediaId,
    handoff,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export async function delivery(id: string) {
  const row = await prisma.phoneLead.findUnique({
    where: { id },
    include: {
      contact: {
        include: { instagramAccount: { include: { captureSettings: true } } },
      },
      page: { include: { captureSettings: true } },
    },
  });
  if (!row?.phone) return;
  const account = row.contact?.instagramAccount;
  const campaign =
    account && row.automationId
      ? await prisma.automation.findFirst({
          where: { id: row.automationId, instagramAccountId: account.id },
          select: { captureSettings: true },
        })
      : null;
  const target = campaign?.captureSettings?.url
    ? campaign.captureSettings
    : (account?.captureSettings ?? row.page?.captureSettings);
  if (target?.url && target.secret)
    return {
      url: target.url,
      secret: target.secret,
      body: JSON.stringify({
        ...publicLead(row),
        afterCaptureLinkUrl: row.afterCaptureLinkUrl,
        afterCaptureLinkSent: row.afterCaptureLinkSent,
      }),
    };
}
