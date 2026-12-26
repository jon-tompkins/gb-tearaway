import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { pdfFontFaceCss } from "../src/lib/pdfFonts";
import { PRINT_SANS_STACK } from "../src/lib/pdfFontStacks";
import { preparePrintText } from "../src/lib/pdfText";
import { buildPrintHtml } from "../src/lib/printHtml";
import { renderPdfFromHtml } from "../src/lib/pdf";
import { buildSampleJob } from "../src/lib/samplePage";
import type { AgeBand, PrintJob } from "../src/lib/types";

const BANDS: AgeBand[] = ["4-6", "7-9", "10-12"];
const REGRESSION = "Miip\u0289v\u0289chi";
const EXTENDED = "caf\u00E9 na\u00EFve jalape\u00F1o \u00C5ngstr\u00F6m œuvre niño";
const LETTER_W = 612;
const LETTER_H = 792;

function withGlyphSample(job: PrintJob): PrintJob {
  const sections = job.sections.map((section) => {
    if (section.moduleId !== "joke") return section;
    return {
      ...section,
      lines: [REGRESSION, EXTENDED, ...section.lines],
    };
  });
  return { ...job, sections };
}

function inflatePdfStreams(pdf: Buffer): Buffer[] {
  const raw = pdf.toString("latin1");
  const streams: Buffer[] = [];
  const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw))) {
    const body = Buffer.from(match[1], "latin1");
    try {
      streams.push(inflateSync(body));
    } catch {
      streams.push(body);
    }
  }
  return streams;
}

function parseToUnicode(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  const hexToUnits = (hex: string) => {
    const clean = hex.replace(/\s+/g, "");
    let out = "";
    for (let i = 0; i < clean.length; i += 4) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16));
    }
    return out;
  };
  for (const block of cmap.split("beginbfchar").slice(1)) {
    const body = block.split("endbfchar")[0] ?? "";
    for (const pair of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(parseInt(pair[1], 16), hexToUnits(pair[2]));
    }
  }
  for (const block of cmap.split("beginbfrange").slice(1)) {
    const body = block.split("endbfrange")[0] ?? "";
    for (const triple of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const start = parseInt(triple[1], 16);
      const end = parseInt(triple[2], 16);
      const dest = parseInt(triple[3], 16);
      for (let cid = start; cid <= end; cid++) {
        map.set(cid, String.fromCharCode(dest + (cid - start)));
      }
    }
  }
  return map;
}

/** Extract painted text from a Chromium PDF via its ToUnicode maps. */
export function extractPdfText(pdf: Buffer): string {
  const streams = inflatePdfStreams(pdf).map((s) => s.toString("latin1"));
  const maps = streams.filter((s) => s.includes("begincmap")).map(parseToUnicode);
  const merged = new Map<number, string>();
  for (const map of maps) for (const [cid, text] of map) merged.set(cid, text);

  const chars: string[] = [];
  for (const stream of streams) {
    if (!stream.includes("BT")) continue;
    for (const token of stream.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
      const hex = token[1];
      for (let i = 0; i + 3 < hex.length || (hex.length <= 2 && i === 0); i += hex.length <= 2 ? 2 : 4) {
        const width = hex.length <= 2 ? 2 : 4;
        const cid = parseInt(hex.slice(i, i + width), 16);
        chars.push(merged.get(cid) ?? "");
        if (hex.length <= 2) break;
      }
    }
  }
  return chars.join("");
}

function pdfPageCount(pdf: Buffer): number {
  const raw = pdf.toString("latin1");
  return (raw.match(/\/Type\s*\/Page(?!s)\b/g) ?? []).length;
}

function pdfMediaBox(pdf: Buffer): { width: number; height: number } | null {
  const raw = pdf.toString("latin1");
  const match = raw.match(/\/MediaBox\s*\[\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
  if (!match) return null;
  return {
    width: Number(match[3]) - Number(match[1]),
    height: Number(match[4]) - Number(match[2]),
  };
}

async function openSansOnlyFontconfig(): Promise<string> {
  const chromium = (await import("@sparticuz/chromium")).default;
  await chromium.executablePath();
  const srcDir = join(tmpdir(), "fonts", "fonts", "Open_Sans");
  const root = join(tmpdir(), "pdf-glyph-opensans-only");
  const fontDir = join(root, "fonts");
  mkdirSync(fontDir, { recursive: true });
  mkdirSync(join(root, "cache"), { recursive: true });
  for (const file of ["OpenSans-Regular.ttf", "OpenSans-Bold.ttf", "OpenSans-Italic.ttf"]) {
    const src = join(srcDir, file);
    if (existsSync(src)) copyFileSync(src, join(fontDir, file));
  }
  const conf = join(root, "fonts.conf");
  writeFileSync(
    conf,
    `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>${fontDir}</dir>
  <cachedir>${join(root, "cache")}</cachedir>
</fontconfig>
`,
  );
  return conf;
}

async function renderWithOpenSansOnly(html: string): Promise<Buffer> {
  const chromium = (await import("@sparticuz/chromium")).default;
  const puppeteer = (await import("puppeteer-core")).default;
  chromium.setGraphicsMode = false;
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || (await chromium.executablePath());
  const fontconfig = await openSansOnlyFontconfig();
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--no-sandbox"],
    defaultViewport: { width: 816, height: 1056 },
    executablePath,
    headless: true,
    env: {
      ...process.env,
      FONTCONFIG_FILE: fontconfig,
      FONTCONFIG_PATH: join(tmpdir(), "pdf-glyph-opensans-only"),
    },
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 30000 });
    await page.addStyleTag({ content: pdfFontFaceCss() });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.emulateMediaType("print");
    return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  } finally {
    await browser.close();
  }
}

test("print text keeps IPA letters and never drops uncovered characters to blanks", () => {
  assert.equal(preparePrintText(REGRESSION), REGRESSION);
  assert.equal(preparePrintText("caf\u00E9"), "caf\u00E9");
  const cjk = preparePrintText("A\u4E2DB");
  assert.equal(cjk.includes("\u4E2D"), false);
  assert.equal(cjk.startsWith("A") && cjk.endsWith("B"), true);
  assert.notEqual(cjk, "AB");
  assert.equal(/\s/.test(cjk.slice(1, -1)), false);
});

test("print HTML embeds Noto Sans fallback without changing Letter layout", { timeout: 180_000 }, async () => {
  for (const band of BANDS) {
    const html = buildPrintHtml(withGlyphSample(await buildSampleJob(band)), {});
    assert.match(html, /@font-face\{font-family:'Noto Sans'/);
    assert.match(html, /url\('\/fonts\/NotoSans-Regular\.ttf'\)/);
    assert.equal(html.includes("data:font/ttf;base64,"), false, `${band} print HTML should not inline the font files`);
    assert.ok(html.length < 200_000, `${band} print HTML stayed lean (${html.length} bytes)`);
    assert.match(html, /Noto Sans/);
    assert.ok(html.includes(PRINT_SANS_STACK), `${band} print stack should keep the original families and add Noto Sans`);
    assert.match(html, /unicode-range:U\+0180-024F/);
    assert.match(html, /@page\{size:215\.9mm 279\.4mm;margin:0\}/);
    assert.match(html, /\.sheet\{width:100%;height:279\.4mm;box-sizing:border-box;padding:12mm;overflow:hidden\}/);
    assert.ok(html.includes(REGRESSION), `${band} HTML should keep ${REGRESSION}`);
    assert.equal(html.includes("Miip  v  chi"), false);
  }
});

test("PDF rendering keeps U+0289 and extended Latin on every age band", { timeout: 240_000 }, async () => {
  for (const band of BANDS) {
    const html = buildPrintHtml(withGlyphSample(await buildSampleJob(band)), {});
    const pdf = await renderWithOpenSansOnly(html);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    const text = extractPdfText(pdf);
    assert.ok(
      text.includes(REGRESSION),
      `${band} PDF dropped IPA glyphs from ${REGRESSION}; extracted=${JSON.stringify(text.slice(0, 400))}`,
    );
    assert.equal(text.includes("Miip  v  chi"), false, `${band} PDF turned U+0289 into blank spaces`);
    for (const ch of ["\u00E9", "\u00EF", "\u00F1", "\u00C5", "\u00F6", "\u0153"]) {
      assert.ok(text.includes(ch), `${band} PDF is missing extended Latin ${ch}`);
    }
    assert.equal(pdfPageCount(pdf), 1, `${band} PDF must stay on one US Letter page`);
    const box = pdfMediaBox(pdf);
    assert.ok(box, `${band} PDF is missing a MediaBox`);
    assert.ok(Math.abs(box!.width - LETTER_W) < 1.5, `${band} width ${box!.width} is not Letter`);
    assert.ok(Math.abs(box!.height - LETTER_H) < 1.5, `${band} height ${box!.height} is not Letter`);

    if (existsSync("/opt/cursor/artifacts")) {
      mkdirSync("/opt/cursor/artifacts", { recursive: true });
      writeFileSync(`/opt/cursor/artifacts/glyph-${band}.pdf`, pdf);
    }
  }
});

test("production PDF helper still paints the IPA regression string", { timeout: 120_000 }, async () => {
  const html = buildPrintHtml(withGlyphSample(await buildSampleJob("4-6")), {});
  const pdf = await renderPdfFromHtml(html);
  assert.ok(pdf && pdf.subarray(0, 5).toString() === "%PDF-", "headless Chromium must render the sample PDF in CI");
  const text = extractPdfText(pdf!);
  assert.ok(text.includes(REGRESSION), `production renderer dropped ${REGRESSION}; extracted=${JSON.stringify(text.slice(0, 400))}`);
});
