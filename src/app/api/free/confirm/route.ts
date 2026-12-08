import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/free/flag";
import { freeRuntime } from "@/lib/free/runtime";
import { clientIp, confirmFreeSignup } from "@/lib/free/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Emailed confirm links (including ones already sent) land here. A GET never
 * confirms: link scanners prefetch URLs, which would complete the double
 * opt-in without the parent. Send them to the page with the button instead.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const dest = token ? `/free/confirm?token=${encodeURIComponent(token)}` : "/free/confirm";
  return NextResponse.redirect(new URL(dest, requestOrigin(req)));
}

/** The "Confirm my subscription" button on /free/confirm. */
export async function POST(req: Request) {
  if (!(await freeRuntime()).active) return NextResponse.json({ error: "not found" }, { status: 404 });
  const contentType = req.headers.get("content-type") ?? "";
  let token = new URL(req.url).searchParams.get("token") ?? "";
  if (!token && contentType.includes("application/x-www-form-urlencoded")) {
    token = new URLSearchParams(await req.text()).get("token") ?? "";
  }
  const result = await confirmFreeSignup(token, clientIp(req));
  const path =
    result.status === "ok"
      ? `/free/confirmed?edition=${encodeURIComponent(result.editionId)}`
      : result.status === "unsubscribed"
        ? "/free/confirm?status=unsubscribed"
        : "/free/confirmed?status=expired";
  return NextResponse.redirect(new URL(path, requestOrigin(req)), 303);
}
