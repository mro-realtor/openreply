import ContactDirectory from "@/components/contact-directory";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { leads } from "@/lib/leads";

export default async function Contacts({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) return null;
  const q = String((await searchParams).q ?? "").trim();
  const rows = await leads(workspaceId, q);
  return (
    <main className="min-w-0 space-y-6 p-6 lg:p-8">
      <h1 className="text-xl font-semibold">Contacts</h1>
      <section className="panel rounded p-6 space-y-5">
        <h2 className="text-lg font-semibold">Captured phone numbers</h2>
        <form className="flex flex-wrap gap-3 items-center">
          <input
            className="rounded border border-border p-2 grow"
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Search contacts"
            placeholder="Name, account, phone, user ID or keyword"
          />
          <button className="bg-accent text-white rounded px-4 py-2">
            Search
          </button>
          <a
            className="text-accent"
            href={"/api/contacts/export?q=" + encodeURIComponent(q)}
          >
            Export CSV
          </a>
        </form>
        <div className="overflow-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr>
                {[
                  "Contact",
                  "Phone",
                  "Account",
                  "Keyword",
                  "Media",
                  "Captured (UTC)",
                ].map((x) => (
                  <th key={x} className="p-3">
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-border">
                  <td className="p-3">
                    {row.username && "@" + row.username}
                    <div className="text-muted">{row.recipientId}</div>
                  </td>
                  <td className="p-3">{row.phone}</td>
                  <td className="p-3">
                    {row.account} · {row.platform}
                  </td>
                  <td className="p-3">{row.keyword ?? "—"}</td>
                  <td className="p-3">{row.mediaId ?? "—"}</td>
                  <td className="p-3">
                    {row.updatedAt.slice(0, 16).replace("T", " ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="text-muted">
            {q
              ? "No matching contacts."
              : "Captured phone numbers will appear here for your team."}
          </p>
        )}
      </section>
      <ContactDirectory />
    </main>
  );
}
