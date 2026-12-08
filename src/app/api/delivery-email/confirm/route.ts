import { NextResponse } from "next/server";
import { confirmDeliveryEmail } from "@/lib/deliveryEmailVerify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function origin(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(/:$/, "");
  return `${proto}://${host}`;
}

/**
 * GET never confirms (mail scanners follow links): send it to the page with
 * the button instead.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const dest = token ? `/confirm-email?token=${encodeURIComponent(token)}` : "/confirm-email";
  return NextResponse.redirect(new URL(dest, origin(req)), 303);
}

/** The "Confirm this address" button on /confirm-email. */
export async function POST(req: Request) {
  let token = "";
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as { token?: unknown };
      token = typeof body.token === "string" ? body.token : "";
    } else {
      const form = new URLSearchParams(await req.text());
      token = form.get("token") ?? "";
    }
  } catch {
    token = "";
  }
  let status: "ok" | "invalid" | "stale" = "invalid";
  if (token) {
    try {
      status = await confirmDeliveryEmail(token);
    } catch (e) {
      console.error("[delivery-email] confirm failed", e instanceof Error ? e.message : e);
      status = "invalid";
    }
  }
  return NextResponse.redirect(new URL(`/confirm-email?status=${status}`, origin(req)), 303);
}
