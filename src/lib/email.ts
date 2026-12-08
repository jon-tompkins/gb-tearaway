const RESEND_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM || "Back of the Box <digest@backofthebox.xyz>";

/** Send one email via Resend. Returns false (never throws) when unconfigured/failed. */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  /** Resend attachments: base64 `content`. */
  attachments?: Array<{ filename: string; content: string }>;
  /** Extra headers (List-Unsubscribe on free editions). Omitted for paid mail. */
  headers?: Record<string, string>;
}): Promise<boolean> {
  if (!RESEND_KEY) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RESEND_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: FROM,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
        ...(opts.headers && Object.keys(opts.headers).length ? { headers: opts.headers } : {}),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Names as "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Branded morning email for a family: one button per kid, one PDF each. */
export function familyEmailHtml(opts: {
  kids: Array<{ name: string; openUrl: string }>;
  dateLabel: string;
  /** Which PDFs made it onto the email. Defaults to "all". */
  pdfs?: "all" | "some" | "none";
}): string {
  const { kids, dateLabel } = opts;
  const pdfLine =
    opts.pdfs === "none"
      ? "We couldn&rsquo;t attach the PDFs today &mdash; tap a button above for a print-ready page."
      : opts.pdfs === "some"
        ? "Some papers couldn&rsquo;t be attached as PDFs today &mdash; tap a button above for a print-ready page."
        : "Each paper is attached as a PDF, or tap a button for a print-ready page.";
  const buttons = kids
    .map(
      (k) => `<tr><td align="center" style="padding:8px 0">
          <a href="${k.openUrl}" style="display:inline-block;background:#1c1915;color:#faf6ec;text-decoration:none;font-family:ui-monospace,Menlo,monospace;font-size:14px;font-weight:700;letter-spacing:.02em;padding:14px 26px;border-radius:999px">
            ${k.name}&rsquo;s page &rarr;
          </a></td></tr>`,
    )
    .join("");
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4eee3;font-family:Georgia,'Times New Roman',serif;color:#1c1915">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4eee3;padding:28px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#faf6ec;border:1px solid #e3d9c4;border-radius:14px;padding:32px">
        <tr><td align="center" style="padding-bottom:8px">
          <img src="https://www.backofthebox.xyz/logo-mark.png" width="44" height="44" alt="" style="display:block;margin:0 auto 10px;border-radius:10px">
          <div style="font-size:26px;font-weight:700;letter-spacing:-.01em">Back of the Box</div>
          <div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8a7d63;margin-top:4px">${dateLabel}</div>
        </td></tr>
        <tr><td align="center" style="padding:18px 0 6px;font-size:16px;line-height:1.5">
          Good morning! Today&rsquo;s pages for <strong>${joinNames(kids.map((k) => k.name))}</strong> are ready to print.
        </td></tr>
        ${buttons}
        <tr><td align="center" style="padding-top:10px;font-size:12px;color:#8a7d63;line-height:1.5">
          ${pdfLine}<br/>
          Kids get paper only. Scan the QR on the page for answers.
        </td></tr>
      </table>
      <div style="max-width:520px;margin-top:14px;font-size:11px;color:#a99e86;text-align:center">Made for the fridge, not the feed.</div>
    </td></tr>
  </table>
</body></html>`;
}

/** Branded morning email — one button to open today's printable dispatch. */
export function dispatchEmailHtml(opts: {
  kidName: string;
  dateLabel: string;
  openUrl: string;
  /** False when the PDF couldn't be rendered: the email says so and points at the link. Defaults to true. */
  pdfAttached?: boolean;
}): string {
  const { kidName, dateLabel, openUrl } = opts;
  const pdfLine =
    opts.pdfAttached === false
      ? "We couldn&rsquo;t attach the PDF today &mdash; tap the button above for a print-ready page."
      : "Today&rsquo;s paper is attached as a PDF — or tap above for a print-ready page.";
  return `<!DOCTYPE html><html><body style="margin:0;background:#f4eee3;font-family:Georgia,'Times New Roman',serif;color:#1c1915">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4eee3;padding:28px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#faf6ec;border:1px solid #e3d9c4;border-radius:14px;padding:32px">
        <tr><td align="center" style="padding-bottom:8px">
          <img src="https://www.backofthebox.xyz/logo-mark.png" width="44" height="44" alt="" style="display:block;margin:0 auto 10px;border-radius:10px">
          <div style="font-size:26px;font-weight:700;letter-spacing:-.01em">Back of the Box</div>
          <div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#8a7d63;margin-top:4px">${dateLabel}</div>
        </td></tr>
        <tr><td align="center" style="padding:18px 0 6px;font-size:16px;line-height:1.5">
          Good morning! <strong>${kidName}&rsquo;s</strong> Back of the Box for today is ready to print.
        </td></tr>
        <tr><td align="center" style="padding:22px 0 8px">
          <a href="${openUrl}" style="display:inline-block;background:#1c1915;color:#faf6ec;text-decoration:none;font-family:ui-monospace,Menlo,monospace;font-size:14px;font-weight:700;letter-spacing:.02em;padding:14px 26px;border-radius:999px">
            Open today&rsquo;s page &rarr;
          </a>
        </td></tr>
        <tr><td align="center" style="padding-top:10px;font-size:12px;color:#8a7d63;line-height:1.5">
          ${pdfLine}<br/>
          Kids get paper only. Scan the QR on the page for answers.
        </td></tr>
      </table>
      <div style="max-width:520px;margin-top:14px;font-size:11px;color:#a99e86;text-align:center">Made for the fridge, not the feed.</div>
    </td></tr>
  </table>
</body></html>`;
}
