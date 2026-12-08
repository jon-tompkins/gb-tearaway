import { loadPayload, savePayload } from "../persist";
import { freeTokenSecret, hashRateId } from "./tokens";

/**
 * Same shape as the support form limiter: a short in-memory window plus a
 * daily counter in botb_state. Signup is the only public write.
 *
 * Bucket ids are salted hashes (see hashRateId), so the raw email and IP are
 * never written to botb_state.
 */
const mem = new Map<string, { n: number; reset: number }>();

/** Counts one hit; at the limit it refuses without counting further. */
function bump(id: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (mem.size > 5000) for (const [k, v] of mem) if (v.reset < now) mem.delete(k);
  const cur = mem.get(id);
  if (!cur || cur.reset < now) {
    mem.set(id, { n: 1, reset: now + windowMs });
    return true;
  }
  if (cur.n >= limit) return false;
  cur.n++;
  return true;
}

/** Daily counter key for a hashed bucket id. Exported for tests. */
export function freeRateKey(kind: "e" | "ip", rawId: string, date: string, secret: string): string {
  return `freerl:${date}:${kind}:${hashRateId(rawId, secret)}`;
}

async function bumpDaily(key: string, limit: number): Promise<boolean> {
  try {
    const cur = (await loadPayload<{ n: number }>(key))?.n ?? 0;
    if (cur >= limit) return false;
    await savePayload(key, { n: cur + 1 });
    return true;
  } catch {
    return bump(`d:${key}`, limit, 86_400_000);
  }
}

/**
 * The IP bucket is checked first so a blocked IP can't burn a victim's
 * email quota. Each check short-circuits, so a refused request stops counting.
 */
export async function allowFreeSignup(ids: { email: string; ip: string }): Promise<boolean> {
  // No secret means signup refuses later anyway; still never store raw ids.
  const secret = freeTokenSecret() ?? "no-secret";
  const date = new Date().toISOString().slice(0, 10);
  const ipKey = freeRateKey("ip", ids.ip, date, secret);
  const emailKey = freeRateKey("e", ids.email, date, secret);
  if (!bump(`m:${ipKey}`, 8, 60_000)) return false;
  if (!bump(`m:${emailKey}`, 5, 60_000)) return false;
  if (!(await bumpDaily(ipKey, 30))) return false;
  return bumpDaily(emailKey, 8);
}
