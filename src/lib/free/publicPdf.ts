import { allowedFreeDates, pickFreeEdition } from "../mcp/free";
import type { FreeEdition } from "./editions";
import { loadEditionPdf } from "./repo";
import { ensureFreeEditionPdf } from "./render";
import { freeEditionGate } from "./runtime";

export type PublicFreePdf =
  | { ok: true; edition: FreeEdition; date: string; defaulted: boolean; pdf: Buffer | null }
  | { ok: false; status: 400 | 404; error: string };

/**
 * A public free edition's PDF for today (rendered once, then cached) or one of the
 * last few days (cache only: we never back-render an old date with today's news).
 * Respects the free-edition flag/admin gate and only serves public editions.
 * `render: false` checks the request without producing a PDF.
 */
export async function publicFreePdf(editionId: string | undefined, date: string | undefined, opts: { render?: boolean } = {}): Promise<PublicFreePdf> {
  const gate = await freeEditionGate();
  if (!gate.ok) return { ok: false, status: 404, error: "Free editions aren't available right now." };
  const picked = pickFreeEdition(gate.runtime.editions, editionId || undefined);
  if (!picked.ok) return { ok: false, status: 404, error: picked.error };
  const { edition, defaulted } = picked;
  const dates = allowedFreeDates(edition.timezone);
  const day = date || dates[0];
  if (!dates.includes(day)) return { ok: false, status: 400, error: `Only today's page and the last ${dates.length - 1} days are available (${dates[dates.length - 1]} to ${dates[0]}).` };
  if (opts.render === false) return { ok: true, edition, date: day, defaulted, pdf: null };
  const pdf = day === dates[0] ? await ensureFreeEditionPdf(edition, day, gate.runtime.upgradeText) : await loadEditionPdf(edition.id, day);
  return { ok: true, edition, date: day, defaulted, pdf };
}
