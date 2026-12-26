/**
 * Client-safe booklet puzzle list and layout helpers.
 * The booklet builder in booklet.ts loads server-only PDF fonts, so the
 * interactive /app/booklet page must import from this module instead.
 */

/** Every puzzle a booklet can hold, with its natural card size ("double" = 2× card, else a 1× card). */
export const PUZZLE_KINDS = [
  { id: "maze", label: "Mazes", big: true },
  { id: "wordfind", label: "Word finds", big: true },
  { id: "dots", label: "Connect the dots", big: true },
  { id: "colorbynumber", label: "Color by number", big: true },
  { id: "crossword", label: "Crosswords", big: true },
  { id: "sudoku", label: "Sudoku", big: false },
  { id: "battleship", label: "Battleship", big: false },
  { id: "logicgrid", label: "Logic grids", big: false },
  { id: "numbercross", label: "Number crosses", big: false },
] as const;

export type PuzzleKind = (typeof PUZZLE_KINDS)[number]["id"];
export const ALL_PUZZLE_KINDS: PuzzleKind[] = PUZZLE_KINDS.map((k) => k.id);
export type BookletKind = PuzzleKind | "mix";
/** full = natural density (2× cards one per sheet, 1× cards two per sheet); half = doubled up (two / four per sheet). */
export type BookletLayout = "full" | "half";

export const BOOKLET_LIMITS = { minPages: 1, maxPages: 60 };

/** Puzzles per sheet for a kind under a layout. */
export function perSheet(kind: PuzzleKind, layout: BookletLayout): 1 | 2 | 4 {
  const big = PUZZLE_KINDS.find((k) => k.id === kind)?.big;
  return ((big ? 1 : 2) * (layout === "half" ? 2 : 1)) as 1 | 2 | 4;
}
