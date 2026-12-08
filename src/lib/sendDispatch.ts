import { readStore, writeStore } from "./store";
import { claimPayload, deletePayload, loadPayload, savePayload } from "./persist";
import { dateISOInZone, formatStripDate, partsInZone } from "./dates";
import { sendEmail, dispatchEmailHtml, familyEmailHtml, joinNames } from "./email";
import { renderPdfFromUrl } from "./pdf";
import { logEvent } from "./events";
import { createRun, markRunEmailed, runUrls } from "./runs";
import { isKidActive, type AppState, type KidProfile } from "./types";
import { safeTimeZone } from "./tz";

/** A claim older than this is assumed to belong to a send that crashed. */
const STALE_CLAIM_MS = 10 * 60_000;

/**
 * Scheduled sends whose PDF won't render are retried by the next cron run
 * (every 5 min). On this many failed attempts we give up on the attachment
 * and send the print link only, so the family still gets today's page.
 */
export const PDF_MAX_ATTEMPTS = 3;

/** Reason on the `failed` result when a scheduled send is held back for a PDF retry. */
export const PDF_RETRY_REASON = "pdf_retry";

/**
 * Record one failed PDF render for this send. Returns true when the caller
 * should give up and send link-only (the attempt limit is reached).
 */
async function notePdfFailure(key: string): Promise<{ giveUp: boolean; attempt: number }> {
  const prev = await loadPayload<{ count?: number }>(key);
  const attempt = (prev?.count ?? 0) + 1;
  await savePayload(key, { count: attempt, at: new Date().toISOString() });
  return { giveUp: attempt >= PDF_MAX_ATTEMPTS, attempt };
}

export interface SendJob {
  userKey: string;
  kidId: string;
}

/** How a kid's dispatch is delivered: emailed, or left in the app to print. */
export function deliveryOf(kid: KidProfile): "email" | "app" | null {
  const m = kid.deliveryMethod ?? "email";
  if (m === "app") return "app";
  if (m === "email" && kid.deliveryEmail) return "email";
  return null;
}

/** Local date + whether this kid's dispatch is due now (delivery hour passed, not delivered today). */
export function dueInfo(kid: KidProfile, state: AppState, now = new Date()) {
  // An invalid stored zone used to throw here and 500 the whole send cron.
  const tz = safeTimeZone(kid.timezone, state.settings.timezone);
  const localDate = dateISOInZone(tz, now);
  const { hour, minute } = partsInZone(tz, now);
  const [h, m] = (kid.printTime || "07:00").split(":").map(Number);
  const deliverAt = Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : 7 * 60;
  const delivery = isKidActive(kid) ? deliveryOf(kid) : null;
  return { localDate, delivery, due: !!delivery && hour * 60 + minute >= deliverAt && kid.lastEmailedDate !== localDate };
}

async function claim(key: string): Promise<boolean> {
  if (await claimPayload(key, { at: new Date().toISOString() })) return true;
  const existing = await loadPayload<{ at?: string }>(key);
  if (existing?.at && Date.now() - Date.parse(existing.at) > STALE_CLAIM_MS) {
    await deletePayload(key);
    return claimPayload(key, { at: new Date().toISOString() });
  }
  return false;
}

const pdfName = (kidName: string, date: string) =>
  `back-of-the-box-${kidName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${date}.pdf`;

/** Render a saved run's PDF, with one retry. Null when Chromium failed both times. */
async function renderRunPdf(token: string): Promise<Buffer | null> {
  // The PDF is made from the saved run, so it matches exactly what's on file.
  const url = runUrls(token).view;
  return (await renderPdfFromUrl(url)) ?? (await renderPdfFromUrl(url));
}

/**
 * Email one saved run. Used by delivery and by re-sends. Pass `pdf` when the
 * caller already rendered it (null = send link-only); omitted = render here.
 * Without a PDF the email says so honestly and points at the print link.
 */
export async function emailRun(opts: {
  token: string;
  kidName: string;
  date: string;
  to: string;
  pdf?: Buffer | null;
}): Promise<{ ok: boolean; withPdf: boolean }> {
  const urls = runUrls(opts.token);
  const { weekday, dateLabel } = formatStripDate(opts.date);
  const pdf = opts.pdf === undefined ? await renderRunPdf(opts.token) : opts.pdf;
  const attachments = pdf ? [{ filename: pdfName(opts.kidName, opts.date), content: pdf.toString("base64") }] : undefined;
  const ok = await sendEmail({
    to: opts.to,
    subject: `${opts.kidName}'s Back of the Box — ${weekday}`,
    html: dispatchEmailHtml({
      kidName: opts.kidName,
      dateLabel: `${weekday} · ${dateLabel}`,
      openUrl: urls.print,
      pdfAttached: !!attachments,
    }),
    attachments,
  });
  return { ok, withPdf: !!attachments };
}

/**
 * Settings → "one email for the family": every email-delivery kid on this
 * address that hasn't been sent today goes out in a single message (one PDF
 * each). Triggered by whichever kid's job gets there first; a group claim
 * makes the other kids' jobs skip.
 */
async function sendCombined(
  job: SendJob,
  state: AppState,
  to: string,
  localDate: string,
  opts: { force?: boolean; noEmail?: boolean },
): Promise<SendResult> {
  const group = state.kids.filter(
    (k) => isKidActive(k) && deliveryOf(k) === "email" && k.deliveryEmail === to && (opts.force || k.lastEmailedDate !== localDate),
  );
  const claimKey = `sendlock:${job.userKey}:combo:${localDate}${opts.force ? `:force:${Date.now()}` : ""}`;
  if (!(await claim(claimKey))) return { status: "skipped", reason: "another send in progress" };
  try {
    const runs = [];
    for (const k of group) {
      const { token } = await createRun({ userKey: job.userKey, kidId: k.id, date: localDate, kidName: k.name, delivery: "email" });
      runs.push({ kid: k, token });
    }
    const mine = runs.find((r) => r.kid.id === job.kidId) ?? runs[0];
    let result: SendResult = { status: "saved", token: mine.token };
    if (!opts.noEmail) {
      const { weekday, dateLabel } = formatStripDate(localDate);
      // One Chromium at a time (parallel launches can exhaust serverless memory and drop attachments),
      // with a single retry per page.
      const pdfs: (Buffer | null)[] = [];
      for (const r of runs) pdfs.push(await renderRunPdf(r.token));
      // A scheduled send with a missing PDF is held back for the next cron run
      // (claim released, nothing marked delivered) until the attempt limit.
      // Forced sends have a person waiting, so they go out link-only now.
      const failKey = `pdffail:${job.userKey}:combo:${to}:${localDate}`;
      if (!opts.force && pdfs.some((p) => !p)) {
        const { giveUp, attempt } = await notePdfFailure(failKey);
        if (!giveUp) {
          await deletePayload(claimKey);
          return { status: "failed", reason: `${PDF_RETRY_REASON}: PDF render failed (attempt ${attempt}/${PDF_MAX_ATTEMPTS})` };
        }
      }
      const attachments = runs.flatMap((r, i) =>
        pdfs[i] ? [{ filename: pdfName(r.kid.name, localDate), content: pdfs[i]!.toString("base64") }] : [],
      );
      const names = runs.map((r) => r.kid.name);
      const ok = await sendEmail({
        to,
        subject: `${joinNames(names)}'s Back of the Box — ${weekday}`,
        html:
          runs.length === 1
            ? dispatchEmailHtml({
                kidName: names[0],
                dateLabel: `${weekday} · ${dateLabel}`,
                openUrl: runUrls(runs[0].token).print,
                pdfAttached: !!pdfs[0],
              })
            : familyEmailHtml({
                kids: runs.map((r) => ({ name: r.kid.name, openUrl: runUrls(r.token).print })),
                dateLabel: `${weekday} · ${dateLabel}`,
                pdfs: pdfs.every(Boolean) ? "all" : pdfs.some(Boolean) ? "some" : "none",
              }),
        attachments: attachments.length ? attachments : undefined,
      });
      if (!ok) {
        await deletePayload(claimKey);
        return { status: "failed", reason: "email provider rejected the send" };
      }
      for (let i = 0; i < runs.length; i++) {
        const ref = { userKey: job.userKey, kidId: runs[i].kid.id, date: localDate };
        await markRunEmailed(ref, to, !!pdfs[i]);
        await logEvent({
          type: "email_sent",
          user_key: job.userKey,
          meta: { kidId: runs[i].kid.id, kidName: runs[i].kid.name, withPdf: !!pdfs[i], date: localDate, forced: !!opts.force, combined: runs.length },
        });
      }
      if (!opts.force) await deletePayload(failKey);
      result = { status: "sent", withPdf: pdfs.some(Boolean), token: mine.token };
    }
    const fresh = await readStore(job.userKey);
    for (const r of runs) {
      const fk = fresh.kids.find((k) => k.id === r.kid.id);
      if (fk) fk.lastEmailedDate = localDate;
    }
    await writeStore(job.userKey, fresh);
    return result;
  } catch (e) {
    await deletePayload(claimKey);
    return { status: "failed", reason: e instanceof Error ? e.message : "error" };
  }
}

export type SendResult =
  | { status: "sent"; withPdf: boolean; token: string }
  | { status: "saved"; token: string }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

/**
 * Deliver one kid's dispatch for today: save the run (the exact sheet), then
 * email it if the dispatch is on email delivery. Safe to call more than once —
 * a per-kid-per-day claim stops double sends, and a kid already delivered
 * today is skipped unless `force` (test sends). `noEmail` saves the run only.
 */
export async function sendOneDispatch(
  job: SendJob,
  opts: { force?: boolean; noEmail?: boolean } = {},
): Promise<SendResult> {
  const state = await readStore(job.userKey);
  const kid = state.kids.find((k) => k.id === job.kidId);
  if (!kid) return { status: "skipped", reason: "kid not found" };
  const { localDate, delivery, due } = dueInfo(kid, state);
  if (!delivery) return { status: "skipped", reason: "no delivery method set" };
  if (!opts.force && !due) return { status: "skipped", reason: "not due / already delivered" };

  if (delivery === "email" && state.settings.combineEmails) {
    return sendCombined(job, state, kid.deliveryEmail!, localDate, opts);
  }

  const claimKey = `sendlock:${job.userKey}:${kid.id}:${localDate}${opts.force ? `:force:${Date.now()}` : ""}`;
  if (!(await claim(claimKey))) return { status: "skipped", reason: "another send in progress" };

  try {
    const ref = { userKey: job.userKey, kidId: kid.id, date: localDate };
    const { token } = await createRun({ ...ref, kidName: kid.name, delivery });

    let result: SendResult = { status: "saved", token };
    if (delivery === "email" && !opts.noEmail) {
      const pdf = await renderRunPdf(token);
      // Scheduled send without a PDF: release the claim and let the next cron
      // run (5 min) retry, up to PDF_MAX_ATTEMPTS, then send link-only.
      // Forced sends (MCP/admin) have a person waiting: link-only right away.
      const failKey = `pdffail:${job.userKey}:${kid.id}:${localDate}`;
      if (!pdf && !opts.force) {
        const { giveUp, attempt } = await notePdfFailure(failKey);
        if (!giveUp) {
          await deletePayload(claimKey);
          return { status: "failed", reason: `${PDF_RETRY_REASON}: PDF render failed (attempt ${attempt}/${PDF_MAX_ATTEMPTS})` };
        }
      }
      const sent = await emailRun({ token, kidName: kid.name, date: localDate, to: kid.deliveryEmail!, pdf });
      if (!sent.ok) {
        await deletePayload(claimKey); // let the next run retry
        return { status: "failed", reason: "email provider rejected the send" };
      }
      if (!opts.force) await deletePayload(failKey);
      await markRunEmailed(ref, kid.deliveryEmail!, sent.withPdf);
      await logEvent({
        type: "email_sent",
        user_key: job.userKey,
        meta: { kidId: kid.id, kidName: kid.name, withPdf: sent.withPdf, date: localDate, forced: !!opts.force },
      });
      result = { status: "sent", withPdf: sent.withPdf, token };
    }

    // Mark delivered on a FRESH copy so settings saved meanwhile aren't undone.
    const fresh = await readStore(job.userKey);
    const fk = fresh.kids.find((k) => k.id === kid.id);
    if (fk) {
      fk.lastEmailedDate = localDate;
      await writeStore(job.userKey, fresh);
    }
    return result;
  } catch (e) {
    await deletePayload(claimKey);
    return { status: "failed", reason: e instanceof Error ? e.message : "error" };
  }
}
