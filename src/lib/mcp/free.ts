import { dateISOInZone } from "../dates";
import type { FreeEdition } from "../free/editions";

/**
 * Pure helpers for the MCP free tier: today's free edition for anyone signed in,
 * custom pages behind a plan. No storage or network here so tests can import it.
 */

type Env = Record<string, string | undefined>;

export const FREE_SIGNUP_URL = "https://www.backofthebox.xyz/free";
export const PLAN_SETUP_URL = "https://www.backofthebox.xyz/app/setup";
export const FREE_EMAIL_PITCH = `Get this emailed free every morning: ${FREE_SIGNUP_URL}`;
export const PLAN_REQUIRED_MESSAGE =
  `Custom pages are part of a Back of the Box plan (30 days free, no card): ${PLAN_SETUP_URL} ` +
  "— or use get_free_page for today's free edition.";

/** The default edition when the model doesn't pick one. */
export const DEFAULT_FREE_EDITION = "generic-7-10";
/** How many past days (besides today) the public PDF link serves. */
export const FREE_PDF_BACK_DAYS = 3;

/** Plan gate is ON unless MCP_REQUIRE_PLAN is explicitly "0" (or "false"/"off"). */
export function planGateOn(env: Env = process.env): boolean {
  const v = (env.MCP_REQUIRE_PLAN ?? "").trim().toLowerCase();
  return !(v === "0" || v === "false" || v === "off" || v === "no");
}

/** Only live, non-archived editions. Same rule as publicEditions(); kept here so this file stays pure. */
export function publicFreeEditions(editions: readonly FreeEdition[]): FreeEdition[] {
  return editions.filter((e) => e.live && !e.archived);
}

export function describeEdition(e: FreeEdition): string {
  const where = e.weatherCity ? ` with ${e.weatherCity} weather and news` : "";
  return `A ready-made daily puzzle page for ${e.ageLabel.replace(/^Ages/, "ages")} (${e.levelLabel.toLowerCase()} puzzles)${where}. New page every morning.`;
}

export function freeEditionSummaries(editions: readonly FreeEdition[]) {
  return publicFreeEditions(editions).map((e) => ({
    id: e.id,
    label: e.label,
    ages: e.ageLabel,
    difficulty: e.level,
    description: describeEdition(e),
  }));
}

/** Resolve the requested edition among public ones. Omitted id → default, else first public. */
export function pickFreeEdition(
  editions: readonly FreeEdition[],
  id?: string,
): { ok: true; edition: FreeEdition; defaulted: boolean } | { ok: false; error: string } {
  const pub = publicFreeEditions(editions);
  if (!pub.length) return { ok: false, error: "No free editions are available right now." };
  if (id) {
    const e = pub.find((x) => x.id === id);
    return e ? { ok: true, edition: e, defaulted: false } : { ok: false, error: `No free edition "${id}". Use list_free_editions.` };
  }
  return { ok: true, edition: pub.find((x) => x.id === DEFAULT_FREE_EDITION) ?? pub[0], defaulted: true };
}

function shiftISO(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Today in the edition's zone, then the previous `back` days (newest first). */
export function allowedFreeDates(timezone: string, now: Date = new Date(), back = FREE_PDF_BACK_DAYS): string[] {
  const today = dateISOInZone(timezone, now);
  return Array.from({ length: back + 1 }, (_, i) => shiftISO(today, -i));
}

export function freePdfUrl(origin: string, editionId: string, date: string): string {
  return `${origin.replace(/\/$/, "")}/api/free/edition-pdf?${new URLSearchParams({ edition: editionId, date })}`;
}
