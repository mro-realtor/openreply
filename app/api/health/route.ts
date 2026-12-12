import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { getDMQueue, getRedisConnection } from "@/lib/queue/client";
import { getWorkerHealth } from "@/lib/ops/worker-health";

export const runtime = "nodejs";
// Health must reflect live state (worker heartbeat, queue depth), never a
// cached response, or it reports stale worker start times.
export const dynamic = "force-dynamic";

async function checkDatabase() {
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

async function checkRedis() {
  return (await getRedisConnection().ping()) === "PONG";
}

async function checkQueue() {
  await getDMQueue().getJobCounts("waiting", "active", "delayed", "failed");
  return true;
}

async function checkWorker() {
  return (await getWorkerHealth()).healthy;
}

export async function GET() {
  const checks = await Promise.allSettled([
    checkDatabase(),
    checkRedis(),
    checkQueue(),
    checkWorker(),
  ]);
  const healthy = checks.every((check) => check.status === "fulfilled" && check.value);

  return NextResponse.json(
    { status: healthy ? "ok" : "degraded" },
    { status: healthy ? 200 : 503 }
  );
}
