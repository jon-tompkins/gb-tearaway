import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIp } from "@/lib/free/flow";
import { normalizeEmail, validEmail } from "@/lib/free/subscriber";
import { claimPayload, loadPayload } from "@/lib/persist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Printed-books waitlist. One row per email: `waitlist:books:<sha256(email) first 24 hex>`. */
const PREFIX = "waitlist:books:";

// Simple per-IP cap: 10 tries a minute per server instance. The free-signup
// limiter's daily buckets are its own quota, so it isn't shared here.
const hits = new Map<string, { n: number; reset: number }>();
function allow(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const cur = hits.get(ip);
  if (!cur || cur.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return true;
  }
  if (cur.n >= 10) return false;
  cur.n++;
  return true;
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: unknown; list?: unknown; hp_field?: unknown };
  if (typeof body.hp_field === "string" && body.hp_field) return NextResponse.json({ ok: true });
  if (body.list !== undefined && body.list !== "books") {
    return NextResponse.json({ error: "Unknown list." }, { status: 400 });
  }
  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  if (!validEmail(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (!allow(clientIp(req))) {
    return NextResponse.json({ error: "Too many tries. Please wait and try again." }, { status: 429 });
  }
  const id = createHash("sha256").update(email).digest("hex").slice(0, 24);
  const key = `${PREFIX}${id}`;
  try {
    // claimPayload only writes when the key is new, so a repeat signup keeps the first createdAt.
    // A false return is either "already on the list" or a failed write; the load tells them apart.
    const created = await claimPayload(key, { email, createdAt: new Date().toISOString() });
    if (!created && !(await loadPayload(key))) throw new Error("waitlist write failed");
  } catch {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
