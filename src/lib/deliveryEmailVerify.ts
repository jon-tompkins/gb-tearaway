import { createHmac, timingSafeEqual } from "node:crypto";
import { sendEmail } from "./email";
import { loadPayload, savePayload } from "./persist";

/**
 * Delivery-address verification. A kid's `deliveryEmail` is the ACTIVE,
 * verified address the cron mails. A new address that isn't the account email
 * waits in `pendingDeliveryEmail` until someone clicks the signed link we send
 * to it (and then presses the confirm button: GET never confirms, so mail
 * scanners following links can't verify on their own).
 */

export interface DeliveryEmailTokenPayload {
  /** Store key, `user:<email>`. */
  u: string;
  /** Kid id. */
  k: string;
  /** The address being confirmed (normalized). */
  e: string;
  /** Expiry, unix milliseconds. */
  exp: number;
}

export const DELIVERY_VERIFY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DELIVERY_VERIFY_THROTTLE_MS = 10 * 60 * 1000;

const SITE = process.env.EMAIL_SITE_URL || "https://www.backofthebox.xyz";

export function normalizeEmail(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}

/** Account email from a store key; null for the demo (or any non-user key). */
export function accountEmailFromKey(userKey: string): string | null {
  return userKey.startsWith("user:") ? normalizeEmail(userKey.slice("user:".length)) || null : null;
}

export type DeliveryEmailDecision =
  /** Remove deliveryEmail (and any pending address). */
  | { kind: "clear" }
  /** Set deliveryEmail directly, clear any pending address. */
  | { kind: "apply"; email: string }
  /**
   * Leave the active address as `active` (undefined = none) and park `email`
   * as pending until it is confirmed.
   */
  | { kind: "pending"; email: string; active: string | undefined };

/**
 * Pure decision for a requested deliveryEmail write.
 * - empty → clear
 * - demo (no account email) → apply as-is (legacy behavior)
 * - account email or the kid's current active address → apply
 * - anything else → pending; a new kid gets the account email meanwhile
 */
export function decideDeliveryEmail(input: {
  requested: unknown;
  accountEmail: string | null;
  currentEmail?: string;
  isNew: boolean;
}): DeliveryEmailDecision {
  const email = normalizeEmail(input.requested);
  if (!email) return { kind: "clear" };
  const account = normalizeEmail(input.accountEmail);
  if (!account) return { kind: "apply", email };
  if (email === account) return { kind: "apply", email };
  if (!input.isNew && email === normalizeEmail(input.currentEmail)) return { kind: "apply", email };
  const active = input.isNew ? account : input.currentEmail || undefined;
  return { kind: "pending", email, active };
}

function secret(env: Record<string, string | undefined> = process.env): string | null {
  const s = env.AUTH_SECRET?.trim();
  return s ? s : null;
}

export function signDeliveryEmailToken(payload: DeliveryEmailTokenPayload, key: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function mintDeliveryEmailToken(
  fields: { u: string; k: string; e: string },
  key: string,
  nowMs: number,
): string {
  return signDeliveryEmailToken({ ...fields, exp: nowMs + DELIVERY_VERIFY_TTL_MS }, key);
}

/** Payload, or null when the signature, shape, or expiry fails. */
export function verifyDeliveryEmailToken(
  token: string,
  key: string,
  nowMs: number,
): DeliveryEmailTokenPayload | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = createHmac("sha256", key).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let p: DeliveryEmailTokenPayload;
  try {
    p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as DeliveryEmailTokenPayload;
  } catch {
    return null;
  }
  if (!p || typeof p !== "object") return null;
  if (typeof p.u !== "string" || !p.u || typeof p.k !== "string" || !p.k) return null;
  if (typeof p.e !== "string" || !p.e || typeof p.exp !== "number") return null;
  if (p.exp <= nowMs) return null;
  return p;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function deliveryEmailVerifyHtml(opts: { kidName: string; confirmUrl: string }): string {
  const kidName = escapeHtml(opts.kidName);
  const url = escapeHtml(opts.confirmUrl);
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4eee3;font-family:Georgia,'Times New Roman',serif;color:#1c1915">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4eee3;padding:28px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#faf6ec;border:1px solid #e3d9c4;border-radius:14px;padding:32px">
        <tr><td align="center" style="padding-bottom:8px">
          <img src="https://www.backofthebox.xyz/logo-mark.png" width="44" height="44" alt="" style="display:block;margin:0 auto 10px;border-radius:10px">
          <div style="font-size:26px;font-weight:700;letter-spacing:-.01em">Back of the Box</div>
        </td></tr>
        <tr><td align="center" style="padding:18px 0 6px;font-size:16px;line-height:1.5">
          Confirm you want <strong>${kidName}&rsquo;s</strong> daily Back of the Box page sent here.
        </td></tr>
        <tr><td align="center" style="padding:22px 0 8px">
          <a href="${url}" style="display:inline-block;background:#1c1915;color:#faf6ec;text-decoration:none;font-family:ui-monospace,Menlo,monospace;font-size:14px;font-weight:700;letter-spacing:.02em;padding:14px 26px;border-radius:999px">
            Confirm this address &rarr;
          </a>
        </td></tr>
        <tr><td align="center" style="padding-top:10px;font-size:12px;color:#8a7d63;line-height:1.5">
          If you didn&rsquo;t expect this, ignore it &mdash; nothing will be sent.
        </td></tr>
      </table>
      <div style="max-width:520px;margin-top:14px;font-size:11px;color:#a99e86;text-align:center">Made for the fridge, not the feed.</div>
    </td></tr>
  </table>
</body></html>`;
}

const throttleKey = (userKey: string, kidId: string) => `delivery-email-verify:${userKey}:${kidId}`;

/**
 * Mail the confirm link to a pending address. Best-effort: never throws.
 * Skips when the same address got a link for this kid in the last 10 minutes.
 * Returns true only when a message was handed to the mail provider.
 */
export async function sendDeliveryEmailVerification(opts: {
  userKey: string;
  kidId: string;
  kidName: string;
  email: string;
  nowMs?: number;
}): Promise<boolean> {
  try {
    const now = opts.nowMs ?? Date.now();
    const email = normalizeEmail(opts.email);
    if (!email || !accountEmailFromKey(opts.userKey)) return false;
    const key = secret();
    if (!key) {
      console.error("[delivery-email] AUTH_SECRET missing; verification email not sent");
      return false;
    }
    const tk = throttleKey(opts.userKey, opts.kidId);
    const last = await loadPayload<{ email?: string; at?: number }>(tk).catch(() => null);
    if (last && last.email === email && typeof last.at === "number" && now - last.at < DELIVERY_VERIFY_THROTTLE_MS) {
      return false;
    }
    const token = mintDeliveryEmailToken({ u: opts.userKey, k: opts.kidId, e: email }, key, now);
    const confirmUrl = `${SITE}/confirm-email?token=${encodeURIComponent(token)}`;
    const ok = await sendEmail({
      to: email,
      subject: `Confirm ${opts.kidName}'s Back of the Box email`,
      html: deliveryEmailVerifyHtml({ kidName: opts.kidName, confirmUrl }),
    });
    if (!ok) {
      console.error("[delivery-email] verification email failed to send");
      return false;
    }
    await savePayload(tk, { email, at: now });
    return true;
  } catch (e) {
    console.error("[delivery-email] verification failed", e instanceof Error ? e.message : e);
    return false;
  }
}

export type ConfirmDeliveryEmailResult = "ok" | "invalid" | "stale";

/**
 * Promote a pending address to the active deliveryEmail. Writes via
 * readStore/writeStore directly (not patchStore) so it never re-triggers
 * verification.
 */
export async function confirmDeliveryEmail(token: string, nowMs: number = Date.now()): Promise<ConfirmDeliveryEmailResult> {
  const key = secret();
  if (!key) return "invalid";
  const p = verifyDeliveryEmailToken(token, key, nowMs);
  if (!p || !accountEmailFromKey(p.u)) return "invalid";
  // Dynamic import: store.ts imports this module.
  const { readStore, writeStore } = await import("./store");
  const store = await readStore(p.u);
  const kid = store.kids.find((k) => k.id === p.k);
  if (!kid) return "stale";
  if (normalizeEmail(kid.pendingDeliveryEmail) === p.e) {
    kid.deliveryEmail = p.e;
    delete kid.pendingDeliveryEmail;
    await writeStore(p.u, store);
    return "ok";
  }
  // Already promoted (double submit): still a success.
  if (!kid.pendingDeliveryEmail && normalizeEmail(kid.deliveryEmail) === p.e) return "ok";
  return "stale";
}
