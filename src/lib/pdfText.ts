/**
 * Defense-in-depth for PDF text: keep characters the embedded fallback font
 * can paint, otherwise transliterate or replace them so they never vanish
 * into blank gaps.
 */
import { fontHasGlyph } from "./pdfFonts";

const EXPLICIT: Record<string, string> = {
  "\u00A0": " ",
  "\u2010": "-",
  "\u2011": "-",
  "\u2012": "-",
  "\u2013": "-",
  "\u2014": "-",
  "\u2015": "-",
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u2026": "...",
  "\u2212": "-",
  "\u00D7": "x",
  "\u00F7": "/",
};

function covered(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (!fontHasGlyph(cp)) return false;
  }
  return text.length > 0;
}

function transliterateChar(ch: string): string {
  const mapped = EXPLICIT[ch];
  if (mapped && covered(mapped)) return mapped;
  const stripped = ch.normalize("NFKD").replace(/\p{M}+/gu, "");
  if (stripped && stripped !== ch && covered(stripped)) return stripped;
  if (stripped && covered(stripped)) return stripped;
  return "?";
}

/** NFC, then keep, transliterate, or visibly replace each character. */
export function preparePrintText(input: string): string {
  const text = String(input ?? "").normalize("NFC");
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d || fontHasGlyph(cp)) {
      out += ch;
      continue;
    }
    out += transliterateChar(ch);
  }
  return out;
}
