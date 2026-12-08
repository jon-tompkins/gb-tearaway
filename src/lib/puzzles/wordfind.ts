import type { AgeBand, WordFindData } from "../types";
import { mulberry32, pick, shuffle } from "../rng";
import { wordFindConfigForDifficulty, bandFromDifficulty } from "../difficulty";
import { WORDFIND_46 } from "../content/bank/wordfind-46";
import { WORDFIND_79 } from "../content/bank/wordfind-79";
import { WORDFIND_1012 } from "../content/bank/wordfind-1012";

/** ~170 themed word lists (e.g. "Ocean Life"); one theme per puzzle. */
export const WORDFIND_THEMES: { theme: string; bands: AgeBand[]; words: string[] }[] = [
  ...WORDFIND_46,
  ...WORDFIND_79,
  ...WORDFIND_1012,
];

export const WORDS_46 = ["CAT", "SUN", "HAT", "DOG", "BUG", "MAP", "CUP", "BEE", "OWL", "PIG", "BAT", "EGG"];
export const WORDS_79 = ["STAR", "FROG", "CAKE", "MOON", "BIRD", "SHIP", "TREE", "RAIN", "BOOK", "FISH", "KITE", "LEAF"];
export const WORDS_1012 = ["COMET", "ROBOT", "RIVER", "CLOUD", "BRAVE", "QUEST", "SPARK", "OCEAN", "PIANO", "MAPLE", "SOLAR", "PIXEL"];

function poolFor(band: AgeBand): string[] {
  if (band === "4-6") return WORDS_46;
  if (band === "7-9") return WORDS_79;
  return WORDS_1012;
}

function sizeFor(band: AgeBand): { cols: number; rows: number; count: number } {
  if (band === "4-6") return { cols: 6, rows: 6, count: 4 };
  if (band === "7-9") return { cols: 7, rows: 7, count: 5 };
  return { cols: 8, rows: 8, count: 5 };
}

/**
 * Random filler letters can spell rude words (a 1,500-grid sample found
 * ASS/SEX/FAG/… hundreds of times). Re-roll filler cells (never placed-word
 * cells) until no denylisted string reads in any of the 8 directions.
 * Deterministic: only consumes the seeded rng.
 */
const FILLER_DENY = [
  "ASS", "SEX", "FAG", "CUM", "NIG", "TIT", "FUK", "FUC", "FUCK", "SHIT", "DAMN", "RAPE", "NAZI",
  "DICK", "COCK", "CUNT", "PISS", "PORN", "SLUT", "WHORE", "BITCH", "BOOB", "KILL",
];
const ALL_DIRS: [number, number][] = [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]];

function scrubFiller(filled: string[][], placedGrid: (string | null)[][], rng: () => number): void {
  const rows = filled.length;
  const cols = filled[0]?.length ?? 0;
  for (let pass = 0; pass < 50; pass++) {
    let changed = false;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (const [dr, dc] of ALL_DIRS) {
          for (const bad of FILLER_DENY) {
            const cells: [number, number][] = [];
            let hit = true;
            for (let i = 0; i < bad.length; i++) {
              const rr = r + dr * i, cc = c + dc * i;
              if (rr < 0 || cc < 0 || rr >= rows || cc >= cols || filled[rr][cc] !== bad[i]) { hit = false; break; }
              cells.push([rr, cc]);
            }
            if (!hit) continue;
            const free = cells.filter(([rr, cc]) => placedGrid[rr][cc] == null);
            if (!free.length) continue; // spelled entirely by real words; nothing to change
            const [fr, fc] = free[Math.floor(rng() * free.length)];
            filled[fr][fc] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(rng() * 26) % 26]!;
            changed = true;
          }
        }
      }
    }
    if (!changed) return;
  }
}

function canPlace(grid: (string | null)[][], word: string, r: number, c: number, dr: number, dc: number): boolean {
  const rows = grid.length;
  const cols = grid[0].length;
  for (let i = 0; i < word.length; i++) {
    const rr = r + dr * i;
    const cc = c + dc * i;
    if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) return false;
    const ch = grid[rr][cc];
    if (ch && ch !== word[i]) return false;
  }
  return true;
}

function place(grid: (string | null)[][], word: string, r: number, c: number, dr: number, dc: number) {
  for (let i = 0; i < word.length; i++) {
    grid[r + dr * i][c + dc * i] = word[i];
  }
}

export function generateWordFind(seed: number, band: AgeBand, difficulty?: number): WordFindData {
  const rng = mulberry32(seed);
  const cfg = difficulty != null ? wordFindConfigForDifficulty(difficulty) : null;
  const { cols, rows, count } = cfg ?? sizeFor(band);
  const poolBand = difficulty != null ? bandFromDifficulty(difficulty) : band;
  // Direction set widens with difficulty: forwards → diagonals → backwards.
  const dirSet: [number, number][] = [
    [0, 1],
    [1, 0],
  ];
  if (!cfg || cfg.diagonals) dirSet.push([1, 1], [-1, 1]);
  if (!cfg || cfg.backwards) {
    dirSet.push([0, -1], [-1, 0]);
    if (!cfg || cfg.diagonals) dirSet.push([1, -1], [-1, -1]);
  }
  const DIRS = dirSet;
  // Pick today's theme, then hide words from it that fit the grid. The small
  // fixed lists only top up a theme that runs short of placeable words.
  const maxLen = Math.min(cols, rows);
  const themes = WORDFIND_THEMES.filter((t) => t.bands.includes(poolBand));
  const theme = themes.length ? pick(rng, themes) : null;
  const themed = theme ? shuffle(rng, theme.words.filter((w) => w.length <= maxLen)) : [];
  const candidates =
    themed.length >= count ? themed : [...themed, ...shuffle(rng, poolFor(poolBand)).filter((w) => !themed.includes(w))];
  const grid: (string | null)[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
  const placed: string[] = [];
  const placements: NonNullable<WordFindData["placements"]> = [];

  for (const word of candidates) {
    if (placed.length >= count) break;
    const dirs = shuffle(rng, DIRS);
    let ok = false;
    for (let attempt = 0; attempt < 40 && !ok; attempt++) {
      const dir = dirs[attempt % dirs.length];
      const r = Math.floor(rng() * rows);
      const c = Math.floor(rng() * cols);
      if (!canPlace(grid, word, r, c, dir[0], dir[1])) continue;
      place(grid, word, r, c, dir[0], dir[1]);
      placed.push(word);
      placements.push({ word, r, c, dr: dir[0], dc: dir[1] });
      ok = true;
    }
  }

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const filled: string[][] = grid.map((row) =>
    row.map((ch) => ch ?? alphabet[Math.floor(rng() * 26) % 26]!),
  );
  scrubFiller(filled, grid, rng);

  if (placed.length === 0) {
    placed.push(pick(rng, poolFor(poolBand)));
  }

  return { cols, rows, grid: filled, words: placed, placements, theme: themed.length >= count ? theme?.theme : undefined };
}

export function wordFindToSvg(
  data: WordFindData,
  maxWidth = 340,
  opts: { maxCell?: number; showAnswers?: boolean } = {},
): string {
  const { cols, rows, grid } = data;
  const cell = Math.min(opts.maxCell ?? 28, Math.floor(maxWidth / cols));
  const pad = 4;
  const w = cols * cell + pad * 2;
  const h = rows * cell + pad * 2;
  const font = Math.max(10, Math.floor(cell * 0.55));
  const cells: string[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * cell;
      const y = pad + r * cell;
      cells.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="none" stroke="#1c1915" stroke-width="1"/>`,
      );
      cells.push(
        `<text x="${x + cell / 2}" y="${y + cell / 2 + font * 0.35}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="${font}" font-weight="700" fill="#1c1915">${grid[r][c]}</text>`,
      );
    }
  }
  if (opts.showAnswers) {
    for (const p of data.placements ?? []) {
      const x1 = pad + p.c * cell + cell / 2;
      const y1 = pad + p.r * cell + cell / 2;
      const x2 = pad + (p.c + p.dc * (p.word.length - 1)) * cell + cell / 2;
      const y2 = pad + (p.r + p.dr * (p.word.length - 1)) * cell + cell / 2;
      cells.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c45c26" stroke-width="${cell * 0.55}" stroke-linecap="round" opacity="0.35"/>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Word find puzzle">${cells.join("")}</svg>`;
}
