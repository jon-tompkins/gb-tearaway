import { NextResponse } from "next/server";
import { listUserStates } from "@/lib/persist";
import { cronAuthorized } from "@/lib/cronAuth";
import { accessFor } from "@/lib/billing";
import { dueInfo, sendOneDispatch, type SendJob, type SendResult } from "@/lib/sendDispatch";
import { alertFreeFailure } from "@/lib/free/alert";
import { dispatchFreeEditions, sendOneFreeSubscriber, type FreeDispatchReport, type FreeOneResult } from "@/lib/free/dispatch";
import { freeEditionsEnabled } from "@/lib/free/flag";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SITE = process.env.EMAIL_SITE_URL || "https://www.backofthebox.xyz";
/** Emails rendering at once (each in its own /api/cron/send-one invocation). */
const CONCURRENCY = 20;
/** Stop starting new sends after this; anything left goes out on the next run. */
const LAUNCH_BUDGET_MS = 200_000;

/**
 * Delivery dispatcher — runs every 5 minutes. Finds every dispatch (email or
 * in-app) whose
 * local delivery hour has passed and that hasn't been sent today, and hands
 * each one to its own /api/cron/send-one invocation (PDF render + send), up to
 * CONCURRENCY at a time. One run used to send them all in a row inside a 60s
 * budget, which capped a delivery hour at a handful of emails.
 *
 * `?force=1` (with the secret) re-sends every email dispatch now — test sends.
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const force = q.get("force") === "1";
  // Targeted resend: ?force=1&name=max (case-insensitive kid name); add &dry=1 to just list matches.
  const onlyName = q.get("name")?.trim().toLowerCase() || null;
  const dry = q.get("dry") === "1";
  const matches: { userKey: string; kidId: string; name: string; to: string | null }[] = [];
  const started = Date.now();

  const jobs: SendJob[] = [];
  let skipped = 0;
  let unpaid = 0;
  for (const { userKey, state } of await listUserStates()) {
    // Trial over and no subscription/code → no more deliveries.
    let active = false;
    try {
      active = (await accessFor(userKey)).active;
    } catch (e) {
      // Billing store unreadable for this user: skip this run, retry in 5 min.
      console.error("[cron/send] accessFor failed", userKey, e instanceof Error ? e.message : e);
      skipped += state.kids.length;
      continue;
    }
    if (!active) {
      unpaid += state.kids.length;
      continue;
    }
    for (const kid of state.kids) {
      if (onlyName && kid.name.trim().toLowerCase() !== onlyName) continue;
      let info: ReturnType<typeof dueInfo>;
      try {
        info = dueInfo(kid, state);
      } catch (e) {
        // One bad kid record must never stop everyone else's send.
        console.error("[cron/send] dueInfo failed", userKey, kid.id, e instanceof Error ? e.message : e);
        skipped++;
        continue;
      }
      const { delivery, due } = info;
      if (onlyName) matches.push({ userKey, kidId: kid.id, name: kid.name, to: kid.deliveryEmail ? kid.deliveryEmail.replace(/^(.).*(@.*)$/, "$1***$2") : null });
      if (delivery && (due || force)) jobs.push({ userKey, kidId: kid.id });
      else skipped++;
    }
  }

  if (dry) return NextResponse.json({ dry: true, matches });
  const secret = process.env.CRON_SECRET;
  async function sendViaWorker(job: SendJob): Promise<SendResult> {
    try {
      const res = await fetch(`${SITE}/api/cron/send-one`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        },
        body: JSON.stringify({ ...job, force }),
      });
      if (res.ok) return (await res.json()) as SendResult;
      // Worker unreachable (e.g. local dev without SITE) → send in-process.
      if (res.status === 404) return sendOneDispatch(job, { force });
      return { status: "failed", reason: `worker HTTP ${res.status}` };
    } catch (e) {
      return { status: "failed", reason: e instanceof Error ? e.message : "worker error" };
    }
  }

  const results: { job: SendJob; result: SendResult }[] = [];
  let next = 0;
  let deferred = 0;
  async function lane() {
    while (next < jobs.length) {
      if (Date.now() - started > LAUNCH_BUDGET_MS) {
        deferred = jobs.length - next;
        next = jobs.length;
        return;
      }
      const job = jobs[next++];
      results.push({ job, result: await sendViaWorker(job) });
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, lane));

  const sent = results.filter((r) => r.result.status === "sent");

  // Free editions run after paid delivery. A failure here must not change who
  // already got a paid page, and `?force=1` does not resend free mail.
  let free: FreeDispatchReport;
  try {
    free = await dispatchFreeEditions({
      deadlineMs: started + 280_000,
      sendOne: (subscriberId) => sendFreeViaWorker(subscriberId),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "free edition dispatch failed";
    console.error("[free-editions] dispatch crashed", e);
    await alertFreeFailure("dispatch", message);
    free = { enabled: freeEditionsEnabled(), outcome: "error", sent: 0, failed: 0, skipped: 0, deferred: 0, errors: [message] };
  }

  return NextResponse.json({
    due: jobs.length,
    sent: sent.length,
    savedInApp: results.filter((r) => r.result.status === "saved").length,
    withPdf: sent.filter((r) => r.result.status === "sent" && r.result.withPdf).length,
    skipped: skipped + results.filter((r) => r.result.status === "skipped").length,
    deferred,
    unpaid,
    errors: results
      .filter((r) => r.result.status === "failed")
      .map((r) => `${r.job.userKey}/${r.job.kidId}: ${r.result.status === "failed" ? r.result.reason : ""}`),
    ms: Date.now() - started,
    free,
  });
}

async function sendFreeViaWorker(subscriberId: string): Promise<FreeOneResult> {
  const secret = process.env.CRON_SECRET;
  try {
    const res = await fetch(`${SITE}/api/cron/send-one`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify({ kind: "free", subscriberId }),
    });
    if (res.ok) return (await res.json()) as FreeOneResult;
    if (res.status === 404) return sendOneFreeSubscriber(subscriberId);
    return { status: "failed", reason: `worker HTTP ${res.status}` };
  } catch (e) {
    return { status: "failed", reason: e instanceof Error ? e.message : "worker error" };
  }
}
