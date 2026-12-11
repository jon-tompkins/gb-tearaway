import assert from "node:assert/strict";
import { test } from "node:test";
import { FREE_EDITIONS, type FreeEdition } from "../src/lib/free/editions";
import { publicEditions } from "../src/lib/free/runtime";
import { accessFrom } from "../src/lib/billing";
import {
  DEFAULT_FREE_EDITION,
  PLAN_REQUIRED_MESSAGE,
  allowedFreeDates,
  freeEditionSummaries,
  freePdfUrl,
  pickFreeEdition,
  planGateOn,
} from "../src/lib/mcp/free";

const ed = (id: string, extra: Partial<FreeEdition> = {}): FreeEdition => ({ ...FREE_EDITIONS[0], id, ...extra });

test("plan gate is on by default; only an explicit 0 opens it", () => {
  assert.equal(planGateOn({}), true);
  assert.equal(planGateOn({ MCP_REQUIRE_PLAN: "" }), true);
  assert.equal(planGateOn({ MCP_REQUIRE_PLAN: "1" }), true);
  assert.equal(planGateOn({ MCP_REQUIRE_PLAN: "0" }), false);
  assert.equal(planGateOn({ MCP_REQUIRE_PLAN: " false " }), false);
});

test("plan-required message steers to setup and the free page", () => {
  assert.match(PLAN_REQUIRED_MESSAGE, /https:\/\/www\.backofthebox\.xyz\/app\/setup/);
  assert.match(PLAN_REQUIRED_MESSAGE, /get_free_page/);
});

test("admins and forever codes stay active under the gate", () => {
  const expired = { trialStartedAt: "2020-01-01T00:00:00.000Z", trialEndsAt: "2020-01-31T00:00:00.000Z" };
  assert.equal(accessFrom(expired, { enforced: true }).active, false);
  assert.equal(accessFrom(expired, { enforced: true, admin: true }).active, true);
  assert.equal(accessFrom({ ...expired, compForever: true }, { enforced: true }).active, true);
});

test("list_free_editions returns only public editions", () => {
  const editions = [ed("a"), ed("b", { live: false }), ed("c", { archived: true }), ed("d", { paused: true })];
  const out = freeEditionSummaries(editions);
  assert.deepEqual(out.map((e) => e.id), ["a", "d"]);
  assert.deepEqual(out.map((e) => e.id), publicEditions(editions).map((e) => e.id));
  for (const e of out) {
    assert.ok(e.label && e.ages && e.description);
    assert.ok(e.difficulty === "easier" || e.difficulty === "medium");
  }
  const shipped = freeEditionSummaries(FREE_EDITIONS).map((e) => e.id);
  assert.ok(shipped.includes(DEFAULT_FREE_EDITION));
  assert.ok(!shipped.includes("la-4-6"));
});

test("edition picking: default, explicit, hidden", () => {
  const editions = [ed("generic-4-6"), ed(DEFAULT_FREE_EDITION), ed("hidden", { live: false })];
  const d = pickFreeEdition(editions);
  assert.ok(d.ok && d.edition.id === DEFAULT_FREE_EDITION && d.defaulted);
  const x = pickFreeEdition(editions, "generic-4-6");
  assert.ok(x.ok && x.edition.id === "generic-4-6" && !x.defaulted);
  assert.equal(pickFreeEdition(editions, "hidden").ok, false);
  const fallback = pickFreeEdition([ed("only")]);
  assert.ok(fallback.ok && fallback.edition.id === "only");
  assert.equal(pickFreeEdition([]).ok, false);
});

test("free PDF dates are today in the edition's zone plus a few days back", () => {
  // 02:00 UTC Dec 11 is still Dec 10 in New York.
  const at = new Date("2026-12-11T02:00:00.000Z");
  assert.deepEqual(allowedFreeDates("America/New_York", at), ["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07"]);
  assert.equal(allowedFreeDates("UTC", new Date("2026-03-01T12:00:00Z"), 1)[1], "2026-02-28");
});

test("public PDF url format", () => {
  assert.equal(freePdfUrl("https://www.backofthebox.xyz/", "generic-7-10", "2026-12-11"), "https://www.backofthebox.xyz/api/free/edition-pdf?edition=generic-7-10&date=2026-12-11");
});
