import { NextResponse } from "next/server";
import { publicFreePdf } from "@/lib/free/publicPdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Public PDF of a free daily edition: /api/free/edition-pdf?edition=<id>&date=<YYYY-MM-DD>.
 * Today (edition's time zone) or the last few days only; 404 while free editions are off.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const r = await publicFreePdf(q.get("edition") ?? undefined, q.get("date") ?? undefined);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  if (!r.pdf) return NextResponse.json({ error: "This page isn't ready yet. Try again in a minute." }, { status: 503, headers: { "Retry-After": "60" } });
  return new NextResponse(new Uint8Array(r.pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="back-of-the-box-${r.edition.id}-${r.date}.pdf"`,
      "Cache-Control": "public, max-age=600",
    },
  });
}
