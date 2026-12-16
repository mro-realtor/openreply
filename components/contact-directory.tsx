"use client";

import { useEffect, useMemo, useState } from "react";

type Contact = {
  id: string;
  username: string | null;
  displayName: string | null;
  recipientId: string;
  tags: string[];
  customFields: Record<string, unknown>;
  lastInteractionAt: string | null;
  instagramAccount: { username: string | null; name: string | null };
};

export default function ContactDirectory() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch("/api/contacts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setContacts(d.contacts ?? []))
      .finally(() => setLoading(false));
  }, []);
  const filtered = useMemo(
    () =>
      contacts.filter((c) =>
        `${c.displayName ?? ""} ${c.username ?? ""} ${c.recipientId} ${c.tags.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [contacts, query],
  );
  return (
    <section>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">Instagram contacts</h2>
          <p className="mt-1 text-sm text-muted">
            Instagram contacts captured from your connected conversations.
          </p>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search contacts…"
          aria-label="Search Instagram contacts"
          className="w-full max-w-sm rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
      </div>
      {loading ? (
        <p className="text-sm text-muted">Loading contacts…</p>
      ) : !filtered.length ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
          No contacts found yet. Start a conversation to populate this list.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((contact) => (
            <button
              type="button"
              key={contact.id}
              onClick={() => setSelected(contact)}
              className="rounded-xl border border-border bg-surface p-4 text-left transition hover:border-blue-400 hover:shadow-sm"
            >
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-full bg-blue-100 font-semibold text-blue-700">
                  {(contact.displayName ?? contact.username ?? "?")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {contact.displayName ??
                      `@${contact.username ?? contact.recipientId}`}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {contact.username
                      ? `@${contact.username}`
                      : contact.recipientId}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1">
                {contact.tags.length ? (
                  contact.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-surface-hover px-2 py-0.5 text-xs text-muted"
                    >
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-muted">No tags</span>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">
                {contact.instagramAccount.username
                  ? `@${contact.instagramAccount.username}`
                  : (contact.instagramAccount.name ?? "Instagram account")}
              </p>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelected(null)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Contact details"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-semibold">
                  {selected.displayName ??
                    selected.username ??
                    selected.recipientId}
                </h2>
                <p className="text-sm text-muted">
                  {selected.username
                    ? `@${selected.username}`
                    : selected.recipientId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close contact details"
                className="rounded px-2 py-1 text-xl text-muted hover:bg-surface-hover"
              >
                ×
              </button>
            </div>
            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-medium">Contact status</h3>
                <p className="mt-2 text-sm text-emerald-600">
                  Subscribed to automations
                </p>
                <p className="mt-2 text-sm text-muted">
                  Last interaction:{" "}
                  {selected.lastInteractionAt
                    ? new Date(selected.lastInteractionAt).toLocaleString()
                    : "Unknown"}
                </p>
                <p className="mt-2 text-sm text-muted">
                  Opted in through Instagram
                </p>
              </div>
              <div>
                <h3 className="text-sm font-medium">Contact tags</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selected.tags.length ? (
                    selected.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-700"
                      >
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-muted">No tags yet</span>
                  )}
                </div>
                <h3 className="mt-6 text-sm font-medium">Custom fields</h3>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-hover p-3 text-xs">
                  {JSON.stringify(selected.customFields, null, 2)}
                </pre>
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
