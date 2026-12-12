import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { getBaseUrl, getMissingInstagramOAuthEnv } from "@/lib/env";
import {
  createOAuthState,
  getAuthorizationUrl,
  INSTAGRAM_CALLBACK_PATH,
  OAUTH_NONCE_COOKIE,
  OAUTH_STATE_MAX_AGE_SECONDS,
  oauthNonceCookieOptions,
} from "@/lib/meta/oauth";
import { getRedisConnection } from "@/lib/queue/client";

export async function GET() {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return NextResponse.redirect(`${getBaseUrl()}/login`);
  }
  if (!canManageWorkspace(context.role)) {
    return NextResponse.redirect(`${getBaseUrl()}/settings?instagram=forbidden`);
  }

  // getAuthorizationUrl and createOAuthState call requireEnv, which throws.
  // Without this check an incomplete .env surfaces as a 500 on a plain <a>
  // navigation, which reads to the user as the button doing nothing at all.
  const missingEnv = getMissingInstagramOAuthEnv();
  if (missingEnv.length > 0) {
    return NextResponse.redirect(
      `${getBaseUrl()}/settings?instagram=misconfigured&missing=${encodeURIComponent(
        missingEnv.join(",")
      )}`
    );
  }

  const redirectUri = `${getBaseUrl()}${INSTAGRAM_CALLBACK_PATH}`;
  const nonce = randomBytes(32).toString("base64url");
  const state = createOAuthState(context.workspaceId, nonce);
  await getRedisConnection().set(
    `oauth:instagram:nonce:${nonce}`,
    "pending",
    "EX",
    OAUTH_STATE_MAX_AGE_SECONDS
  );

  const response = NextResponse.redirect(getAuthorizationUrl(redirectUri, state));
  response.cookies.set(OAUTH_NONCE_COOKIE, nonce, oauthNonceCookieOptions());
  return response;
}
