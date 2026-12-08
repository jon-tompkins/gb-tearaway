import { timingSafeEqual } from "crypto";

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Cron/internal auth: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`;
 * `?secret=` is accepted for manual runs. With no secret configured it only
 * allows requests in local dev — in production (Vercel / NODE_ENV=production)
 * a missing secret fails CLOSED, so an env slip can't open send/send-one.
 */
export function cronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return !process.env.VERCEL && process.env.NODE_ENV !== "production";
  const auth = req.headers.get("authorization");
  if (auth && same(auth, `Bearer ${secret}`)) return true;
  const q = new URL(req.url).searchParams.get("secret");
  return !!q && same(q, secret);
}
