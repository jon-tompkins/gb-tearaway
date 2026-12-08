import { createHmac } from "node:crypto";
import { hashString } from "./rng";

/** The pre-HMAC token formula (32-bit FNV of non-secret inputs — guessable). */
export function legacyLinkToken(input: string): string {
  return (hashString(input) >>> 0).toString(36);
}

/**
 * Unguessable, deterministic public-link token: HMAC-SHA256(AUTH_SECRET, input),
 * first 22 base64url chars (128 bits). Same input → same token, so re-sends reuse it.
 *
 * Production always has AUTH_SECRET (next-auth requires it). The legacy fallback
 * exists only so local dev without secrets still works.
 */
export function signedLinkToken(input: string): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) return legacyLinkToken(input);
  return createHmac("sha256", secret).update(input).digest("base64url").slice(0, 22);
}
