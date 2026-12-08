import { legacyLinkToken, signedLinkToken } from "./linkToken";
import { loadPayload, savePayload } from "./persist";

/** What a delivery token resolves to — enough to re-render the dispatch publicly. */
export interface DispatchRef {
  userKey: string;
  kidId: string;
  date: string; // YYYY-MM-DD
}

/** Stable, unguessable token for a user's dispatch on a given day (reused across re-sends). */
export function dispatchToken(userKey: string, kidId: string, date: string): string {
  return signedLinkToken(`${userKey}|${kidId}|${date}|dispatch`);
}

/**
 * The old guessable formula. Only for listing runs created before signed tokens
 * (their refs are stored under this token) — never for minting new links.
 */
export function legacyDispatchToken(userKey: string, kidId: string, date: string): string {
  return legacyLinkToken(`${userKey}|${kidId}|${date}|dispatch`);
}

export async function saveDispatchRef(ref: DispatchRef): Promise<string> {
  const token = dispatchToken(ref.userKey, ref.kidId, ref.date);
  await savePayload(`dispatch:${token}`, ref);
  return token;
}

export async function loadDispatchRef(token: string): Promise<DispatchRef | null> {
  return loadPayload<DispatchRef>(`dispatch:${token}`);
}
