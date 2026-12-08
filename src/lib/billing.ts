import { randomInt } from "node:crypto";
import { isAdminEmail } from "./admin";
import { claimPayload, listPayloadFields, loadPayload, loadPayloadStrict, savePayload } from "./persist";
import type { PlanInterval } from "./plans";
import { isStripeConfigured, paymentMethodId, periodEnd, type StripeSubscription } from "./stripe";
export { showMissingCardBanner, TRIAL_ENDING_BANNER_DAYS } from "./billingView";

/**
 * Plans: every account gets a free first month, then one plan ($5/month or $39/year, up to 5 kids) through Stripe (see plans.ts).
 * Access codes grant free time (N months, or forever) on top of that.
 *
 * Billing lives beside each user's state in botb_state under `billing:<email>`;
 * codes under `code:<CODE>`. Neither matches `user:*`, so the delivery cron's
 * user scan never sees them.
 *
 * Nothing is enforced until STRIPE_SECRET_KEY is set — before then there's no
 * way to pay, so expired trials keep working (the clock still runs).
 *
 * BILLING_GRACE_UNTIL (ISO date, e.g. 2026-12-01) softens the switch-on: until
 * then, expired trials keep working even with Stripe live, so existing families
 * get time to subscribe instead of being cut off the day the key goes in.
 *
 * Choosing a plan during free time does not collect a card. Checkout uses
 * payment_method_collection=if_required and, if the trial ends with no card,
 * Stripe pauses the subscription without invoicing. Delivery continues for
 * PAYMENT_GRACE_DAYS after that, then stops until the parent adds a card and
 * resumes. Parents whose free time is already over still check out with a card
 * collected immediately.
 */
export const TRIAL_DAYS = 30;
/** Pages keep arriving this long after a no-card trial ends. Stripe has already paused the subscription. */
export const PAYMENT_GRACE_DAYS = 3;

const DAY = 86_400_000;
/** These Stripe statuses keep paid access. `paused` is handled separately, for PAYMENT_GRACE_DAYS only. */
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);

export type CardAction = "none" | "add" | "resume";

function graceActive(now: number, override?: string | null): boolean {
  const until = Date.parse((override === undefined ? process.env.BILLING_GRACE_UNTIL : override) ?? "");
  return Number.isFinite(until) && until > now;
}

export interface Billing {
  trialStartedAt: string;
  trialEndsAt: string;
  customerId?: string;
  subscriptionId?: string;
  subStatus?: string;
  paidUntil?: string | null;
  cancelAtPeriodEnd?: boolean;
  /** Kid cap from the yearly plan they bought (undefined = no cap, e.g. monthly). */
  maxKids?: number;
  /** Free time from access codes. */
  compUntil?: string | null;
  compForever?: boolean;
  codes?: string[];
  /**
   * False when Stripe has no card. Missing means unknown — legacy rows that
   * checked out while Checkout always collected a card.
   */
  hasPaymentMethod?: boolean;
  /** ISO timestamp of the trial end we already emailed a card reminder for. */
  trialReminderFor?: string;
  /** Billing interval from the Stripe subscription they picked. */
  planInterval?: PlanInterval;
}

export interface Access {
  active: boolean;
  enforced: boolean;
  reason: "demo" | "admin" | "paid" | "code" | "trial" | "grace" | "expired";
  /** When the current free/paid access runs out (null = no end). */
  until: string | null;
  trialEndsAt: string | null;
  subscribed: boolean;
  cancelAtPeriodEnd: boolean;
  codes: string[];
  /** Most kids this account may have (null = no cap). */
  maxKids: number | null;
  /** Expired, but still active because BILLING_GRACE_UNTIL hasn't passed. */
  inGrace?: boolean;
  /** What the plan page should offer when a card is missing or a paused plan can resume. */
  cardAction: CardAction;
  /** Stripe subscription status, when we have one. */
  subStatus: string | null;
  /** End of the post-trial no-card delivery window, when that window is still open. */
  paymentGraceUntil: string | null;
}

export interface AccessCode {
  code: string;
  /** Months of free access per redemption; 0 = free forever. */
  months: number;
  /** Total redemptions allowed; 0 = unlimited. */
  maxUses: number;
  uses: number;
  note?: string;
  disabled?: boolean;
  createdAt: string;
  redeemedBy?: string[];
}

const emailOf = (userKey: string) => (userKey.startsWith("user:") ? userKey.slice(5) : null);
const billingKey = (email: string) => `billing:${email}`;
const codeKey = (code: string) => `code:${code}`;

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

/**
 * The user's billing record; the first read starts their free month.
 * A failed read THROWS (StoreUnavailableError) rather than looking like a new
 * user — that used to overwrite a paying customer with a fresh trial. The
 * trial row is created insert-if-absent so a racing writer can't be clobbered.
 */
export async function getBilling(email: string): Promise<Billing> {
  const existing = await loadPayloadStrict<Billing>(billingKey(email));
  if (existing) return existing;
  const now = Date.now();
  const fresh: Billing = {
    trialStartedAt: new Date(now).toISOString(),
    trialEndsAt: new Date(now + TRIAL_DAYS * DAY).toISOString(),
  };
  if (!(await claimPayload(billingKey(email), fresh))) {
    const raced = await loadPayloadStrict<Billing>(billingKey(email));
    if (raced) return raced;
    throw new Error("billing: could not create trial record");
  }
  try {
    const { pauseFreeForUpgrade } = await import("./free/upgrade");
    await pauseFreeForUpgrade(email, "trial");
  } catch (e) {
    console.error("[free-editions] pause on trial failed", e instanceof Error ? e.message : e);
  }
  return fresh;
}

export async function saveBilling(email: string, b: Billing): Promise<void> {
  await savePayload(billingKey(email), b);
}

/** Add a card, resume a paused plan, or neither. Unknown legacy rows are treated as having a card. */
export function cardActionFor(b: Billing): CardAction {
  if (b.subStatus === "paused") return b.hasPaymentMethod === true ? "resume" : "add";
  if (b.hasPaymentMethod === false && (b.subStatus === "trialing" || b.subStatus === "past_due" || b.subStatus === "incomplete")) {
    return "add";
  }
  return "none";
}

/** When a paused no-card subscription stops granting access. Null unless status is paused. */
export function paymentGraceUntil(b: Billing): string | null {
  if (b.subStatus !== "paused") return null;
  const anchor = Date.parse(b.paidUntil ?? "") || Date.parse(b.trialEndsAt) || NaN;
  if (!Number.isFinite(anchor)) return null;
  return new Date(anchor + PAYMENT_GRACE_DAYS * DAY).toISOString();
}

export function accessFrom(b: Billing, opts: { admin?: boolean; now?: number; enforced?: boolean; billingGraceUntil?: string | null } = {}): Access {
  const now = opts.now ?? Date.now();
  const enforced = opts.enforced ?? isStripeConfigured();
  const subscribed = !!b.subStatus && PAID_STATUSES.has(b.subStatus);
  const graceUntil = paymentGraceUntil(b);
  const inPaymentGrace = !!graceUntil && Date.parse(graceUntil) > now;
  const holdsPlan = subscribed || b.subStatus === "paused";
  const base = {
    enforced,
    trialEndsAt: b.trialEndsAt,
    subscribed,
    cancelAtPeriodEnd: !!b.cancelAtPeriodEnd,
    codes: b.codes ?? [],
    maxKids: holdsPlan && b.maxKids ? b.maxKids : null,
    cardAction: cardActionFor(b),
    subStatus: b.subStatus ?? null,
    paymentGraceUntil: inPaymentGrace ? graceUntil : null,
  };
  const later = (iso?: string | null) => !!iso && Date.parse(iso) > now;
  let reason: Access["reason"] = "expired";
  let until: string | null = null;
  if (opts.admin) reason = "admin";
  else if (subscribed) [reason, until] = ["paid", b.paidUntil ?? null];
  else if (b.compForever) reason = "code";
  else if (later(b.compUntil)) [reason, until] = ["code", b.compUntil!];
  else if (later(b.trialEndsAt)) [reason, until] = ["trial", b.trialEndsAt];
  else if (inPaymentGrace && graceUntil) [reason, until] = ["grace", graceUntil];
  const inGrace = reason === "expired" && enforced && graceActive(now, opts.billingGraceUntil);
  const active = reason !== "expired" || !enforced || inGrace;
  return { ...base, active, reason, until, ...(inGrace ? { inGrace } : {}) };
}

/** Access for a storage key (`user:<email>`, or the shared demo). */
export async function accessFor(userKey: string): Promise<Access> {
  const email = emailOf(userKey);
  if (!email) {
    return {
      active: true, enforced: isStripeConfigured(), reason: "demo", until: null, trialEndsAt: null,
      subscribed: false, cancelAtPeriodEnd: false, codes: [], maxKids: null,
      cardAction: "none", subStatus: null, paymentGraceUntil: null,
    };
  }
  return accessFrom(await getBilling(email), { admin: isAdminEmail(email) });
}

/**
 * Mirror a Stripe subscription onto the user's billing record.
 * Pass `hasPaymentMethod` only when it is known. Omit it to leave a legacy value alone
 * (a failed customer lookup must not flip a paying parent to "no card").
 */
export async function applySubscription(
  email: string,
  sub: StripeSubscription,
  extra?: { hasPaymentMethod?: boolean },
): Promise<void> {
  const b = await getBilling(email);
  const end = periodEnd(sub);
  const customerId = typeof sub.customer === "string" ? sub.customer : b.customerId;
  const planInterval = subscriptionPlanInterval(sub);
  await saveBilling(email, {
    ...b,
    customerId,
    subscriptionId: sub.id,
    subStatus: sub.status,
    paidUntil: end ? new Date(end * 1000).toISOString() : null,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    maxKids: Number(sub.metadata?.maxKids) > 0 ? Number(sub.metadata?.maxKids) : undefined,
    ...(planInterval ? { planInterval } : {}),
    ...(extra?.hasPaymentMethod === undefined ? {} : { hasPaymentMethod: extra.hasPaymentMethod }),
  });
}

/** month or year from subscription metadata, or from the price when metadata is absent. */
export function subscriptionPlanInterval(sub: StripeSubscription): PlanInterval | undefined {
  const raw =
    sub.metadata?.interval ??
    sub.items?.data?.[0]?.price?.recurring?.interval ??
    sub.items?.data?.[0]?.plan?.interval ??
    sub.plan?.interval;
  return raw === "month" || raw === "year" ? raw : undefined;
}

/** True when the subscription payload itself carries a card. Does not call Stripe. */
export function subscriptionRecordHasCard(sub: StripeSubscription): boolean {
  return !!(paymentMethodId(sub.default_payment_method) || paymentMethodId(sub.default_source));
}

// ---- Access codes ----

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

export function generateCode(): string {
  const part = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `BOX-${part()}-${part()}`;
}

export async function getCode(code: string): Promise<AccessCode | null> {
  return loadPayload<AccessCode>(codeKey(normalizeCode(code)));
}

export async function createCode(input: { code?: string; months: number; maxUses: number; note?: string }): Promise<AccessCode> {
  const code = normalizeCode(input.code || "") || generateCode();
  if (code.length < 4) throw new Error("Code must be at least 4 letters or numbers.");
  if (await getCode(code)) throw new Error(`${code} already exists.`);
  const c: AccessCode = {
    code,
    months: Math.max(0, Math.floor(input.months)),
    maxUses: Math.max(0, Math.floor(input.maxUses)),
    uses: 0,
    note: input.note?.trim() || undefined,
    createdAt: new Date().toISOString(),
    redeemedBy: [],
  };
  await savePayload(codeKey(code), c);
  return c;
}

export async function setCodeDisabled(code: string, disabled: boolean): Promise<AccessCode | null> {
  const c = await getCode(code);
  if (!c) return null;
  const next = { ...c, disabled };
  await savePayload(codeKey(c.code), next);
  return next;
}

export async function listCodes(): Promise<AccessCode[]> {
  const rows = await listPayloadFields("code:", ["code", "months", "maxUses", "uses", "note", "disabled", "createdAt"], 500);
  return rows
    .map((r) => ({
      code: r.code ?? r.key.slice(5),
      months: Number(r.months ?? 0),
      maxUses: Number(r.maxUses ?? 0),
      uses: Number(r.uses ?? 0),
      note: r.note ?? undefined,
      disabled: r.disabled === "true",
      createdAt: r.createdAt ?? "",
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Redeem a code for a signed-in user: stacks months onto any free time they already have. */
export async function redeemCode(email: string, raw: string): Promise<{ ok: true; access: Access } | { ok: false; error: string }> {
  const c = await getCode(raw);
  if (!c || c.disabled) return { ok: false, error: "That code isn't valid." };
  const b = await getBilling(email);
  if (b.codes?.includes(c.code)) return { ok: false, error: "You've already used this code." };
  if (c.maxUses > 0 && c.uses >= c.maxUses) return { ok: false, error: "That code has been used up." };

  const now = Date.now();
  const next: Billing = { ...b, codes: [...(b.codes ?? []), c.code] };
  if (c.months === 0) next.compForever = true;
  else {
    // Code time starts after whatever free time is left (trial or earlier codes).
    const start = Math.max(now, Date.parse(b.compUntil ?? "") || 0, Date.parse(b.trialEndsAt) || 0);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + c.months);
    next.compUntil = end.toISOString();
  }
  await saveBilling(email, next);
  await savePayload(codeKey(c.code), { ...c, uses: c.uses + 1, redeemedBy: [...(c.redeemedBy ?? []), email] });
  return { ok: true, access: accessFrom(next, { admin: isAdminEmail(email) }) };
}
