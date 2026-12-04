import { prisma } from "@/lib/db/client";
import { getUserMedia, type InstagramMedia } from "@/lib/meta/client";
import { decryptToken } from "@/lib/meta/oauth";
import { findNextPostOrReel } from "@/lib/automation-triggers";

export async function attachPendingNextMediaCampaigns(): Promise<{
  checked: number;
  bound: number;
  failedAccounts: number;
}> {
  const pending = await prisma.automation.findMany({
    where: { pendingNextReel: true, isActive: true },
    include: { instagramAccount: true },
  });

  const byAccount = new Map<
    string,
    {
      account: (typeof pending)[number]["instagramAccount"];
      automations: typeof pending;
    }
  >();
  for (const automation of pending) {
    const key = automation.instagramAccountId;
    const entry = byAccount.get(key);
    if (entry) entry.automations.push(automation);
    else
      byAccount.set(key, {
        account: automation.instagramAccount,
        automations: [automation],
      });
  }

  let bound = 0;
  let checked = 0;
  let failedAccounts = 0;

  for (const { account, automations } of byAccount.values()) {
    checked += automations.length;
    if (!account?.accessToken) continue;

    let feedMedia: InstagramMedia[];
    try {
      const token = decryptToken(account.accessToken);
      // One page returns the newest feed media, including posts and Reels.
      feedMedia = await getUserMedia(token, 100);
    } catch (error) {
      failedAccounts += 1;
      console.error("[next-media-trigger] media fetch failed", account.id, error);
      continue;
    }

    for (const automation of automations) {
      const nextMedia = findNextPostOrReel(feedMedia, automation.updatedAt);
      if (!nextMedia) continue;

      const result = await prisma.automation.updateMany({
        where: {
          id: automation.id,
          pendingNextReel: true,
          isActive: true,
        },
        data: {
          postId: nextMedia.id,
          postUrl: nextMedia.permalink ?? null,
          pendingNextReel: false,
        },
      });
      bound += result.count;
    }
  }

  return { checked, bound, failedAccounts };
}
