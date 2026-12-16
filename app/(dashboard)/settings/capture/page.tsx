import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/client";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";
import { encryptToken } from "@/lib/meta/oauth";
import { endpoint } from "@/lib/contact-webhook";
import { defaults } from "@/lib/capture-defaults";
import { z } from "zod";

async function admin() {
  const context = await getCurrentWorkspaceContext();
  if (!context || !canManageWorkspace(context.role)) redirect("/settings");
  return context.workspaceId;
}

const message = z.string().trim().max(1000).optional();
const schema = z.object({
  kind: z.enum(["account", "page", "automation"]),
  id: z.string().min(1),
  enabled: z.literal("on").optional(),
  language: z.enum(["en", "es"]).default("en"),
  confirmEn: message,
  confirmEs: message,
  askEn: message,
  askEs: message,
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => !value || !!endpoint(value)),
  secret: z.string().max(4096),
});
async function save(form: FormData) {
  "use server";
  const workspaceId = await admin();
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) redirect("/settings/capture?error=invalid");
  const { kind, id, enabled, url, secret, ...messages } = input.data;
  const where = { id, workspaceId };
  const select = { captureSettings: { select: { secret: true, url: true } } };
  const owner =
    kind === "account"
      ? await prisma.instagramAccount.findFirst({ where, select })
      : kind === "page"
        ? await prisma.messengerPage.findFirst({ where, select })
        : await prisma.automation.findFirst({ where, select });
  if (!owner) redirect("/settings");
  if (
    url &&
    !secret &&
    (!owner.captureSettings?.secret || url !== owner.captureSettings.url)
  )
    redirect("/settings/capture?error=secret");
  const key =
    kind === "account"
      ? { accountId: id }
      : kind === "page"
        ? { pageId: id }
        : { automationId: id };
  const data = {
    ...messages,
    enabled: kind !== "account" && !!enabled,
    url: url || null,
    secret: !url ? null : secret ? encryptToken(secret) : undefined,
  };
  await prisma.captureSettings.upsert({
    where: key,
    create: { ...key, ...data },
    update: data,
  });
  redirect("/settings/capture?saved=1");
}

export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const workspaceId = await admin();
  const { error, saved } = await searchParams;
  const where = { workspaceId };
  const captureSettings = {
    select: {
      enabled: true,
      language: true,
      askEn: true,
      askEs: true,
      confirmEn: true,
      confirmEs: true,
      url: true,
    },
  };
  const [accounts, pages, automations] = await Promise.all([
    prisma.instagramAccount.findMany({
      where,
      select: { id: true, username: true, captureSettings },
    }),
    prisma.messengerPage.findMany({
      where,
      select: { id: true, name: true, captureSettings },
    }),
    prisma.automation.findMany({
      where,
      select: {
        id: true,
        name: true,
        captureSettings,
        instagramAccount: { select: { username: true } },
      },
      orderBy: { name: "asc" },
    }),
  ]);
  const targets = [
    ...accounts.map((a) => ({
      ...a,
      kind: "account",
      label: "Instagram · @" + a.username,
    })),
    ...pages.map((a) => ({
      ...a,
      kind: "page",
      label: "Messenger · " + a.name,
    })),
    ...automations.map((a) => ({
      ...a,
      kind: "automation",
      label: a.name + " · @" + a.instagramAccount.username,
    })),
  ];
  const field = "block w-full border border-border rounded p-2 mt-1";
  return (
    <main className="max-w-2xl mx-auto space-y-4 text-sm">
      <h1 className="text-xl font-semibold">Phone capture and webhooks</h1>
      <p>
        Set an account webhook, then enable capture on individual campaigns. A
        campaign URL overrides the account URL. Clear the URL to remove a
        webhook.
      </p>
      {error ? (
        <p role="alert">
          Enter a valid HTTPS URL and supply a secret for every new or changed
          URL. Messages can contain up to 1,000 characters.
        </p>
      ) : saved ? (
        <p role="status">Settings saved.</p>
      ) : null}
      {targets.map(({ id, label, kind, captureSettings: c }) => (
        <details className="panel rounded p-5" key={kind + id}>
          <summary className="cursor-pointer font-semibold">
            {label}
            {c?.enabled ? " · Capture on" : ""}
            {c?.url ? " · Webhook set" : ""}
          </summary>
          <form action={save} className="space-y-4 mt-4">
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            {kind !== "account" && (
              <>
                <label>
                  <input
                    type="checkbox"
                    name="enabled"
                    defaultChecked={c?.enabled}
                  />{" "}
                  Wait for a US phone number
                </label>
                <p className="text-muted">
                  {kind === "page"
                    ? "Ask for a phone number in your manual Messenger reply. The next message starts capture."
                    : "Ask for a phone number in the main DM. Capture starts after the opening button and follow check, if enabled. It replaces sequences and scheduled follow-ups. Set an optional link in the campaign editor."}
                </p>
                <label className="block">
                  Reply language
                  <select
                    name="language"
                    className={field}
                    defaultValue={c?.language}
                  >
                    <option value="en">English</option>
                    <option value="es">Español</option>
                  </select>
                </label>
                {(Object.keys(defaults) as (keyof typeof defaults)[]).map(
                  (key) => (
                    <label className="block" key={key}>
                      {key.startsWith("ask") ? "Re-ask" : "Confirmation"} (
                      {key.slice(-2).toUpperCase()})
                      <textarea
                        className={field}
                        name={key}
                        maxLength={1000}
                        defaultValue={c?.[key] ?? ""}
                        placeholder={defaults[key]}
                      />
                    </label>
                  ),
                )}
              </>
            )}
            <label className="block">
              Webhook URL {kind === "automation" ? "override" : ""}
              <input
                className={field}
                type="url"
                name="url"
                placeholder="https://"
                defaultValue={c?.url ?? ""}
              />
            </label>
            <label className="block">
              Shared secret
              <input
                className={field}
                name="secret"
                type="password"
                autoComplete="new-password"
                placeholder={
                  c?.url ? "•••••••• Leave blank to keep" : "Required with URL"
                }
              />
            </label>
            <button className="bg-accent text-white px-4 py-2 rounded">
              Save settings
            </button>
          </form>
        </details>
      ))}
      {!targets.length && (
        <p>Connect an Instagram account or Facebook Page to get started.</p>
      )}
    </main>
  );
}
