import { timingSafeEqual } from "node:crypto";
import { logger } from "@emlynk/core";
import { createServiceClient } from "@emlynk/db/service";
import { runWorker } from "@emlynk/jobs/worker";
import { registry } from "@emlynk/registry";

export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.JOBS_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice("Bearer ".length));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The background worker. pg_cron calls this every minute (private.kick_worker
 * via pg_net); it drains queues until its time budget runs out.
 */
export async function POST(request: Request) {
  if (!authorized(request)) return new Response(null, { status: 401 });
  const report = await runWorker({ registry, db: createServiceClient(), budgetMs: 50_000 });
  if (report.failed || report.buried) logger.warn("worker run had failures", report);
  return Response.json(report);
}
