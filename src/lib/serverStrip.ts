import { generateStrip } from "./generateStrip";
import { DEMO_KEY, getSettings, readStore, writeStore } from "./store";
import { fetchWeather } from "./weather";
import type { LiveNewsEntry, NewsModuleId } from "./content/news";
import { gatherDailyNews } from "./news/daily";
import { gatherDailyExtras } from "./content/live-extras";
import { gatherDailyHistory } from "./news/history-live";
import { gatherSports } from "./sports";
import { gatherTeamNews } from "./sportsNews";
import { dateISOInZone } from "./dates";
import type { KidProfile, PrintJob } from "./types";
import {
  advanceInOrderCursors,
  ensureKidSlots,
  flattenSlotModules,
} from "./slots";

export async function buildJobForKid(
  kid: KidProfile,
  opts: {
    dateISO?: string;
    nonce?: number;
    persistStatus?: PrintJob["status"];
    /** Advance in_order cursors after this generate (reshuffle / print). */
    advanceCursors?: boolean;
    /** Which user's store to read/write (defaults to the shared demo store). */
    userKey?: string;
    /**
     * Used by the public sample page only. Fills a news card when live news
     * is missing. A live feed with stories still wins for that feed.
     */
    newsFallback?: Partial<Record<NewsModuleId, LiveNewsEntry[]>>;
    /**
     * Skip the daily news cache and use this pool instead. Tests use this to
     * cover the live-news sample path without a news API key.
     */
    newsByFeed?: Partial<Record<NewsModuleId, LiveNewsEntry[]>>;
  } = {},
): Promise<PrintJob> {
  const userKey = opts.userKey ?? DEMO_KEY;
  const store = await readStore(userKey);
  const settings = getSettings(store);
  const nonce = opts.nonce ?? store.nonceByKid[kid.id] ?? 0;
  const kidNorm = ensureKidSlots(kid);
  const pool = flattenSlotModules(kidNorm.slots);

  // Fetch every live source in parallel — these are independent and otherwise
  // add up (weather + news RSS + Wikimedia history + sports + 6 Haiku content
  // calls). Serial awaits here pushed the uncached morning render past the PDF
  // render timeout, dropping the emailed attachment.
  const [weather, liveNews, historyLive, sports, extras, sportsNews] = await Promise.all([
    pool.includes("weather")
      ? fetchWeather({
          city: settings.weatherCity,
          zip: settings.weatherZip,
          timezone: kid.timezone || settings.timezone,
          ageBand: kid.ageBand,
          // Only the signed-out marketing demo may show fabricated temps.
          allowMock: userKey === DEMO_KEY,
        })
      : Promise.resolve(undefined),
    opts.newsByFeed !== undefined
      ? Promise.resolve(opts.newsByFeed)
      : gatherDailyNews(pool, { city: settings.weatherCity }),
    gatherDailyHistory(pool, opts.dateISO ?? dateISOInZone(kid.timezone || settings.timezone)),
    pool.includes("sports") ? gatherSports(kid.sportsTeams ?? []) : Promise.resolve(undefined),
    gatherDailyExtras(pool),
    // Self-capped (~12s) so an uncached Haiku call can't sink the PDF render.
    pool.includes("sportsnews") ? gatherTeamNews(kid.sportsTeams ?? []) : Promise.resolve(undefined),
  ]);

  let newsByFeed = liveNews;
  const sampleNewsFeeds: NewsModuleId[] = [];
  if (opts.newsFallback) {
    const merged: Partial<Record<NewsModuleId, LiveNewsEntry[]>> = { ...opts.newsFallback };
    for (const [id, items] of Object.entries(liveNews ?? {})) {
      if (items?.length) merged[id as NewsModuleId] = items;
    }
    for (const id of Object.keys(opts.newsFallback) as NewsModuleId[]) {
      if (!liveNews?.[id]?.length) sampleNewsFeeds.push(id);
    }
    newsByFeed = merged;
  }

  const job = generateStrip(kidNorm, settings, {
    nonce,
    weather,
    dateISO: opts.dateISO,
    newsByFeed,
    sampleNewsFeeds: sampleNewsFeeds.length ? sampleNewsFeeds : undefined,
    historyLive,
    sports,
    extras,
    sportsNews,
  });
  if (opts.persistStatus) job.status = opts.persistStatus;

  if (opts.advanceCursors) {
    const idx = store.kids.findIndex((k) => k.id === kid.id);
    if (idx >= 0) {
      store.kids[idx] = {
        ...store.kids[idx],
        slots: advanceInOrderCursors(store.kids[idx].slots),
      };
      await writeStore(userKey, store);
    }
  }

  return job;
}
