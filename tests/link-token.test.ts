import assert from "node:assert/strict";
import { test } from "node:test";
import { signedLinkToken } from "../src/lib/linkToken";
import { hashString } from "../src/lib/rng";

const SECRET = "test-auth-secret-value";

function withSecret<T>(value: string | undefined, fn: () => T): T {
  const prev = process.env.AUTH_SECRET;
  if (value === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = value;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
}

test("signed link token is deterministic", () => {
  withSecret(SECRET, () => {
    assert.equal(signedLinkToken("a@b.com|kid1|2026-12-08|dispatch"), signedLinkToken("a@b.com|kid1|2026-12-08|dispatch"));
  });
});

test("signed link token differs across inputs", () => {
  withSecret(SECRET, () => {
    assert.notEqual(signedLinkToken("a@b.com|kid1|2026-12-08|dispatch"), signedLinkToken("a@b.com|kid1|2026-12-09|dispatch"));
    assert.notEqual(signedLinkToken("a@b.com|kid1|2026-12-08|dispatch"), signedLinkToken("a@b.com|kid2|2026-12-08|dispatch"));
  });
});

test("signed link token is 22 base64url chars when AUTH_SECRET is set", () => {
  withSecret(`  ${SECRET}  `, () => {
    const token = signedLinkToken("kid1|2026-12-08|0|answers");
    assert.equal(token.length, 22);
    assert.match(token, /^[A-Za-z0-9_-]{22}$/);
  });
});

test("signed link token falls back to the legacy formula without AUTH_SECRET", () => {
  const input = "a@b.com|kid1|2026-12-08|dispatch";
  const legacy = (hashString(input) >>> 0).toString(36);
  withSecret(undefined, () => assert.equal(signedLinkToken(input), legacy));
  withSecret("   ", () => assert.equal(signedLinkToken(input), legacy));
});
