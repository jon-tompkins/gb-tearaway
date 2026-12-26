/**
 * Print / PDF fonts.
 *
 * Headless Chromium on Vercel uses @sparticuz/chromium, which ships only Open
 * Sans. Open Sans covers Latin, Greek, and Cyrillic, so IPA and other extended
 * letters (U+0289 ʉ) were dropped to blank gaps in the PDF. Noto Sans is
 * embedded as a fallback so those characters paint, without replacing the
 * Open Sans / monospace faces used for ordinary Latin text.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NOTO_FALLBACK_UNICODE_RANGE } from "./pdfFontStacks";

export {
  NOTO_FALLBACK_UNICODE_RANGE,
  PDF_FALLBACK_FAMILY,
  PRINT_MONO_STACK,
  PRINT_SANS_STACK,
  PRINT_SERIF_STACK,
} from "./pdfFontStacks";

const FONT_FILES = [
  { file: "NotoSans-Regular.ttf", weight: 400, style: "normal" },
  { file: "NotoSans-Bold.ttf", weight: 700, style: "normal" },
] as const;

let cachedCss: string | null = null;
let cachedCoverage: Set<number> | null = null;

function fontPath(file: (typeof FONT_FILES)[number]["file"]): string {
  // Keep the folder literal so Turbopack traces only fonts/, not the whole repo.
  if (file === "NotoSans-Bold.ttf") return join(process.cwd(), "public", "fonts", "NotoSans-Bold.ttf");
  return join(process.cwd(), "public", "fonts", "NotoSans-Regular.ttf");
}

export function pdfFontPath(file: string): string | null {
  if (file !== "NotoSans-Regular.ttf" && file !== "NotoSans-Bold.ttf") return null;
  const path = fontPath(file);
  return existsSync(/*turbopackIgnore: true*/ path) ? path : null;
}

function readFont(file: (typeof FONT_FILES)[number]["file"]): Buffer {
  const path = fontPath(file);
  if (!existsSync(/*turbopackIgnore: true*/ path)) {
    throw new Error(`PDF fallback font is missing: public/fonts/${file}`);
  }
  return readFileSync(/*turbopackIgnore: true*/ path);
}

/** @font-face rules with inlined Noto Sans so setContent() PDFs need no origin. */
export function pdfFontFaceCss(): string {
  if (cachedCss) return cachedCss;
  cachedCss = FONT_FILES.map(({ file, weight, style }) => {
    const b64 = readFont(file).toString("base64");
    return `@font-face{font-family:'Noto Sans';font-style:${style};font-weight:${weight};src:url(data:font/ttf;base64,${b64}) format('truetype');unicode-range:${NOTO_FALLBACK_UNICODE_RANGE};font-display:block}`;
  }).join("\n");
  return cachedCss;
}

/**
 * Copy Noto Sans next to the Open Sans faces @sparticuz/chromium extracts to
 * /tmp/fonts. Fontconfig fallback can then find IPA glyphs even in SVG text
 * that does not name Noto Sans.
 */
export function installPdfFallbackFonts(): void {
  const destDir = join(tmpdir(), "fonts", "fonts", "Noto_Sans");
  mkdirSync(destDir, { recursive: true });
  for (const { file } of FONT_FILES) {
    const src = fontPath(file);
    if (!existsSync(/*turbopackIgnore: true*/ src)) continue;
    copyFileSync(src, join(destDir, file));
  }
}

/** Code points Noto Sans Regular or Bold can paint. */
export function notoSansCoverage(): Set<number> {
  if (cachedCoverage) return cachedCoverage;
  const covered = new Set<number>();
  for (const { file } of FONT_FILES) {
    for (const cp of cmapCodePoints(readFont(file))) covered.add(cp);
  }
  cachedCoverage = covered;
  return covered;
}

export function fontHasGlyph(codePoint: number): boolean {
  if (codePoint <= 0x1f || codePoint === 0x7f) return true;
  if (codePoint >= 0x20 && codePoint <= 0x7e) return true;
  try {
    return notoSansCoverage().has(codePoint);
  } catch {
    return true;
  }
}

/** Minimal TrueType cmap reader (formats 4 and 12) for coverage checks. */
function cmapCodePoints(buf: Buffer): number[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 12) return [];
  const numTables = view.getUint16(4);
  let cmapOff = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = buf.toString("ascii", rec, rec + 4);
    if (tag === "cmap") {
      cmapOff = view.getUint32(rec + 8);
      break;
    }
  }
  if (cmapOff < 0) return [];
  const numSub = view.getUint16(cmapOff + 2);
  let bestOff = -1;
  let bestScore = -1;
  for (let i = 0; i < numSub; i++) {
    const rec = cmapOff + 4 + i * 8;
    const platform = view.getUint16(rec);
    const encoding = view.getUint16(rec + 2);
    const offset = cmapOff + view.getUint32(rec + 4);
    const format = view.getUint16(offset);
    let score = 0;
    if (platform === 3 && encoding === 10 && format === 12) score = 4;
    else if (platform === 0 && format === 12) score = 3;
    else if (platform === 3 && encoding === 1 && format === 4) score = 2;
    else if (format === 4 || format === 12) score = 1;
    if (score > bestScore) {
      bestScore = score;
      bestOff = offset;
    }
  }
  if (bestOff < 0) return [];
  const format = view.getUint16(bestOff);
  if (format === 12) return parseCmap12(view, bestOff);
  if (format === 4) return parseCmap4(view, bestOff);
  return [];
}

function parseCmap4(view: DataView, offset: number): number[] {
  const segCount = view.getUint16(offset + 6) / 2;
  const endOff = offset + 14;
  const startOff = endOff + 2 + segCount * 2;
  const deltaOff = startOff + segCount * 2;
  const rangeOff = deltaOff + segCount * 2;
  const out: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const end = view.getUint16(endOff + i * 2);
    const start = view.getUint16(startOff + i * 2);
    const delta = view.getInt16(deltaOff + i * 2);
    const range = view.getUint16(rangeOff + i * 2);
    if (start === 0xffff) continue;
    for (let cp = start; cp <= end; cp++) {
      let glyph = 0;
      if (range === 0) {
        glyph = (cp + delta) & 0xffff;
      } else {
        const idx = rangeOff + i * 2 + range + (cp - start) * 2;
        glyph = view.getUint16(idx);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) out.push(cp);
    }
  }
  return out;
}

function parseCmap12(view: DataView, offset: number): number[] {
  const nGroups = view.getUint32(offset + 12);
  const out: number[] = [];
  for (let i = 0; i < nGroups; i++) {
    const rec = offset + 16 + i * 12;
    const start = view.getUint32(rec);
    const end = view.getUint32(rec + 4);
    const startGlyph = view.getUint32(rec + 8);
    for (let cp = start; cp <= end; cp++) {
      if (startGlyph + (cp - start) !== 0) out.push(cp);
    }
  }
  return out;
}
