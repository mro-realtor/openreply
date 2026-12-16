<div align="center">

# OpenReply

Open-sourced ManyChat for Instagram comment-to-DM automation.

[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](LICENSE)
[![Stars](https://img.shields.io/github/stars/diwenne/openreply?style=flat&color=black)](https://github.com/diwenne/openreply/stargazers)
[![Built with Next.js](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)

</div>

Someone comments `LINK` on your reel, and they get a DM with your link a second later. That is the whole idea. OpenReply watches the comments on your Instagram posts, and when a comment matches a keyword you set, it sends that person a private reply through the official Meta API. You can also post a public reply under the comment at the same time.

ManyChat does this and charges a monthly fee. OpenReply is the same core feature, free, running on your own infrastructure, with no seat limits and no plan caps.

> If this saves you a subscription or a weekend of building, a star on the repo genuinely helps other people find it.

## Why this exists

Comment-to-DM is one feature, but every tool that offers it wants a recurring subscription for it. The actual work is a webhook, a keyword match, and one API call to Meta. That does not need to cost anything to run for a single account.

OpenReply is built around Meta's official Instagram private replies. It does not scrape, it does not automate a browser, and it never asks for an Instagram password. That keeps your account inside Meta's rules, which matters if you care about not getting flagged.

## Features

- Keyword to DM. Match one or many keywords per post, whole-word or partial.
- Optional public reply. Post a visible comment reply on top of the DM.
- Tracked links. Swap a link for a tracked redirect and see clicks and CTR per campaign.
- Two link buttons. Send up to two tappable link buttons in one DM, each a separate tracked link with its own click stats.
- Follow gate. Optionally require a follow before you hand over the link. The DM asks the commenter to follow and tap a button; on tap, OpenReply checks Meta's `is_user_follow_business` flag and only sends the link once they follow, re-prompting until then. It fails open (sends the link anyway) when Instagram does not return follow status, so a real follower is never trapped.
- Personalization. Use `{username}` in your message to greet the commenter by name.
- Per-account rate limiting. Stays under Meta's documented cap of 750 private replies per hour, and queues the overflow instead of dropping it.
- Multiple Instagram accounts. Connect several professional accounts under one workspace, each with its own limits.
- Workspaces and roles. Owner, admin, and member roles with invite links, useful if you run this for clients.
- Campaign templates. Start from a preset instead of a blank form.
- Inbox. Read your Instagram DM conversations and reply from the dashboard, inside Meta's 24-hour messaging window. Cached so it loads instantly on repeat visits.
- DM logs. Every send, skip, and failure is logged with a reason.
- Self-comment filtering. Your own comments never trigger a reply, since Meta rejects DMing yourself anyway.

## How it works

1. Someone comments on your Instagram post or reel.
2. Meta sends a webhook to your OpenReply instance.
3. OpenReply checks the comment against your active campaigns.
4. On a keyword match, it queues a job.
5. A background worker sends the private reply, and the public reply if you enabled one.

The web app receives the webhook and serves the dashboard. A separate worker process does the sending, because the send has to survive rate limits and retries. Both talk to the same Postgres and Redis.

## Quick start

You need a few free accounts before anything works: a Meta developer app, a Resend account for login emails, and somewhere to host (Vercel for the web app, Railway for the worker plus Postgres and Redis). The Instagram account you connect has to be a Business or Creator account, not a personal one.

The honest version: the code deploys in minutes, but the Meta app setup is the part that takes real time. Read [docs/setup.md](docs/setup.md) before you start. It is the single setup guide, covering hosting, your domain, the environment, and every Meta wrong turn so you do not have to find them yourself.

### Deploy the web app

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/diwenne/openreply)

### Run it locally

```bash
git clone https://github.com/diwenne/openreply.git
cd openreply
npm install
cp .env.example .env      # then fill in the values, see docs/setup.md
docker-compose up -d      # starts Postgres and Redis
npm run db:migrate
npm run dev               # web app on http://localhost:3000
npm run worker            # in a second terminal, this sends the DMs
```

Two processes, always. `npm run dev` serves the app and receives webhooks. `npm run worker` is what actually sends the messages. If comments come in and no DM ever arrives, the worker is the first thing to check.

Full environment variables and the production layout are in [docs/setup.md](docs/setup.md).

## Set it up with your AI assistant

If you use Claude Code, Cursor, or a similar tool, the Meta setup is a lot faster with an assistant driving it. There is a ready-made prompt in the [Set it up with an AI assistant](docs/setup.md#set-it-up-with-an-ai-assistant) section of the setup guide. Paste it into your assistant inside a clone of this repo, hand over your keys as it asks, and it will walk you through connecting Instagram and going live.

## Tech stack

- Next.js 16 and React 19 for the web app and API routes
- Prisma 7 with PostgreSQL
- BullMQ on Redis for the send queue and the worker
- Auth.js (NextAuth) with email magic links through Resend
- Tailwind CSS for the interface
- The official Instagram API with Instagram Login

For the complete stack — application libraries, the two runtime processes, and the free services this runs on (Vercel, Neon, Redis Cloud, an Oracle Cloud always-free VM for the worker, Resend, Meta) — see [docs/stack.md](docs/stack.md).

## Contributing

Issues and pull requests are welcome. If you hit a Meta quirk that is not in the setup guide, a PR that documents it is worth as much as a code fix, because that is where everyone loses time.

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

## Credits

Built and maintained by Diwen Huang.

- GitHub: [@diwenne](https://github.com/diwenne)
- Website: [diwenhuang.ca](https://diwenhuang.ca)
- X: [@diwenne](https://x.com/diwenne)
- Instagram: [@devdiwen](https://instagram.com/devdiwen)

OpenReply is a fork of [instagram-comment-to-dm](https://github.com/im-anishraj/instagram-comment-to-dm) by [Anish Raj](https://github.com/im-anishraj), also MIT licensed. The billing layer and plan caps were removed, and the setup was documented from scratch.

## Star the repo

If OpenReply is useful to you, star it. It is the simplest way to help the project reach the next person looking for a free way to do this.

## License

MIT. See [LICENSE](LICENSE).

## Phone capture, Contacts and webhooks (Phase 1)

New campaigns start paused. Capture is off by default. Keyword matching ignores accents and case, so `GUÍA` matches `guia`. Whole-word matching still excludes `guiado`.

1. Save an Instagram campaign with a message asking for a US phone number. Put the question in the main reveal DM. The optional opening button, follow prompt and tracked reveal links work as usual.
2. As an owner or admin, go to **Settings → Phone capture and webhooks**. Expand the campaign, enable capture, select English or Spanish, and optionally customize both confirmations and re-asks. Blank messages use the displayed defaults. Save, then activate the campaign.
3. Capture starts after the reveal succeeds and replaces sequence enrollment and delayed follow-up. Only an inbound reply advances capture. In the campaign editor, optionally set **Link to send after phone captured** to an HTTP or HTTPS URL. The link button follows the confirmation within the same 24-hour window. The capture language selects the English or Spanish message, with defaults for blank text. Clear the URL to disable it. For Facebook Messenger, enable capture on the Page and send the opening question manually from OpenReply. Every manual Page reply can start capture for a contact who has yet to provide a number.
4. The first invalid reply gets one gentle re-ask. A second invalid reply ends that attempt. A valid US number is saved in E.164 format. The parser excludes 555 exchanges and non-US numbers. A confirmation is attempted once and the account hands that person off to a human. The worker skips subsequent automated DMs for that contact. Automated replies require a user interaction less than 24 hours old. A stale valid reply can be recorded silently. No broadcasts are scheduled.
5. Open **Contacts** to search captured leads or download the filtered CSV. The list and export are scoped to your workspace. Usernames, keywords and source media are included when available. Treat the export as personal data. Spreadsheet formula prefixes, including the plus sign on phone numbers, are escaped with a leading apostrophe.

### EasyPanel deployment

No new OpenReply environment variables are required. Check that the web and worker services use the same `DATABASE_URL`, `REDIS_URL` and existing `ENCRYPTION_KEY` (32 bytes encoded as 64 hex characters). Keep the key stable. Confirm that the Meta app subscribes to incoming messages for the connected accounts.

1. Build the new images with the updated lockfile and generated Prisma client. In the **web** container with the new migration files, run `npx prisma migrate deploy`.
2. Redeploy **web and worker**. Migration `20261215000000_phone_capture` adds capture settings and lead records and changes the default for new automations. Existing activation states are preserved.
3. Configure optional public HTTPS endpoints under **Settings → Phone capture and webhooks**. Supply a shared secret when setting or changing a URL. Secrets are encrypted with the existing key and never returned to the form. Leave the masked field empty to keep the secret. Clearing the URL removes that webhook. A campaign override replaces both account values.

### Verify deliveries in n8n

The webhook includes the captured campaign’s `afterCaptureLinkUrl` (null when unset) and `afterCaptureLinkSent` (true on successful send, false if skipped or failed, null if delivery remained unknown after a worker interruption). The worker checks for new captures every ten seconds. BullMQ retries unsuccessful POSTs up to five total attempts with exponential backoff starting at 30 seconds. Redirects and private destinations are blocked. Return a 2xx response on success. Deduplicate by the JSON contact `id` before triggering downstream actions.

Use a POST Webhook node with **Raw Body** enabled and binary property `data`. In a self-hosted n8n Code node running once for all items, allow the built-in `crypto` module and provide the shared secret securely as `OPENREPLY_WEBHOOK_SECRET` in the n8n environment. The Code node must have access to that variable. Verify before processing or acknowledging the request. Use the original bytes, including any whitespace.

```js
const crypto = require('crypto');
const raw = await this.helpers.getBinaryDataBuffer(0, 'data');
const headers = $input.first().json.headers;
const signature = headers['x-openreply-signature'] || '';
const timestamp = Number(headers['x-openreply-timestamp']);
const secret = $env.OPENREPLY_WEBHOOK_SECRET;
if (!secret || !Number.isSafeInteger(timestamp) ||
    Math.abs(Date.now() / 1000 - timestamp) > 300 ||
    !/^sha256=[a-f0-9]{64}$/.test(signature)) {
  throw new Error('Invalid webhook headers');
}
const expected = crypto.createHmac('sha256', secret).update(raw).digest();
if (!crypto.timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'))) {
  throw new Error('Invalid webhook signature');
}
return [{ json: JSON.parse(raw.toString('utf8')) }];
```

The timestamp is Unix time in seconds. Only the body is signed, so the timestamp check alone cannot prevent replay. Keep the contact ID deduplication step.
