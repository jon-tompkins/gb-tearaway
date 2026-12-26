/**
 * Client-safe print font stacks. Font file loading lives in pdfFonts.ts so
 * browser bundles never import node:fs.
 */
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

/**
 * Lean @font-face rules for browser print. The files live in /public/fonts so
 * the print HTML stays small; Chromium PDF rendering injects the same faces
 * from disk when those URLs are not available (setContent).
 */
export function pdfFontFaceUrlCss(): string {
  return [
    `@font-face{font-family:'Noto Sans';font-style:normal;font-weight:400;src:url('/fonts/NotoSans-Regular.ttf') format('truetype');unicode-range:${NOTO_FALLBACK_UNICODE_RANGE};font-display:block}`,
    `@font-face{font-family:'Noto Sans';font-style:normal;font-weight:700;src:url('/fonts/NotoSans-Bold.ttf') format('truetype');unicode-range:${NOTO_FALLBACK_UNICODE_RANGE};font-display:block}`,
  ].join("\n");
}
