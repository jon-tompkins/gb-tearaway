import type { PrintJob, StripSection, WeatherDay, WeatherSnapshot } from "./types";
import { mazeToSvg } from "./puzzles/maze";
import { sudokuToSvg } from "./puzzles/sudoku";
import { wordFindToSvg } from "./puzzles/wordfind";
import { dotsToSvg } from "./puzzles/dots";
import { colorByNumberToSvg } from "./puzzles/colorbynumber";
import { battleshipToSvg } from "./puzzles/battleship";
import { crosswordToSvg, type CrosswordData } from "./puzzles/crossword";
import { preparePrintText } from "./pdfText";

function esc(s: string): string {
  return preparePrintText(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type IconType = "sun" | "partly" | "cloud" | "rain" | "snow" | "thunder" | "fog";
function wxIconType(code: number): IconType {
  if (code === 0 || code === 1) return "sun";
  if (code === 2) return "partly";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return "cloud";
}
function condName(code: number): string {
  return {
    sun: "Clear",
    partly: "Partly cloudy",
    cloud: "Cloudy",
    rain: "Rain",
    snow: "Snow",
    thunder: "Storms",
    fog: "Fog",
  }[wxIconType(code)];
}
/** Monochrome inline SVG weather glyph (thermal-friendly, black on white). */
function weatherIcon(code: number, px: number): string {
  const t = wxIconType(code);
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle">`;
  const rays =
    '<line x1="12" y1="1.5" x2="12" y2="3.6"/><line x1="12" y1="20.4" x2="12" y2="22.5"/><line x1="1.5" y1="12" x2="3.6" y2="12"/><line x1="20.4" y1="12" x2="22.5" y2="12"/><line x1="4.6" y1="4.6" x2="6.1" y2="6.1"/><line x1="17.9" y1="17.9" x2="19.4" y2="19.4"/><line x1="4.6" y1="19.4" x2="6.1" y2="17.9"/><line x1="17.9" y1="6.1" x2="19.4" y2="4.6"/>';
  const cloud = (dy = 0) =>
    `<path d="M6 ${17 + dy} h10 a3.1 3.1 0 0 0 .3 -6.2 A4.6 4.6 0 0 0 7.2 ${9.6 + dy} A3.4 3.4 0 0 0 6 ${17 + dy} z"/>`;
  if (t === "sun") return `${open}<circle cx="12" cy="12" r="4"/>${rays}</svg>`;
  if (t === "partly")
    return `${open}<circle cx="8" cy="8" r="2.8"/><line x1="8" y1="2.8" x2="8" y2="4.1"/><line x1="2.8" y1="8" x2="4.1" y2="8"/><line x1="12" y1="4" x2="11" y2="5"/>${cloud(1)}</svg>`;
  if (t === "cloud") return `${open}${cloud()}</svg>`;
  if (t === "rain")
    return `${open}${cloud(-1.5)}<line x1="8.5" y1="18" x2="7.5" y2="21"/><line x1="12" y1="18" x2="11" y2="21"/><line x1="15.5" y1="18" x2="14.5" y2="21"/></svg>`;
  if (t === "snow")
    return `${open}${cloud(-1.5)}<circle cx="8.5" cy="20" r=".7" fill="#000"/><circle cx="12" cy="20.6" r=".7" fill="#000"/><circle cx="15.5" cy="20" r=".7" fill="#000"/></svg>`;
  if (t === "thunder")
    return `${open}${cloud(-1.5)}<polyline points="12,17.5 10,20.5 12.4,20.5 10.6,23.5"/></svg>`;
  return `${open}${cloud(-2)}<line x1="6" y1="19" x2="16" y2="19"/><line x1="7.5" y1="21.5" x2="14.5" y2="21.5"/></svg>`;
}
/** Rich weather block: current + morning/afternoon/evening + 7-day, all mono. */
export function weatherHtml(w: WeatherSnapshot, opts: { compact?: boolean } = {}): string {
  const code = w.code ?? 1;
  const now = w.tempF != null ? `${w.tempF}°` : "—";
  let h = `<div style="width:100%;font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;color:#000">`;
  const hiLo =
    w.highF != null && w.lowF != null
      ? `<br><span style="font-size:7.5pt">H ${w.highF}° · L ${w.lowF}°</span>`
      : "";
  // temp with precip% beside it (M/A/E)
  const tempPct = (p: { tempF: number | null; precip?: number | null }) =>
    `${p.tempF != null ? `${p.tempF}°` : "—"}${
      p.precip != null ? ` <span style="font-weight:400">${p.precip}%</span>` : ""
    }`;
  // one day column: [Day + icon] on one line, then [precip%/Low/High]
  const dayCol = (d: WeatherDay, iconPx: number, fs: number) =>
    `<div style="flex:1;text-align:center">
      <div style="display:flex;align-items:center;justify-content:center;gap:2px;font-size:${fs}pt;font-weight:700;white-space:nowrap">
        <span style="text-transform:uppercase">${esc(d.day)}</span>${weatherIcon(d.code, iconPx)}${
          d.precip != null ? `<span>${d.precip}%</span>` : ""
        }</div>
      <div style="font-size:${fs}pt;font-weight:700;white-space:nowrap;margin-top:.4mm">${
        d.lo != null ? d.lo : "—"
      }°/${d.hi != null ? d.hi : "—"}°</div>
    </div>`;

  // Morning/Afternoon/Evening mini-forecast (M / A / E) for the compact header.
  const periodsMini = w.periods?.length
    ? `<div style="display:flex;gap:6px;flex-shrink:0">${w.periods
        .map(
          (p) => `<div style="text-align:center">
        <div style="font-size:6pt;font-weight:700;text-transform:uppercase">${esc(p.label.charAt(0))}</div>
        <div style="line-height:0;margin:1px 0">${weatherIcon(p.code, 15)}</div>
        <div style="font-size:7.5pt;font-weight:700">${tempPct(p)}</div>
      </div>`,
        )
        .join("")}</div>`
    : "";
  // Compact (half card): today (with M/A/E to the right) + the 7-day strip.
  if (opts.compact) {
    h += `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:1mm">
      <div style="display:flex;align-items:center;gap:7px">
        ${weatherIcon(code, 28)}
        <span style="font-size:16pt;font-weight:700;line-height:1">${now}</span>
        <span style="font-size:8.5pt;line-height:1.15">${esc(w.label)}<br>${esc(condName(code))}${hiLo}</span>
      </div>
      ${periodsMini}
    </div>`;
    if (w.daily?.length) {
      h += `<div style="display:flex;gap:2px;border-top:1px solid #000;padding-top:1.2mm;margin-top:0.5mm">${w.daily
        .map((d) => dayCol(d, 10, 5.5))
        .join("")}</div>`;
    }
    h += `</div>`;
    return h;
  }
  // Full (double card): big header, then periods row, then the 7-day strip.
  h += `<div style="display:flex;align-items:center;gap:7px;margin-bottom:2mm">
    ${weatherIcon(code, 34)}
    <span style="font-size:19pt;font-weight:700;line-height:1">${now}</span>
    <span style="font-size:8.5pt;line-height:1.15">${esc(w.label)}<br>${esc(condName(code))}</span>
  </div>`;
  if (w.periods?.length) {
    h += `<div style="display:flex;gap:4px;margin-bottom:2mm">${w.periods
      .map(
        (p) => `<div style="flex:1;text-align:center">
        <div style="font-size:6.5pt;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${esc(p.label)}</div>
        <div style="line-height:0;margin:1px 0">${weatherIcon(p.code, 18)}</div>
        <div style="font-size:8.5pt;font-weight:700">${tempPct(p)}</div>
      </div>`,
      )
      .join("")}</div>`;
  }
  if (w.daily?.length) {
    h += `<div style="display:flex;gap:2px;border-top:1px solid #000;padding-top:1.5mm">${w.daily
      .map((d) => dayCol(d, 12, 6))
      .join("")}</div>`;
  }
  h += `</div>`;
  return h;
}

/** Crossword card budget (mm): a square-ish grid box, and what's left for clues. Letter column ≈ 90mm wide. */
const CROSSWORD_LAYOUT_MM: Record<"half" | "full" | "double", { gridMm: number; clueMm: { w: number; h: number } }> = {
  double: { gridMm: 50, clueMm: { w: 90, h: 46 } },
  full: { gridMm: 24, clueMm: { w: 90, h: 20 } },
  half: { gridMm: 12, clueMm: { w: 90, h: 6 } },
};
const CLUE_GAP_MM = 3;
const CLUE_LINE = 1.2;
const PT_MM = 0.3528;

/**
 * Largest clue font (6.5–11pt) at which both clue columns fit the budget:
 * monospace ≈ 0.6em per character, clues wrap within half the width, each clue
 * has a small gap after it, plus the "Across"/"Down" heading line.
 */
function crosswordClueFontPt(cw: CrosswordData, box: { w: number; h: number }): number {
  const colW = (box.w - CLUE_GAP_MM) / 2;
  const columnHeight = (dir: "across" | "down", f: number) => {
    const perLine = Math.max(8, Math.floor(colW / (0.6 * f * PT_MM)));
    const lineMm = f * CLUE_LINE * PT_MM;
    let lines = 1.3; // heading + its gap
    for (const w of cw.words.filter((x) => x.dir === dir)) {
      const text = `${w.num} ${w.clue} (${w.word.length})`;
      lines += Math.ceil(text.length / perLine) + 0.35;
    }
    return lines * lineMm;
  };
  for (let f = 8.5; f >= 6; f -= 0.25) {
    if (Math.max(columnHeight("across", f), columnHeight("down", f)) <= box.h) return f;
  }
  return 6;
}

export function sectionHtml(section: StripSection): string {
  if (section.kind === "header") {
    return `<header class="hdr">
      <div class="mast">${esc(section.lines[0] ?? "Back of the Box")}</div>
      <div class="for">${esc(section.lines[1] ?? "")}</div>
      <div class="meta">${esc(section.lines[2] ?? "")}</div>
      <div class="meta dim">${esc(section.lines[3] ?? "")}</div>
    </header>`;
  }
  if (section.kind === "footer") {
    return `<footer class="ftr">
      <div class="perf"></div>
      <div class="tear">TEAR HERE</div>
      <p class="closer">${esc(section.lines[1] ?? "")}</p>
      <p class="brand">${esc(section.lines[2] ?? "")}</p>
    </footer>`;
  }

  if (section.news?.length) {
    const sizeClass = section.size ? ` size-${section.size}` : "";
    const items = section.news
      .map((i) => {
        const paras = i.blurb.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
        const dateline = i.location
          ? `<span style="font-weight:700;text-transform:uppercase;letter-spacing:.02em">${esc(i.location)}</span> — `
          : "";
        const body = paras
          .map((p, n) => `<p style="font-size:1em;line-height:inherit;margin:${n ? ".9mm" : "0"} 0 0">${n === 0 ? dateline : ""}${esc(p)}</p>`)
          .join("");
        return `<div class="nstory"><div style="font-weight:700;font-size:1.15em;line-height:1.15;margin-bottom:.6mm">${esc(
          i.headline,
        )}</div><div class="nbody" style="line-height:1.28">${body}</div></div>`;
      })
      .join("");
    // Stretch stories to fill the card — 3 in a 4-slot card spread out instead
    // of leaving a gap at the bottom.
    const sampleNote = section.lines[0]
      ? `<p class="nsample-note" style="margin:0 0 1.2mm;font-size:6.4pt;line-height:1.25;opacity:.72;flex:0 0 auto">${esc(section.lines[0])}</p>`
      : "";
    return `<section class="sec${sizeClass} mod-${section.moduleId}">
    <h3>${esc(section.title)}</h3>
    ${sampleNote}
    <div class="nfit" style="flex:1;min-height:0;overflow:hidden;font-size:7.4pt;display:flex;flex-direction:column;justify-content:space-between;gap:1.6mm">${items}</div>
  </section>`;
  }

  if (section.kind === "weather" && section.weather?.periods) {
    const sizeClass = section.size ? ` size-${section.size}` : "";
    return `<section class="sec${sizeClass}">
    <h3>${esc(section.title)}</h3>
    ${weatherHtml(section.weather, { compact: section.size === "half" })}
  </section>`;
  }

  // Crossword: the grid in a square box on top, then Across / Down clue columns.
  // Sizes here are a fallback; the print page's fit script (printHtml) measures
  // the real card and fills it (small clues, grid takes the rest).
  if (section.kind === "crossword" && section.crossword) {
    const cw = section.crossword;
    const sizeClass = section.size ? ` size-${section.size}` : "";
    const { gridMm, clueMm } = CROSSWORD_LAYOUT_MM[section.size ?? "double"];
    const fontPt = crosswordClueFontPt(cw, clueMm);
    const clueList = (dir: "across" | "down") =>
      cw.words
        .filter((w) => w.dir === dir)
        .map((w) => `<div style="margin:0 0 .35em"><b>${w.num}</b>&nbsp;${esc(w.clue)} <span style="color:#555">(${w.word.length})</span></div>`)
        .join("");
    const head = `font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.3em`;
    return `<section class="sec${sizeClass} mod-${section.moduleId}">
    <h3>${esc(section.title)}</h3>
    <div class="cw-grid" style="height:${gridMm}mm;display:flex;align-items:center;justify-content:center;margin-top:1mm">${crosswordToSvg(cw).replace(
      "<svg ",
      '<svg style="height:100%;width:auto;max-width:100%" ',
    )}</div>
    <div class="cw-clues" style="display:grid;grid-template-columns:1fr 1fr;gap:${CLUE_GAP_MM}mm;font-size:${fontPt}pt;line-height:${CLUE_LINE};margin-top:2mm">
      <div><div style="${head}">Across</div>${clueList("across")}</div>
      <div><div style="${head}">Down</div>${clueList("down")}</div>
    </div>
  </section>`;
  }

  // Word Find: no "N×N · circle each word" line (it's understood). 1× card puts
  // the word list beside the grid so the grid can be bigger; 2× keeps the words
  // on top.
  if (section.kind === "wordfind" && section.wordfind) {
    const wf = section.wordfind;
    const sizeClass = section.size ? ` size-${section.size}` : "";
    const side = section.size !== "double";
    const grid = `<div class="fig">${section.svg || wordFindToSvg(wf)}</div>`;
    const words = side
      ? `<div class="wf-words"${wf.words.length > 8 ? ' style="font-size:8pt;line-height:1.35"' : ""}>${wf.words.map((w) => `<div>${esc(w)}</div>`).join("")}</div>`
      : `<p class="wf-top">${wf.words.map(esc).join(" · ")}</p>`;
    return `<section class="sec grow${sizeClass} mod-${section.moduleId}">
    <h3>${esc(section.title)}</h3>
    <div class="wf-body${side ? " wf-side" : ""}">${side ? grid + words : words + grid}</div>
  </section>`;
  }

  const svg =
    section.svg ||
    (section.kind === "maze" && section.maze
      ? mazeToSvg(section.maze, { showPath: false })
      : section.kind === "sudoku" && section.sudoku
        ? sudokuToSvg(section.sudoku, { showSolution: false })
        : section.kind === "wordfind" && section.wordfind
          ? wordFindToSvg(section.wordfind)
          : section.kind === "colorbynumber" && section.colorbynumber
            ? colorByNumberToSvg(section.colorbynumber)
          : section.kind === "dots" && section.dots
            ? dotsToSvg(section.dots)
            : section.kind === "battleship" && section.battleship
              ? battleshipToSvg(section.battleship, { showSolution: false })
              : "");

  const pStyle = section.fontPt ? ` style="font-size:${section.fontPt}pt;line-height:1.15;margin:0"` : "";
  const lines = section.lines
    .map((l) =>
      // Poems: blank lines are stanza breaks → a small gap, not a full line.
      section.fontPt && l.trim() === ""
        ? `<div style="height:${(section.fontPt * 0.4).toFixed(1)}pt"></div>`
        : `<p${pStyle}>${esc(l)}</p>`,
    )
    .join("");
  const sizeClass = section.size ? ` size-${section.size}` : "";
  // Figure cards (maze/sudoku/etc.) grow to fill the column's leftover space so
  // there's no wasted gap; text cards stay at their natural height.
  const growClass = svg ? " grow" : "";
  // A tall maze fills its card; a square one (1× card) keeps its shape. The
  // number grid stays small (~half a maze).
  const squareMaze = section.kind === "maze" && section.maze && section.maze.cols === section.maze.rows;
  const figClass =
    section.kind === "maze"
      ? squareMaze ? "fig fig-square" : "fig fig-fill"
      : section.kind === "sudoku" ? "fig fig-small" : "fig";
  // Geography: the outline stays the puzzle; a small locator map beside it
  // shows where it is (target filled black, named region underneath).
  if (svg && section.locator) {
    return `<section class="sec grow${sizeClass} mod-${section.moduleId}">
    <h3>${esc(section.title)}</h3>
    ${lines}
    <div class="geo-row"><div class="fig">${svg}</div><div class="geo-loc">${section.locator}</div></div>
  </section>`;
  }
  return `<section class="sec${growClass}${sizeClass} mod-${section.moduleId}">
    <h3>${esc(section.title)}</h3>
    ${lines}
    ${svg ? `<div class="${figClass}">${squareMaze ? svg.replace(' preserveAspectRatio="none"', "") : svg}</div>` : ""}
  </section>`;
}

/** Pure HTML/SVG preview — no react-dom/server. */
export function buildPreviewHtml(job: PrintJob): string {
  // Always the Letter layout; a legacy paperSize value is ignored.
  const width = Math.min(job.widthPx || 612, 612);
  const header = job.sections.find((s) => s.kind === "header");
  const footer = job.sections.find((s) => s.kind === "footer");
  const body = job.sections.filter((s) => s.kind !== "header" && s.kind !== "footer");

  const bodyHtml = `<div class="cols">${body.map(sectionHtml).join("\n")}</div>`;

  const html = [
    header ? sectionHtml(header) : "",
    bodyHtml,
    footer ? sectionHtml(footer) : "",
  ].join("\n");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
  body{margin:0;background:#f4eee3;color:#1c1915;font-family:ui-monospace,Menlo,monospace}
  .strip{width:${width}px;margin:0 auto;background:#f7f1e3;padding:14px 14px 18px;box-sizing:border-box;border:1px solid rgba(28,25,21,.12);min-height:792px}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px}
  .mast{font-family:Georgia,serif;font-weight:700;font-size:22px;text-align:center;letter-spacing:-.02em}
  .for{text-align:center;font-size:12px;font-weight:700;letter-spacing:.14em;margin-top:6px}
  .meta{text-align:center;font-size:10px;letter-spacing:.04em;text-transform:uppercase;margin-top:2px}
  .dim{opacity:.7}
  .hdr{border-bottom:3px double #cfc4b0;padding-bottom:8px;margin-bottom:8px}
  .sec{border-bottom:1px dashed #cfc4b0;padding:10px 0}
  .sec h3{margin:0 0 6px;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#c45c26}
  .sec p{margin:0 0 4px;font-size:13px;line-height:1.35}
  .fig{margin-top:8px;text-align:center}
  .fig svg{max-width:100%;height:auto}
  .geo-row{display:flex;gap:10px;align-items:center}
  .geo-row .fig{flex:1;min-width:0}
  .geo-loc{flex:0 0 42%;margin-top:8px;text-align:center}
  .geo-loc svg{width:100%;height:auto;max-height:150px}
  .geo-cap{font-size:8px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;margin-top:3px}
  .ftr{text-align:center;padding-top:8px;grid-column:1/-1}
  .perf{border-top:2px dashed #cfc4b0;margin:0 10% 8px}
  .tear{font-size:11px;font-weight:700;letter-spacing:.24em;color:#c45c26}
  .closer{font-size:11px;opacity:.8;margin:8px 0 4px}
  .brand{font-size:9px;letter-spacing:.16em;text-transform:uppercase;opacity:.55}
</style></head><body><div class="strip">${html}</div></body></html>`;
}
