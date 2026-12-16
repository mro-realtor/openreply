import { prisma } from "@/lib/db/client";
import {
  refreshLongLivedToken,
  subscribeInstagramAccountToWebhooks,
} from "@/lib/meta/client";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";

export const TOKEN_REFRESH_DAYS_BEFORE_EXPIRY = 10;

export function getTokenRefreshCutoff(now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() + TOKEN_REFRESH_DAYS_BEFORE_EXPIRY);
  return cutoff;
}

export async function refreshExpiringInstagramTokens(now = new Date()) {
  const accounts = await prisma.instagramAccount.findMany({
    where: {
      accessToken: { not: "" },
      tokenExpiresAt: { not: null, lte: getTokenRefreshCutoff(now) },
    },
    select: {
      id: true,
      workspaceId: true,
      instagramId: true,
      username: true,
      accessToken: true,
    },
  });

  const results: Array<{
    instagramAccountId: string;
    username: string;
    status: "refreshed" | "failed";
    webhookSubscribed?: boolean;
    error?: string;
  }> = [];

  for (const account of accounts) {
    try {
      const currentToken = decryptToken(account.accessToken);
      const { accessToken, expiresIn } = await refreshLongLivedToken(currentToken);
      let webhookSubscribed = false;
      let webhookError: string | undefined;
      try {
        const subscription = await subscribeInstagramAccountToWebhooks(
          account.instagramId,
          accessToken
        );
        webhookSubscribed = Boolean(subscription.success);
      } catch (error) {
        webhookError = error instanceof Error ? error.message : "Webhook subscription failed";
      }
      await prisma.instagramAccount.update({
        where: { id: account.id },
        data: {
          accessToken: encryptToken(accessToken),
          tokenExpiresAt: new Date(now.getTime() + expiresIn * 1000),
          webhookSubscribed,
        },
      });
      if (webhookError) {
        await prisma.operationalEvent.create({
          data: {
            workspaceId: account.workspaceId,
            source: "TOKEN_REFRESH",
            level: "ERROR",
            message: `Token refreshed for @${account.username}, but webhook repair failed: ${webhookError}`,
            payload: { instagramAccountId: account.id, username: account.username },
          },
        });
      }
      results.push({
        instagramAccountId: account.id,
        username: account.username,
        status: "refreshed",
        webhookSubscribed,
        ...(webhookError ? { error: webhookError } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      await prisma.operationalEvent.create({
        data: {
          workspaceId: account.workspaceId,
          source: "TOKEN_REFRESH",
          level: "ERROR",
          message: `Token refresh failed for @${account.username}: ${message}`,
          payload: { instagramAccountId: account.id, username: account.username },
        },
      });
      results.push({
        instagramAccountId: account.id,
        username: account.username,
        status: "failed",
        error: message,
      });
    }
  }

  return { totalProcessed: accounts.length, results };
}
