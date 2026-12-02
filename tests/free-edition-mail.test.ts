import assert from "node:assert/strict";
import { test } from "node:test";
import { sendAdminTest } from "../src/lib/free/adminOps";
import { editionById } from "../src/lib/free/editions";
import { sendFreeConfirmEmail, sendFreeDailyEmail } from "../src/lib/free/mail";
import type { FreeSubscriber } from "../src/lib/free/subscriber";
import { verifyFreeToken } from "../src/lib/free/tokens";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000;
const ADDRESS = "100 Main Street, Brooklyn, NY 11201";
const REASON = "You are receiving this because you asked for a free daily page from Back of the Box.";

function subscriber(): FreeSubscriber {
  return {
    id: "fs_mail",
    email: "parent@example.com",
    editionId: "generic-4-6",
    status: "confirmed",
    createdAt: "2026-11-01T00:00:00.000Z",
  };
}

function reasonLine(html: string): string {
  const start = html.indexOf("You are receiving this");
  assert.ok(start >= 0, "missing the reason line");
  const end = html.indexOf("</td>", start);
  assert.ok(end > start);
  return html.slice(start, end).trim();
}

function assertFooter(
  html: string,
  headers: Record<string, string> | undefined,
  addressLine: string,
  subscriberId = "fs_mail",
) {
  assert.match(html, />Back of the Box</);
  assert.match(html, /Switch edition/);
  assert.equal(reasonLine(html), addressLine ? `${REASON}<br/>\n      ${addressLine}` : REASON);
  const link = html.match(/\/free\/unsubscribe\?token=([^"]+)/);
  assert.ok(link, "missing the unsubscribe link");
  const token = decodeURIComponent(link[1]);
  assert.equal(verifyFreeToken(token, SECRET, NOW + 1, "unsubscribe")?.s, subscriberId);
  const header = headers?.["List-Unsubscribe"] ?? "";
  const headerToken = header.match(/\/api\/free\/unsubscribe\?token=([^>]+)/);
  assert.ok(headerToken, "missing List-Unsubscribe");
  assert.equal(decodeURIComponent(headerToken[1]), token);
  assert.equal(headers?.["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
}

async function sentDaily(address: string) {
  let html = "";
  let headers: Record<string, string> | undefined;
  const ok = await sendFreeDailyEmail({
    subscriber: subscriber(),
    edition: editionById("generic-4-6")!,
    date: "2026-11-20",
    pdf: Buffer.from("%PDF-1.4"),
    secret: SECRET,
    address,
    now: NOW,
    mailer: async (msg) => {
      html = msg.html;
      headers = msg.headers;
      return true;
    },
  });
  return { ok, html, headers };
}

async function sentConfirm(address: string | undefined) {
  const prev = process.env.FREE_EDITION_MAILING_ADDRESS;
  if (address === undefined) delete process.env.FREE_EDITION_MAILING_ADDRESS;
  let html = "";
  let headers: Record<string, string> | undefined;
  try {
    const ok = await sendFreeConfirmEmail({
      subscriber: { ...subscriber(), status: "pending" },
      edition: editionById("generic-4-6")!,
      secret: SECRET,
      address,
      now: NOW,
      mailer: async (msg) => {
        html = msg.html;
        headers = msg.headers;
        return true;
      },
    });
    return { ok, html, headers };
  } finally {
    if (address === undefined) {
      if (prev === undefined) delete process.env.FREE_EDITION_MAILING_ADDRESS;
      else process.env.FREE_EDITION_MAILING_ADDRESS = prev;
    }
  }
}

async function sentAdmin(address: string) {
  const prev = process.env.FREE_EDITION_TOKEN_SECRET;
  process.env.FREE_EDITION_TOKEN_SECRET = SECRET;
  let html = "";
  let headers: Record<string, string> | undefined;
  try {
    const result = await sendAdminTest({
      to: "Owner@Example.com",
      kind: "confirm",
      edition: editionById("generic-4-6")!,
      upgradeText: "Upgrade",
      address,
      reserve: async () => ({ ok: true }),
      mailer: async (msg) => {
        html = msg.html;
        headers = msg.headers;
        return true;
      },
    });
    return { ok: result.ok, html, headers, error: result.ok ? "" : result.error };
  } finally {
    if (prev === undefined) delete process.env.FREE_EDITION_TOKEN_SECRET;
    else process.env.FREE_EDITION_TOKEN_SECRET = prev;
  }
}

test("a free-edition send with no mailing address succeeds and has no address line", async () => {
  for (const address of ["", "   ", "\n"]) {
    const daily = await sentDaily(address);
    assert.equal(daily.ok, true, address);
    assertFooter(daily.html, daily.headers, "");
    assert.equal(daily.html.includes(ADDRESS), false);
    assert.equal(daily.html.includes("Test address"), false);

    const confirm = await sentConfirm(address);
    assert.equal(confirm.ok, true, address);
    assertFooter(confirm.html, confirm.headers, "");
  }

  const unset = await sentConfirm(undefined);
  assert.equal(unset.ok, true);
  assertFooter(unset.html, unset.headers, "");

  const admin = await sentAdmin("");
  assert.equal(admin.ok, true, admin.error);
  assertFooter(admin.html, admin.headers, "", "fs_admin_test");
});

test("a set mailing address still renders in the free-edition footer", async () => {
  const daily = await sentDaily(ADDRESS);
  assert.equal(daily.ok, true);
  assertFooter(daily.html, daily.headers, ADDRESS);

  const wrapped = await sentDaily("100 Main Street\nBrooklyn, NY 11201");
  assert.equal(wrapped.ok, true);
  assertFooter(wrapped.html, wrapped.headers, "100 Main Street<br/>Brooklyn, NY 11201");

  const escaped = await sentDaily("100 Main & Co.");
  assert.equal(escaped.ok, true);
  assertFooter(escaped.html, escaped.headers, "100 Main &amp; Co.");

  const confirm = await sentConfirm(`  ${ADDRESS}  `);
  assert.equal(confirm.ok, true);
  assertFooter(confirm.html, confirm.headers, ADDRESS);

  const admin = await sentAdmin(ADDRESS);
  assert.equal(admin.ok, true, admin.error);
  assertFooter(admin.html, admin.headers, ADDRESS, "fs_admin_test");
});
