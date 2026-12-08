import type { CrosswordData } from "./puzzles/crossword";
export type AgeBand = "4-6" | "7-9" | "10-12";

export type ModuleId =
  | "word"
  | "fact"
  | "records"
  | "tonguetwister"
  | "animal"
  | "planes"
  | "dinosaurs"
  | "logicgrid"
  | "cryptogram"
  | "numbercross"
  | "maze"
  | "sudoku"
  | "battleship"
  | "usstate"
  | "country_eu"
  | "country_af"
  | "country_asia_oce"
  | "country_americas"
  | "country_all"
  | "history"
  | "weather"
  | "stocks"
  | "sports"
  | "sportsnews"
  | "calendar"
  | "joke"
  | "quote"
  | "riddle"
  | "sequence"
  | "crossword"
  | "scramble"
  | "spanish"
  | "poem"
  | "wordfind"
  | "dots"
  | "colorbynumber"
  | "news_world"
  | "news_national"
  | "news_city"
  | "news_tech"
  | "news_gamer";

/**
 * Paper / slot template.
 * - strip58: 58mm thermal strip → 4 fixed slots
 * - letter: US Letter / N80 roll → 7 fixed slots
 * Legacy paperWidth ("58mm"|"80mm") is migrated to strip58 on read.
 */
export type PaperSize = "strip58" | "letter";

/** @deprecated Use PaperSize. Kept for migrating old store.json. */
export type PaperWidth = "58mm" | "80mm";

export type SlotMode = "single" | "in_order" | "random";

/**
 * How a finished dispatch reaches the parent.
 * Only "email" is wired for now (defaults to the account-holder email);
 * "print" (local thermal) and "sms" are reserved for later.
 */
export type DeliveryMethod = "email" | "app" | "print" | "sms";

export const DELIVERY_METHODS: { id: DeliveryMethod; label: string; blurb: string; enabled: boolean }[] = [
  { id: "email", label: "Email", blurb: "Sent to the account-holder inbox each morning.", enabled: true },
  { id: "app", label: "In the app", blurb: "Ready on your dashboard each morning to print — no email.", enabled: true },
  { id: "sms", label: "Text message", blurb: "A link by SMS.", enabled: false },
];

/** Relative footprint of a card on the page: half a cell, one cell, or two. */
export type SlotSize = "half" | "full" | "double";

/** Card footprint in ½-units: half=1, full=2, double=4. */
export function slotSizeUnits(size?: SlotSize): number {
  return size === "double" ? 4 : size === "half" ? 1 : 2;
}

/**
 * A single print column holds 8 ½-units — i.e. 4 full cards, 8 half cards,
 * or 2 double cards. The editor won't let a column exceed this.
 */
export const COLUMN_CAPACITY_UNITS = 8;

/** Strip is one column; Letter prints two. */
export function columnCountForPaper(paper: PaperSize): number {
  return paper === "letter" ? 2 : 1;
}

/** One fixed strip position. May hold multiple modules with a pick mode. */
export interface ModuleSlot {
  id: string;
  moduleIds: ModuleId[];
  mode: SlotMode;
  /** Index into moduleIds for in_order; advanced after generate/print. */
  cursor?: number;
  /** Card footprint. Defaults to "full". */
  size?: SlotSize;
  /** Print column (Letter = 0|1; strip is always 0). Defaults to 0. */
  column?: number;
  /** Per-module difficulty 1–20 (for maze/sudoku/wordfind/dots), keyed by ModuleId. */
  moduleDifficulty?: Partial<Record<ModuleId, number>>;
  /** @deprecated Per-card difficulty. Migrated into `moduleDifficulty`. */
  difficulty?: number;
}

export const PAPER_SLOT_COUNTS: Record<PaperSize, number> = {
  strip58: 8,
  letter: 8,
};

export const PAPER_SIZE_META: {
  id: PaperSize;
  label: string;
  blurb: string;
  slots: number;
}[] = [
  {
    id: "strip58",
    label: "58mm strip",
    blurb: "58mm thermal strip · stacked column",
    slots: 8,
  },
  {
    id: "letter",
    label: "US Letter (8.5×11)",
    blurb: "Home printer page · 12 slots",
    slots: 8,
  },
];

export type ModuleCategoryId =
  | "play"
  | "words"
  | "facts"
  | "news"
  | "today";

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
}

export type DispatchStatus = "active" | "inactive";
export const isKidActive = (k: { status?: DispatchStatus }) => k.status !== "inactive";

export interface KidProfile {
  id: string;
  name: string;
  ageBand: AgeBand;
  timezone: string;
  /** Inactive dispatches are saved but never delivered. Missing = active (pre-existing dispatches). */
  status?: DispatchStatus;
  /** Delivery time — when the morning dispatch goes out (HH:MM, 24h). */
  printTime: string;
  /** How the dispatch is delivered. Defaults to email. */
  deliveryMethod: DeliveryMethod;
  /** Address for email delivery — defaults to the account-holder email. */
  deliveryEmail?: string;
  /**
   * A requested delivery address awaiting confirmation via the emailed link.
   * Never mailed by the cron; promoted to `deliveryEmail` once confirmed.
   */
  pendingDeliveryEmail?: string;
  /** Last date (YYYY-MM-DD) a delivery email went out — dedupes the cron. */
  lastEmailedDate?: string;
  /** Per-kid paper template (controls slot count). */
  paperSize: PaperSize;
  /** Fixed slots for the chosen paper size. */
  slots: ModuleSlot[];
  /**
   * Legacy flat list — kept in sync as the unique pool across slots.
   * Prefer `slots` + resolveActiveModules for generate/print.
   */
  modules: ModuleId[];
  /** The palette the user has chosen to have available. Cards can only pull from this. */
  accessModules: ModuleId[];
  watchlist: string[];
  /** Favorite sports teams (names) — shared by Sports Scores + Team News. */
  sportsTeams?: string[];
  events: CalendarEvent[];
  /**
   * Google Calendar id the parent chose for this dispatch's calendar module.
   * The parent signs in; the kid shares their calendar with the parent, who
   * picks it here. Falls back to manually-entered `events` when unset.
   */
  calendarId?: string;
  createdAt: string;
}

export interface AppSettings {
  /**
   * Kitchen default paper size for new kids.
   * Active layout lives on each kid (`kid.paperSize` + `kid.slots`).
   */
  paperSize: PaperSize;
  /** @deprecated Migrated to paperSize. */
  paperWidth?: PaperWidth;
  timezone: string;
  printTime: string;
  weatherCity: string;
  weatherZip: string;
  /**
   * Future subscription tier: max unique modules in a kid's pool.
   * null = unlock all first-party modules (MVP default).
   * Do not enforce payments here — structure only.
   */
  modulePoolLimit: number | null;
  /** Send all of a family's dispatches in one email (one PDF per kid). */
  combineEmails?: boolean;
}

export interface MazeCell {
  n: boolean;
  e: boolean;
  s: boolean;
  w: boolean;
}

export interface MazeData {
  cols: number;
  rows: number;
  cells: MazeCell[][];
  /** [row, col] */
  start: [number, number];
  /** [row, col] */
  end: [number, number];
  path: [number, number][];
}

export interface SudokuData {
  size: number;
  boxRows: number;
  boxCols: number;
  puzzle: number[][];
  solution: number[][];
  label: string;
}

export interface WordFindData {
  cols: number;
  rows: number;
  grid: string[][];
  words: string[];
  /** Where each word hides (row/col of its first letter and step), for answer keys. */
  placements?: { word: string; r: number; c: number; dr: number; dc: number }[];
  /** The day's theme ("Ocean Life"), when the words all came from one. */
  theme?: string;
}

export interface BattleshipData {
  /** Grid is n×n. */
  n: number;
  /** Solution grid: 1 = ship cell, 0 = water. The answer key (never printed). */
  solution: number[][];
  /** Ship-cells per row / column (the always-visible clues). */
  rows: number[];
  cols: number[];
  /** Fleet as individual ship lengths, largest first. */
  ships: number[];
  /** Given cells: "r,c" → 'water' | 'sub' | 'mid' | 'end:L|R|U|D'. */
  reveal: Record<string, string>;
  label: string;
}

export interface DotPoint {
  n: number;
  x: number;
  y: number;
}

export interface ColorByNumberData {
  cols: number;
  rows: number;
  /** 0 = blank paper; n = palette number to color. */
  cells: number[][];
  palette: { n: number; name: string; hex: string }[];
  caption: string;
}

export interface DotsData {
  points: DotPoint[];
  caption: string;
  /** viewBox width/height for SVG */
  size: number;
}

export interface WordItem {
  word: string;
  phonetic: string;
  pos: string;
  definition: string;
  example: string;
  tryThis?: string;
}

export interface FactItem {
  fact: string;
  extra: string;
}

/** Live Open-Meteo or offline mock forecast. */
export interface WeatherPeriod {
  label: string; // Morning / Afternoon / Evening
  code: number; // WMO weather code
  tempF: number | null;
  /** Precipitation probability 0–100. */
  precip?: number | null;
}
export interface WeatherDay {
  day: string; // Mon, Tue…
  code: number;
  hi: number | null;
  lo: number | null;
  /** Precipitation probability 0–100. */
  precip?: number | null;
}
export interface WeatherSnapshot {
  label: string;
  summary: string;
  tempF: number | null;
  highF: number | null;
  lowF: number | null;
  tip: string;
  source: "open-meteo" | "mock";
  /** WMO code for the current conditions (drives the icon). */
  code?: number;
  /** Morning / afternoon / evening outlook for today. */
  periods?: WeatherPeriod[];
  /** 7-day forecast. */
  daily?: WeatherDay[];
}

export interface StockQuote {
  ticker: string;
  name: string;
  price: number;
  changePct: number;
  demo: true;
}

export interface StripSection {
  id: string;
  moduleId: ModuleId | "header" | "footer";
  title: string;
  kind:
    | "header"
    | "text"
    | "maze"
    | "sudoku"
    | "wordfind"
    | "dots"
    | "colorbynumber"
    | "battleship"
    | "crossword"
    | "weather"
    | "stocks"
    | "calendar"
    | "footer";
  lines: string[];
  maze?: MazeData;
  sudoku?: SudokuData;
  wordfind?: WordFindData;
  dots?: DotsData;
  colorbynumber?: ColorByNumberData;
  battleship?: BattleshipData;
  crossword?: CrosswordData;
  weather?: WeatherSnapshot;
  stocks?: StockQuote[];
  events?: CalendarEvent[];
  /** Optional pre-rendered SVG for maze/sudoku/wordfind/dots (paper has no parent key). */
  svg?: string;
  /** Geography cards: small locator map printed beside the outline. */
  locator?: string;
  /** Card footprint carried from the owning slot (half/full/double). */
  size?: SlotSize;
  /** Print column carried from the owning slot (Letter = 0|1). */
  column?: number;
  /** For news modules: a short column of stories with a dateline. */
  /** blurb paragraphs are separated by a blank line; url = the original article (listed behind the QR code). */
  news?: { headline: string; blurb: string; location?: string; url?: string; outlet?: string }[];
  /** Solution shown in the app under the Parent key toggle — never printed. */
  answer?: string;
  /** Optional per-card body font size in pt (e.g. poems sized to fill the card). */
  fontPt?: number;
}

/** Firmware-ready job. Today: preview payload. Later: ESC/POS or a raster. */
export interface PrintJob {
  id: string;
  createdAt: string;
  date: string;
  timezone: string;
  kidId: string;
  kidName: string;
  ageBand: AgeBand;
  modules: ModuleId[];
  paperSize: PaperSize;
  /** Physical width hint: 58 (strip), 80 (legacy), or 216 (letter ~8.5in @ 203dpi preview scale). */
  paperWidthMm: 58 | 80 | 216;
  dpi: 203;
  widthPx: number;
  sections: StripSection[];
  /** Full HTML document for GET /api/render?format=html */
  previewHtml: string;
  nonce: number;
  status: "preview" | "queued" | "printed";
  payload: {
    format: "preview";
  };
}

export interface AppState {
  kids: KidProfile[];
  activeKidId: string | null;
  settings: AppSettings;
  lastPrintByKid: Record<string, PrintJob>;
  nonceByKid: Record<string, number>;
}

export const STRIP_WIDTH_PX = 384;
/** Letter preview width — readable page, not full 203dpi. */
export const LETTER_WIDTH_PX = 612;
export const STRIP_DPI = 203;
export const MAX_SLOTS = 7;

/** Difficulty tiers. `ages` is only a suggestion, never a requirement. */
export const AGE_BANDS: { id: AgeBand; label: string; ages: string; hint: string }[] = [
  { id: "4-6", label: "Easier", ages: "4–6", hint: "Short words, chunky maze, 4×4 numbers" },
  { id: "7-9", label: "Medium", ages: "7–9", hint: "Vocabulary, a real maze, 6×6 grid" },
  { id: "10-12", label: "Harder", ages: "10–12", hint: "Denser facts, tougher maze, easy 9×9" },
];

export const TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Toronto",
  "America/Mexico_City",
  "UTC",
] as const;

export const DEFAULT_MODULES: ModuleId[] = [
  "word",
  "fact",
  "maze",
  "history",
  "weather",
];

export const DEFAULT_WATCHLIST = ["AAPL", "DIS", "NKE"];

export const DEFAULT_SETTINGS: AppSettings = {
  paperSize: "letter",
  timezone: "America/New_York",
  printTime: "07:00",
  weatherCity: "Brooklyn",
  weatherZip: "11201",
  modulePoolLimit: null,
};
