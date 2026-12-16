import { prisma } from "@/lib/db/client";
import { getMetaGraphApiVersion } from "@/lib/env";
import { decryptToken } from "@/lib/meta/oauth";

export async function sendPageReply(
  pageId: string,
  accessToken: string,
  recipientId: string,
  text: string,
) {
  const response = await fetch(`https://graph.facebook.com/${getMetaGraphApiVersion()}/${pageId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${decryptToken(accessToken)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text } }),
  });
  if (!response.ok) return false;
  const result = await response.json() as { message_id?: string };
  if (result.message_id) {
    await prisma.messengerEvent.createMany({
      data: [{ pageId, recipientId, eventId: result.message_id, receivedAt: new Date(), kind: "OUTBOUND", text }],
      skipDuplicates: true,
    }).catch(() => console.error("[Messenger] Meta accepted a reply but history could not be saved"));
  }
  return true;
}
