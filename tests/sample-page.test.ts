import assert from "node:assert/strict";
import { test } from "node:test";
import type { LiveNewsEntry } from "../src/lib/content/news";
import { SAMPLE_NEWS, SAMPLE_NEWS_NOTE, SAMPLE_NEWS_TITLE } from "../src/lib/content/sampleNews";
import { generateStrip } from "../src/lib/generateStrip";
import { buildPrintHtml } from "../src/lib/printHtml";
import { renderPdfFromHtml } from "../src/lib/pdf";
import { buildSampleJob, sampleKid } from "../src/lib/samplePage";
import { DEFAULT_SETTINGS, type AgeBand, type ModuleId } from "../src/lib/types";

const BANDS: AgeBand[] = ["4-6", "7-9", "10-12"];
const PUZZLES: ModuleId[] = ["crossword", "maze", "sudoku", "sequence"];
const SAMPLE_CITIES = SAMPLE_NEWS.map((s) => s.location);
const LIVE_NEWS: LiveNewsEntry[] = [
  {
    bands: ["4-6", "7-9", "10-12"],
    headline: "Kids map a coral reef",
    location: "Nairobi",
    blurb: "Students counted fish on a nearby reef and shared the map with scientists.",
    wonder: "Coral is an animal, not a plant.",
    source: { title: "Kids map a coral reef", outlet: "Example Outlet", fullText: true },
  },
  {
    bands: ["4-6", "7-9", "10-12"],
    headline: "A school plants a pocket forest",
    location: "Osaka",
    blurb: "Classes planted native trees in a courtyard and measured how much shade they made.",
    wonder: "A single oak can drink hundreds of liters of water on a hot day.",
    source: { title: "A school plants a pocket forest", outlet: "Example Outlet", fullText: true },
  },
  {
    bands: ["4-6", "7-9", "10-12"],
    headline: "Night owls count city bats",
    location: "Lisbon",
    blurb: "Families walked a park at dusk and tallied bats leaving their roosts.",
    wonder: "Bats are the only mammals that can fly.",
    source: { title: "Night owls count city bats", outlet: "Example Outlet", fullText: true },
  },
];

function newsCardHtml(html: string): string {
  const start = html.indexOf("mod-news_world");
  assert.ok(start >= 0, "print HTML is missing the news card");
  const end = html.indexOf("</section>", start);
  assert.ok(end > start, "print HTML news card is unclosed");
  return html.slice(start, end);
}

/**
 * Headless Chromium here is the same @sparticuz/chromium + puppeteer-core pair
 * the sample route uses. GitHub-hosted Ubuntu often cannot launch that Lambda
 * build (missing system libraries). When it cannot, the print HTML — the exact
 * document the PDF renderer loads — is what we assert.
 */
test("sample page renders puzzles, news, and a joke for every age band", { timeout: 180_000 }, async () => {
  let pdf: Buffer | null = null;
  for (const band of BANDS) {
    const job = await buildSampleJob(band);
    const html = buildPrintHtml(job, {});
    const ids = new Set(job.sections.map((s) => s.moduleId));
    const puzzles = PUZZLES.filter((id) => ids.has(id));
    assert.ok(puzzles.length >= 2, `${band} puzzles: ${puzzles.join(", ") || "none"}`);
    assert.ok(ids.has("joke"), `${band} is missing the joke`);
    assert.ok(ids.has("news_world"), `${band} is missing news`);

    const news = job.sections.find((s) => s.moduleId === "news_world");
    const joke = job.sections.find((s) => s.moduleId === "joke");
    assert.ok(news?.news?.length, `${band} news card is empty`);
    assert.ok(joke?.lines.length, `${band} joke is empty`);
    assert.match(html, /Back of the Box/);
    assert.ok(html.includes("mod-joke"), `${band} HTML is missing the joke section`);
    assert.ok(html.includes("mod-news_world"), `${band} HTML is missing the news section`);
    assert.ok(html.includes(news!.news![0].headline), `${band} HTML is missing the news headline`);
    assert.ok(
      puzzles.some((id) => html.includes(`mod-${id}`)),
      `${band} HTML is missing a puzzle section`,
    );

    if (!pdf) pdf = await renderPdfFromHtml(html);
  }

  if (pdf && pdf.subarray(0, 5).toString() === "%PDF-" && pdf.length > 1000) {
    console.log(`pdf: chromium (${pdf.length} bytes)`);
    return;
  }
  console.log(
    "pdf: html-fallback — headless Chromium did not produce a PDF in this environment, so the test asserted the print HTML (puzzles, news, joke) instead. Production still uses the same Chromium helper when it can launch.",
  );
});

test("sample pages label fallback stock news and omit fake city datelines", async () => {
  for (const band of BANDS) {
    const job = await buildSampleJob(band, { newsByFeed: {} });
    const news = job.sections.find((s) => s.moduleId === "news_world");
    assert.ok(news?.news?.length, `${band} fallback news card is empty`);
    assert.equal(news!.title, SAMPLE_NEWS_TITLE);
    assert.equal(news!.lines[0], SAMPLE_NEWS_NOTE);
    for (const story of news!.news!) {
      assert.equal(story.location, undefined, `${band} fallback story kept a city dateline`);
      assert.ok(
        SAMPLE_NEWS.some((s) => s.headline === story.headline),
        `${band} fallback printed a story outside the sample bank: ${story.headline}`,
      );
    }

    const html = buildPrintHtml(job, {});
    const card = newsCardHtml(html);
    assert.match(html, /@page\{size:215\.9mm 279\.4mm;margin:0\}/);
    assert.match(html, /\.sheet\{width:100%;height:279\.4mm/);
    assert.match(card, /Sample News/);
    assert.equal(card.includes("World News"), false, `${band} fallback still says World News`);
    assert.ok(card.includes(SAMPLE_NEWS_NOTE), `${band} fallback is missing the example-story note`);
    assert.equal(card.includes("</span> — "), false, `${band} fallback still prints a dateline`);
    for (const city of SAMPLE_CITIES) {
      assert.equal(card.includes(city), false, `${band} fallback still prints ${city}`);
    }
  }
});

test("sample pages keep live WORLD NEWS and datelines when live news is available", async () => {
  for (const band of BANDS) {
    const job = await buildSampleJob(band, { newsByFeed: { news_world: LIVE_NEWS } });
    const news = job.sections.find((s) => s.moduleId === "news_world");
    assert.ok(news?.news?.length, `${band} live news card is empty`);
    assert.equal(news!.title, "World News");
    assert.equal(news!.lines.length, 0);
    for (const story of news!.news!) {
      assert.ok(story.location, `${band} live story is missing its dateline`);
      assert.equal(
        SAMPLE_NEWS.some((s) => s.headline === story.headline),
        false,
        `${band} live card used a sample headline`,
      );
    }

    const html = buildPrintHtml(job, {});
    const card = newsCardHtml(html);
    assert.match(card, /World News/);
    assert.equal(card.includes("Sample News"), false, `${band} live card was labeled sample`);
    assert.equal(card.includes(SAMPLE_NEWS_NOTE), false, `${band} live card printed the sample note`);
    assert.ok(card.includes("</span> — "), `${band} live card is missing datelines`);
    assert.ok(
      LIVE_NEWS.some((s) => card.includes(s.location)),
      `${band} live card is missing a live city dateline`,
    );
  }
});

test("real dispatches never fall back to stock sample news", () => {
  const job = generateStrip(sampleKid("7-9"), DEFAULT_SETTINGS, { nonce: 0, newsByFeed: {} });
  const text = job.sections
    .flatMap((s) => [s.title, ...s.lines, ...(s.news ?? []).flatMap((n) => [n.headline, n.location ?? "", n.blurb])])
    .join("\n");
  assert.equal(job.sections.some((s) => s.moduleId === "news_world"), false);
  for (const story of SAMPLE_NEWS) {
    assert.equal(text.includes(story.headline), false, story.headline);
  }
  assert.equal(text.includes(SAMPLE_NEWS_TITLE), false);
  assert.equal(text.includes(SAMPLE_NEWS_NOTE), false);
});
