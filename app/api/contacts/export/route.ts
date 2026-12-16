import { getCurrentWorkspaceId } from "@/lib/auth";
import { leads } from "@/lib/leads";
import { csvCell } from "@/lib/phone";

export async function GET(request: Request) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return new Response(null, { status: 401 });
  const rows = await leads(
    workspaceId,
    new URL(request.url).searchParams.get("q")?.trim() ?? "",
  );
  const columns = [
    "id",
    "platform",
    "accountId",
    "account",
    "recipientId",
    "username",
    "phone",
    "keyword",
    "automationId",
    "mediaId",
    "handoff",
    "createdAt",
    "updatedAt",
  ] as const;
  const csv = [
    columns.join(","),
    ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(",")),
  ].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contacts.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
