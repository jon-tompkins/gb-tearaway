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

export const PDF_FALLBACK_FAMILY = "Noto Sans";

/**
 * Noto Sans is first so Chromium will consult its unicode-range @font-face.
 * The face only covers IPA / extended Latin, so ordinary text still uses the
 * original monospace or Open Sans families.
 */
export const PRINT_SANS_STACK =
  "'Noto Sans',ui-monospace,'SFMono-Regular',Menlo,Consolas,'Open Sans',monospace";
export const PRINT_SERIF_STACK = "'Noto Sans',Georgia,'Times New Roman',serif";
export const PRINT_MONO_STACK = "'Noto Sans',ui-monospace,Menlo,monospace";

/** Ranges Open Sans (the Sparticuz default) does not paint, but Noto Sans does. */
export const NOTO_FALLBACK_UNICODE_RANGE =
  "U+0180-024F,U+0250-02FF,U+1AB0-1AFF,U+1D00-1DFF,U+1E00-1EFF,U+2C60-2C7F,U+A720-A7FF,U+AB30-AB6F";

const FONT_FILES = [
  { file: "NotoSans-Regular.ttf", weight: 400, style: "normal" },
  { file: "NotoSans-Bold.ttf", weight: 700, style: "normal" },
] as const;

let cachedCss: string | null = null;
let cachedCoverage: Set<number> | null = null;

function fontDirs(): string[] {
  return [join(process.cwd(), "fonts"), join(process.cwd(), "..", "fonts")];
}

export function pdfFontPath(file: string): string | null {
  for (const dir of fontDirs()) {
    const path = join(dir, file);
    if (existsSync(path)) return path;
  }
  return null;
}

function readFont(file: string): Buffer {
  const path = pdfFontPath(file);
  if (!path) throw new Error(`PDF fallback font is missing: fonts/${file}`);
  return readFileSync(path);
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
    const src = pdfFontPath(file);
    if (!src) continue;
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
