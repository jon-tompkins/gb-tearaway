# Back of the Box

A fresh, age-tuned puzzle page for your kid every morning: maze, crossword, sudoku,
word find, kid-safe news, weather, jokes, and more. It comes as a full-page US Letter
sheet, emailed as a PDF or ready in the app, and it prints on any home printer.
The answers sit behind a QR code, so the kid solves the puzzles first.

Live at https://www.backofthebox.xyz. Parents are the only users. Kids are profiles
(first name plus age band), not accounts.

Stack: Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Auth.js (Google),
Stripe, Resend, Supabase (REST), headless Chromium for PDFs, Anthropic for news
rewrites and the support chat.

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill in what you need (see Env vars)
npm run dev                  # http://localhost:3000
```

With no Supabase env, state is kept in local JSON files under `data/users/`.
Signed-out visitors share a demo store (`demo` key). Without the email, Stripe or
Anthropic keys, those features are skipped and the rest of the app still runs.

## npm scripts

| Script | What it does |
|--------|--------------|
| `npm run dev` | Next dev server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | `tsx --test tests/*.test.ts`, then the sequence, battleship and crossword verifiers in `scripts/` |

## How it works

1. **Setup** (`/app/setup`). The parent signs in with Google, names the kid, picks an
   age band and interests, and gets a starter page. Modules are packed into cards on
   a two-column Letter sheet. The parent then picks delivery (email or in the app),
   a delivery time and a timezone.
2. **Customize** (`/app/modules`). Each card holds one or more modules (½, 1× or 2×
   size, in either column). A card with several modules rotates them daily
   (`in_order`) or picks one at random. Every puzzle module has a difficulty dial (1–20).
3. **Daily delivery.** Vercel cron hits `/api/cron/send` every 5 minutes. It finds
   every dispatch whose local delivery hour has passed and that hasn't gone out
   today, then fans each one out to `/api/cron/send-one`. That route renders the
   page, makes a PDF with headless Chromium, and emails it through Resend.
   "In the app" dispatches are prepared but not emailed.
4. **Answers.** The printed QR links to `/answers/<token>`, a public answer key
   (plus full news stories) that works without signing in.

### Free daily editions

These are shared, no-account editions by age (and optionally city), emailed every
morning to anyone who signs up at `/free` and confirms their address. They are off
until `FREE_EDITIONS_ENABLED` is set. The same cron sends them. The printed upgrade
QR goes to `/start/<edition>`, which redirects to setup. Editions are managed in
**Admin → Free editions**.

### Billing

There is one plan: up to 5 kids, monthly or yearly (see `src/lib/plans.ts`). It
starts with a 30-day free trial and no card. Stripe Checkout and the Customer
Portal live under `/api/billing/*`. Webhooks go to `/api/billing/webhook`. Access
codes (`BOX-XXXX-XXXX`) are created in Admin and redeemed at `/app/billing`.
`/api/cron/trial-reminders` emails trial-ending notices daily.

### Admin console

The console is at `/admin`. Access is by an allow-listed Google account
(`ADMIN_EMAILS`) or by an optional password login (`ADMIN_PASSWORD`, 16 characters
minimum). Tabs: Metrics, Accounts, Codes & plans, Modules (visibility and samples),
Usage, Marketing, Support, Free editions.

### MCP connector

`/mcp` is a stateless, streamable-HTTP MCP server, so an AI assistant can build
and fetch pages for the signed-in user. Tools include `list_modules`, `build_page`,
`update_page`, `get_todays_page`, `email_todays_page` and `make_booklet`. It uses a
small OAuth 2.1 + PKCE server (`/oauth/*`, `/.well-known/oauth-*`) on top of Google
sign-in. Free for any signed-in user: `list_free_editions` + `get_free_page` (public PDF at `/api/free/edition-pdf?edition=&date=`). Custom-page tools need an active plan (paid, trial, code or admin) unless `MCP_REQUIRE_PLAN=0`.

## Routes

| Path | What |
|------|------|
| `/` | Landing page |
| `/about`, `/faq`, `/modules`, `/modules/[id]`, `/supplies`, `/privacy`, `/terms` | Public pages (in the sitemap) |
| `/free`, `/free/*` | Free-edition signup, confirm, switch, unsubscribe |
| `/app` | Dashboard: today's page preview, print now, reshuffle, recent runs |
| `/app/setup` | New-kid setup flow |
| `/app/modules` | Card/module editor |
| `/app/settings` | Delivery time, timezone, weather location, watchlist, calendar (paused) |
| `/app/billing`, `/app/booklet` | Plan and codes; printable multi-page puzzle booklet |
| `/answers/[token]` | Public answer key behind the QR |
| `/admin/*` | Admin console |
| `/setup`, `/dashboard`, `/settings`, `/start/[edition]` | Legacy and printed-link redirects; keep these |

Key APIs:

- `/api/render?kid=…|token=…&format=html|print|pdf|json` renders one day's page.
  `print` is the Letter HTML and `pdf` is the Chromium PDF.
- `/api/print-jobs/{preview,print-now,reshuffle}` generate today's page for the app.
- `/api/store` reads and writes the signed-in user's state.
- `/api/runs/*` is the dispatch history (view, PDF, re-email).
- `/api/cron/{send,send-one,news,history,trial-reminders}` are the crons; they need `CRON_SECRET`.
- `/api/support` is the Claude-backed support chat. `/api/track` is the page-view beacon.

Crons (`vercel.json`): `send` every 5 min, `news` hourly at :30, `history` daily
06:10 UTC, `trial-reminders` daily 14:00 UTC.

## Data

All app state is a JSON blob per user, stored in one Supabase key/value table:

```
botb_state(user_key text primary key, state jsonb, updated_at timestamptz)
```

Keys are `user:<email>` for accounts and `demo` for signed-out visitors. Other keys
hold side payloads (answer keys `answers:*`, delivery tokens, OAuth `oauth:*`,
free-edition data). Analytics events go to `botb_events`. Schemas are in `db/*.sql`;
run them once in the Supabase SQL editor. The server talks to Supabase over REST
with the service-role key.

With no `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`, the file backend is used:
`data/users/*.json` locally, or the OS temp dir on Vercel, which does not persist.

Code map: `src/lib/generateStrip.ts` builds a day's page from the kid's cards.
`src/lib/printHtml.ts` is the Letter print/PDF HTML. `src/lib/puzzles/*` and
`src/lib/content/*` are the generators and content banks. `src/lib/news/*` is the
news pipeline. `src/lib/free/*` is free editions. `src/lib/mcp/*` is the connector.

## Env vars

Names only. Set them in `.env.local` and in Vercel.

| Area | Vars |
|------|------|
| Auth | `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` |
| Storage | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| Email | `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_SITE_URL` |
| Cron | `CRON_SECRET` |
| PDF | `PUPPETEER_EXECUTABLE_PATH` (local Chrome; on Vercel `@sparticuz/chromium` is used) |
| Billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_KIDS5_MONTH`, `STRIPE_PRICE_ID_KIDS5_YEAR`, `BILLING_GRACE_UNTIL`, `BILLING_TRIAL_REMINDER_EMAIL` |
| Free editions | `FREE_EDITIONS_ENABLED`, `FREE_EDITION_TOKEN_SECRET`, `FREE_EDITION_MAILING_ADDRESS` |
| Admin / support | `ADMIN_EMAILS`, `ADMIN_PASSWORD`, `SUPPORT_NOTIFY_EMAIL` |
| Content | `ANTHROPIC_API_KEY` (news rewrites, support chat), `SPORTSDB_KEY`, `AMAZON_TAG` (supplies links) |
| MCP | `BOTB_SITE_URL`, `MCP_REQUIRE_PLAN` |

## Notes

- Google sign-in asks only for basic scopes. Calendar sync is paused (see
  `src/auth.ts`), so the Calendar module is dormant.
- Everything prints black-on-white, which suits inkjet, laser and Letter-size
  thermal printers. `/supplies` covers printer options.
