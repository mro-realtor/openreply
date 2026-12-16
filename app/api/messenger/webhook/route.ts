import { routeMessengerEvent } from "@/lib/messenger/router";
import { getDMQueue } from "@/lib/queue/client";
import { verify } from "@/lib/webhook-signature";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { messengerEvents } from "@/lib/messenger/events";

export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const token = process.env.MESSENGER_VERIFY_TOKEN;
  const challenge = query.get("hub.challenge");
  if (
    token &&
    challenge &&
    query.get("hub.mode") === "subscribe" &&
    query.get("hub.verify_token") === token
  ) {
    return new NextResponse(challenge);
  }
  return new NextResponse(null, { status: 403 });
}

export async function POST(request: NextRequest) {
  const secret =
    process.env.MESSENGER_APP_SECRET || process.env.FACEBOOK_APP_SECRET;
  const signature = request.headers.get("x-hub-signature-256");
  const body = await request.text();
  if (!secret || !signature || !verify(secret, body, signature)) {
    return new NextResponse(null, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const events = messengerEvents(payload);
  if (events.length) {
    const pages = await prisma.messengerPage.findMany({
      where: { id: { in: events.map((event) => event.pageId) } },
      select: { id: true, captureSettings: { select: { enabled: true } } },
    });
    const known = new Map(
      pages.map((page) => [page.id, page.captureSettings?.enabled]),
    );
    for (const event of events) {
      const { pageId, recipientId, eventId, kind } = event;
      if (!known.has(pageId)) continue;
      const lead = await prisma.phoneLead.findUnique({
        where: { pageId_recipientId: { pageId, recipientId } },
        select: { state: true, handoff: true },
      });
      // An armed capture owns the next message, even if it contains a keyword.
      const capturing =
        known.get(pageId) &&
        kind === "MESSAGE" &&
        (lead?.state === "waiting" || lead?.state === "retry");
      if (lead?.handoff || capturing) {
        await prisma.messengerEvent.createMany({
          data: [event],
          skipDuplicates: true,
        });
        if (capturing && !lead?.handoff) {
          await getDMQueue().add(
            "facebook-reply",
            { pageId, eventId },
            {
              jobId:
                "fb_" +
                pageId +
                "_" +
                Buffer.from(eventId).toString("base64url"),
            },
          );
        }
      } else {
        await routeMessengerEvent(event);
      }
    }
  }
  return NextResponse.json({ success: true });
}
