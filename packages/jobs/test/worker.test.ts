import { describe, expect, it } from "vitest";
import { createRegistry, defineModule, type DomainEvent } from "@emlynk/module-kit";
import type { Db } from "@emlynk/db";
import { backoffSeconds, runWorker } from "../src/worker";

/** An in-memory stand-in for the jobs.* RPCs, enough to drive the worker. */
function fakeQueues() {
  let nextId = 1;
  const queues = new Map<string, { msg_id: number; read_ct: number; message: unknown; hidden: boolean }[]>();
  const buried: { queue: string; error: string }[] = [];
  const q = (name: string) => queues.get(name) ?? queues.set(name, []).get(name)!;
  const db = {
    schema: () => ({
      rpc: async (fn: string, a: { p_queue: string; p_message: unknown; p_quantity: number; p_msg_id: number; p_error: string }) => {
        switch (fn) {
          case "enqueue":
            q(a.p_queue).push({ msg_id: nextId++, read_ct: 0, message: a.p_message, hidden: false });
            return { data: nextId, error: null };
          case "claim": {
            const visible = q(a.p_queue).filter((m) => !m.hidden).slice(0, a.p_quantity);
            for (const m of visible) {
              m.read_ct++;
              m.hidden = true;
            }
            return { data: visible.map(({ msg_id, read_ct, message }) => ({ msg_id, read_ct, message })), error: null };
          }
          case "complete":
            queues.set(a.p_queue, q(a.p_queue).filter((m) => m.msg_id !== a.p_msg_id));
            return { data: true, error: null };
          case "retry_later":
            // Make it visible again straight away so the test can see retries.
            for (const m of q(a.p_queue)) if (m.msg_id === a.p_msg_id) m.hidden = false;
            return { data: null, error: null };
          case "bury":
            buried.push({ queue: a.p_queue, error: a.p_error });
            queues.set(a.p_queue, q(a.p_queue).filter((m) => m.msg_id !== a.p_msg_id));
            return { data: null, error: null };
        }
        throw new Error(fn);
      },
    }),
  } as unknown as Db;
  return { db, q, buried, send: (queue: string, message: unknown) => q(queue).push({ msg_id: nextId++, read_ct: 0, message, hidden: false }) };
}

describe("worker", () => {
  it("fans an event out to each subscriber and runs them", async () => {
    const seen: string[] = [];
    const registry = createRegistry([
      defineModule({ key: "hiring", name: "", description: "", tier: "optional", dependsOn: [], permissions: [], emits: ["hiring.candidate_hired"] }),
      defineModule({
        key: "people",
        name: "",
        description: "",
        tier: "optional",
        dependsOn: [],
        permissions: [],
        subscribes: [{ event: "hiring.candidate_hired", handler: async () => ({ default: async (e: DomainEvent) => void seen.push(`people:${e.orgId}`) }) }],
      }),
      defineModule({
        key: "leave",
        name: "",
        description: "",
        tier: "optional",
        dependsOn: [],
        permissions: [],
        subscribes: [{ event: "hiring.candidate_hired", handler: async () => ({ default: async (e: DomainEvent) => void seen.push(`leave:${e.orgId}`) }) }],
      }),
    ]);
    const f = fakeQueues();
    f.send("platform_events", { type: "hiring.candidate_hired", orgId: "o1", payload: {}, occurredAt: "" });

    const report = await runWorker({ registry, db: f.db });
    expect(seen.sort()).toEqual(["leave:o1", "people:o1"]);
    expect(report.processed).toBe(3); // 1 event + 2 deliveries
    expect(f.q("platform_events")).toHaveLength(0);
    expect(f.q("platform_deliveries")).toHaveLength(0);
  });

  it("retries a failing job, then buries it after maxAttempts", async () => {
    let calls = 0;
    const registry = createRegistry([
      defineModule({
        key: "notify",
        name: "",
        description: "",
        tier: "kernel",
        dependsOn: [],
        permissions: [],
        jobs: [
          {
            queue: "notify_email",
            maxAttempts: 3,
            handler: async () => ({
              default: async () => {
                calls++;
                throw new Error("smtp down");
              },
            }),
          },
        ],
      }),
    ]);
    const f = fakeQueues();
    f.send("notify_email", { to: "x" });
    const report = await runWorker({ registry, db: f.db });
    expect(calls).toBe(3);
    expect(report).toMatchObject({ failed: 2, buried: 1, processed: 0 });
    expect(f.buried[0]).toMatchObject({ queue: "notify_email", error: "Error: smtp down" });
  });

  it("claims only jobs that can finish in the run, and tells each its deadline", async () => {
    const deadlines: number[] = [];
    const registry = createRegistry([
      defineModule({
        key: "assessments",
        name: "",
        description: "",
        tier: "optional",
        dependsOn: [],
        permissions: [],
        jobs: [{ queue: "assessments_score", timeoutMs: 40_000, batchSize: 3, handler: async () => ({ default: async (_p, job) => void deadlines.push(job.deadline) }) }],
      }),
    ]);
    const f = fakeQueues();
    for (let i = 0; i < 3; i++) f.send("assessments_score", { i });
    // 30 s is too little for one 40 s job: nothing is claimed.
    await runWorker({ registry, db: f.db, budgetMs: 30_000 });
    expect(deadlines).toHaveLength(0);
    expect(f.q("assessments_score").every((m) => m.read_ct === 0)).toBe(true);

    const start = Date.now();
    await runWorker({ registry, db: f.db, budgetMs: 50_000 });
    expect(deadlines).toHaveLength(3);
    for (const d of deadlines) expect(d - start).toBeLessThanOrEqual(40_000 + 1_000);
  });

  it("backs off exponentially, capped at an hour", () => {
    expect([1, 2, 3, 10, 20].map(backoffSeconds)).toEqual([30, 60, 120, 3600, 3600]);
  });
});
