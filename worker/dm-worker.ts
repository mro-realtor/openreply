import { queueCaptures } from "@/lib/capture";
import { createDMWorker } from "@/lib/queue/dm-worker";
import { recordWorkerHeartbeat } from "@/lib/ops/worker-health";
import { reconcileComments } from "@/lib/polling/comment-reconciler";
import { attachPendingNextMediaCampaigns } from "@/lib/queue/next-media-trigger";
import { deliverDueSequenceSteps } from "@/lib/sequences/delivery";
import { refreshExpiringInstagramTokens } from "@/lib/meta/token-maintenance";
import os from "node:os";

const worker = createDMWorker();
const startedAt = new Date().toISOString();
const HEARTBEAT_INTERVAL_MS = 30_000;
// Polling safety net for comments that webhooks miss. Runs in the worker because
// it must fire every few minutes and Vercel's free crons only run once a day.
const POLL_INTERVAL_MS = Number(
  process.env.COMMENT_POLL_INTERVAL_MS ?? 5 * 60_000
);
const TOKEN_REFRESH_INTERVAL_MS = 24 * 60 * 60_000;

console.log("[DM Worker] Started");

async function heartbeat() {
  try {
    await recordWorkerHeartbeat({
      pid: process.pid,
      hostname: os.hostname(),
      startedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Heartbeat failed:", message);
  }
}

void heartbeat();
const heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_INTERVAL_MS);

async function poll() {
  try {
    await reconcileComments();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Comment reconciliation failed:", message);
  }
  try {
    await attachPendingNextMediaCampaigns();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("[DM Worker] Next post/reel binding failed:", message);
  }
}

// Kick off one sweep shortly after boot, then on a fixed interval.
setTimeout(() => void poll(), 10_000);
const pollTimer = setInterval(() => void poll(), POLL_INTERVAL_MS);

let sequenceSweep: Promise<void> | undefined;
let captureSweep: Promise<void> | undefined;
const sequenceTimer = setInterval(() => {
  captureSweep ??= queueCaptures()
    .catch(() => console.error("[DM Worker] Contact webhook enqueue failed"))
    .finally(() => { captureSweep = undefined; });
  sequenceSweep ??= deliverDueSequenceSteps()
    .catch((error) => console.error("[DM Worker] Sequence sweep failed:", error.message))
    .finally(() => { sequenceSweep = undefined; });
}, 10_000);

let tokenRefreshSweep: Promise<void> | undefined;
async function refreshTokens() {
  tokenRefreshSweep ??= refreshExpiringInstagramTokens()
    .then(({ totalProcessed, results }) => {
      const refreshed = results.filter((result) => result.status === "refreshed").length;
      const failed = totalProcessed - refreshed;
      const webhookRepairsNeeded = results.filter(
        (result) => result.status === "refreshed" && result.webhookSubscribed === false
      ).length;
      console.log(
        `[DM Worker] Token refresh sweep: ${refreshed} refreshed, ${failed} failed, ${webhookRepairsNeeded} need webhook repair`
      );
    })
    .catch((error) => console.error("[DM Worker] Token refresh sweep failed:", error))
    .finally(() => { tokenRefreshSweep = undefined; });
  await tokenRefreshSweep;
}

// Easypanel does not run Vercel's vercel.json cron schedules. Refresh expiring
// Instagram credentials from the always-on worker as well.
setTimeout(() => void refreshTokens(), 20_000);
const tokenRefreshTimer = setInterval(() => void refreshTokens(), TOKEN_REFRESH_INTERVAL_MS);

async function shutdown(signal: string) {
  console.log(`[DM Worker] ${signal} received, closing worker`);
  clearInterval(heartbeatTimer);
  clearInterval(pollTimer);
  clearInterval(sequenceTimer);
  clearInterval(tokenRefreshTimer);
  await Promise.all([worker.close(), sequenceSweep, captureSweep, tokenRefreshSweep]);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
