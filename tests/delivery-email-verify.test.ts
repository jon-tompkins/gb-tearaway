import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DELIVERY_VERIFY_TTL_MS,
  accountEmailFromKey,
  decideDeliveryEmail,
  deliveryEmailVerifyHtml,
  mintDeliveryEmailToken,
  signDeliveryEmailToken,
  verifyDeliveryEmailToken,
} from "../src/lib/deliveryEmailVerify";

const SECRET = "test-auth-secret-value";
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0);
const FIELDS = { u: "user:parent@example.com", k: "kid_1", e: "grandma@example.com" };

test("token round-trips its payload", () => {
  const token = mintDeliveryEmailToken(FIELDS, SECRET, NOW);
  const p = verifyDeliveryEmailToken(token, SECRET, NOW + 1000);
  assert.ok(p);
  assert.equal(p.u, FIELDS.u);
  assert.equal(p.k, FIELDS.k);
  assert.equal(p.e, FIELDS.e);
  assert.equal(p.exp, NOW + DELIVERY_VERIFY_TTL_MS);
});

test("token expires after 7 days", () => {
  const token = mintDeliveryEmailToken(FIELDS, SECRET, NOW);
  assert.ok(verifyDeliveryEmailToken(token, SECRET, NOW + DELIVERY_VERIFY_TTL_MS - 1));
  assert.equal(verifyDeliveryEmailToken(token, SECRET, NOW + DELIVERY_VERIFY_TTL_MS), null);
});

test("token rejects a wrong secret", () => {
  const token = mintDeliveryEmailToken(FIELDS, SECRET, NOW);
  assert.equal(verifyDeliveryEmailToken(token, "other-secret", NOW), null);
});

test("token rejects a tampered body or signature", () => {
  const token = mintDeliveryEmailToken(FIELDS, SECRET, NOW);
  const [, sig] = token.split(".");
  const forgedBody = Buffer.from(JSON.stringify({ ...FIELDS, e: "attacker@example.com", exp: NOW + 1e9 })).toString("base64url");
  assert.equal(verifyDeliveryEmailToken(`${forgedBody}.${sig}`, SECRET, NOW), null);
  const flipped = sig[0] === "A" ? `B${sig.slice(1)}` : `A${sig.slice(1)}`;
  assert.equal(verifyDeliveryEmailToken(`${token.split(".")[0]}.${flipped}`, SECRET, NOW), null);
  assert.equal(verifyDeliveryEmailToken("garbage", SECRET, NOW), null);
  assert.equal(verifyDeliveryEmailToken("", SECRET, NOW), null);
  assert.equal(verifyDeliveryEmailToken(`${token}.extra`, SECRET, NOW), null);
});

test("token rejects a validly signed but malformed payload", () => {
  const bad = signDeliveryEmailToken({ u: "", k: "kid", e: "a@b.com", exp: NOW + 1000 }, SECRET);
  assert.equal(verifyDeliveryEmailToken(bad, SECRET, NOW), null);
});

test("account email comes from user keys only", () => {
  assert.equal(accountEmailFromKey("user:Parent@Example.com"), "parent@example.com");
  assert.equal(accountEmailFromKey("demo"), null);
});

test("decide: empty clears", () => {
  assert.deepEqual(decideDeliveryEmail({ requested: "  ", accountEmail: "p@x.com", isNew: false }), { kind: "clear" });
  assert.deepEqual(decideDeliveryEmail({ requested: "", accountEmail: null, isNew: true }), { kind: "clear" });
});

test("decide: account email applies directly (normalized)", () => {
  assert.deepEqual(
    decideDeliveryEmail({ requested: " P@X.com ", accountEmail: "p@x.com", currentEmail: "old@x.com", isNew: false }),
    { kind: "apply", email: "p@x.com" },
  );
  assert.deepEqual(decideDeliveryEmail({ requested: "p@x.com", accountEmail: "p@x.com", isNew: true }), {
    kind: "apply",
    email: "p@x.com",
  });
});

test("decide: the kid's current active address applies directly", () => {
  assert.deepEqual(
    decideDeliveryEmail({ requested: "Kid@Y.com", accountEmail: "p@x.com", currentEmail: "kid@y.com", isNew: false }),
    { kind: "apply", email: "kid@y.com" },
  );
});

test("decide: a new address on an existing kid goes pending, keeping the active one", () => {
  assert.deepEqual(
    decideDeliveryEmail({ requested: "new@y.com", accountEmail: "p@x.com", currentEmail: "kid@y.com", isNew: false }),
    { kind: "pending", email: "new@y.com", active: "kid@y.com" },
  );
  assert.deepEqual(decideDeliveryEmail({ requested: "new@y.com", accountEmail: "p@x.com", isNew: false }), {
    kind: "pending",
    email: "new@y.com",
    active: undefined,
  });
});

test("decide: a new kid with a foreign address gets the account email meanwhile", () => {
  assert.deepEqual(decideDeliveryEmail({ requested: "Other@Y.com", accountEmail: "p@x.com", isNew: true }), {
    kind: "pending",
    email: "other@y.com",
    active: "p@x.com",
  });
});

test("decide: demo (no account email) applies as before", () => {
  assert.deepEqual(decideDeliveryEmail({ requested: "any@y.com", accountEmail: null, isNew: false }), {
    kind: "apply",
    email: "any@y.com",
  });
});

test("verification email escapes the kid name and carries the copy", () => {
  const html = deliveryEmailVerifyHtml({ kidName: "<b>Sam</b>", confirmUrl: "https://x.test/confirm-email?token=a.b" });
  assert.ok(!html.includes("<b>Sam</b>"));
  assert.ok(html.includes("&lt;b&gt;Sam&lt;/b&gt;"));
  assert.ok(html.includes("daily Back of the Box page sent here"));
  assert.ok(html.includes("nothing will be sent"));
  assert.ok(html.includes("https://x.test/confirm-email?token=a.b"));
});
