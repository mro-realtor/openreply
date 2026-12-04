import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import {
  getUserInfo,
  MetaApiError,
  refreshLongLivedToken,
  subscribeInstagramAccountToWebhooks,
} from "@/lib/meta/client";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";

const schema = z.object({ instagramAccountId: z.string().min(1) });

export async function POST(request: NextRequest) {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!canManageWorkspace(context.role)) {
    return NextResponse.json(
      { success: false, error: "Only workspace owners and admins can repair Instagram access" },
      { status: 403 }
    );
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Choose a connected Instagram account" }, { status: 400 });
  }

  const account = await prisma.instagramAccount.findFirst({
    where: {
      id: parsed.data.instagramAccountId,
      workspaceId: context.workspaceId,
    },
    select: {
      id: true,
      username: true,
      instagramId: true,
      accessToken: true,
    },
  });
  if (!account) {
    return NextResponse.json({ success: false, error: "Instagram account not found in this workspace" }, { status: 404 });
  }

  try {
    const currentToken = decryptToken(account.accessToken);
    const refreshed = await refreshLongLivedToken(currentToken);
    const user = await getUserInfo(refreshed.accessToken);
    const refreshedInstagramId = user.user_id ?? user.id;
    if (refreshedInstagramId !== account.instagramId) {
      return NextResponse.json(
        { success: false, error: "Meta returned a different Instagram account. No account settings were changed." },
        { status: 409 }
      );
    }

    let webhookSubscribed = false;
    let webhookError: string | undefined;
    let webhookReconnectRequired = false;
    try {
      const subscription = await subscribeInstagramAccountToWebhooks(
        account.instagramId,
        refreshed.accessToken
      );
      webhookSubscribed = Boolean(subscription.success);
    } catch (error) {
      webhookError = error instanceof Error ? error.message : "Webhook subscription failed";
      webhookReconnectRequired =
        error instanceof MetaApiError && [10, 190, 200].includes(error.code);
    }

    await prisma.instagramAccount.update({
      where: { id: account.id },
      data: {
        accessToken: encryptToken(refreshed.accessToken),
        tokenExpiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
        webhookSubscribed,
      },
    });

    return NextResponse.json({
      success: !webhookReconnectRequired,
      reconnectRequired: webhookReconnectRequired,
      error: webhookReconnectRequired
        ? "Your token is refreshed, but Meta needs you to approve the webhook permissions again."
        : undefined,
      data: { username: account.username, webhookSubscribed, webhookError },
    });
  } catch (error) {
    const reconnectRequired = error instanceof MetaApiError && [10, 190, 200].includes(error.code);
    return NextResponse.json(
      {
        success: false,
        reconnectRequired,
        error: reconnectRequired
          ? "Meta needs you to reconnect this account and approve its Instagram permissions."
          : error instanceof Error
            ? error.message
            : "Could not refresh Instagram access",
      },
      { status: reconnectRequired ? 409 : 502 }
    );
  }
}
