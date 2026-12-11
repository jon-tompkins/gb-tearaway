import Link from "next/link";
import { connection } from "next/server";
import { DifficultyDemo } from "@/components/DifficultyDemo";
import { GetStartedButton } from "@/components/GetStartedButton";
import { HomeHeaderActions } from "@/components/HomeHeaderActions";
import { MODULE_CATALOG, MODULE_CATEGORIES, STARTER_MODULE_IDS, type ModuleMeta } from "@/lib/modules";
import { getHiddenModules } from "@/lib/visibility";
import { FAQ } from "@/lib/faq";
import { PLANS } from "@/lib/plans";
import { AGE_BANDS } from "@/lib/types";
import { SampleDownload } from "@/components/SampleDownload";
import { freeEditionGate, publicEditions } from "@/lib/free/runtime";
import { FreeSignupInline } from "@/app/free/FreeSignupInline";
import { moduleExample, type ModuleExample } from "@/lib/moduleExample";

function safeExample(id: Parameters<typeof moduleExample>[0]): ModuleExample | null {
  try {
    return moduleExample(id);
  } catch {
    return null;
  }
}

function ModuleTile({ m }: { m: ModuleMeta }) {
  const ex = safeExample(m.id);
  return (
    <Link
      href={`/modules/${m.id}`}
      className="group block overflow-hidden rounded-xl border border-rule bg-paper transition hover:border-ink/40"
    >
      <div className="relative h-36 overflow-hidden border-b border-rule/60 bg-[#fbf8f1] p-3">
        {ex?.svg ? (
          <div
            className="flex h-full items-center justify-center gap-2 [&_svg]:h-full [&_svg]:max-h-full [&_svg]:w-auto [&_svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: ex.svg + (ex.locator ? `<div style="width:38%;flex:none">${ex.locator.replace(/<div class="geo-cap">.*?<\/div>/, "")}</div>` : "") }}
          />
        ) : ex?.text ? (
          <div className="font-mono text-[0.68rem] leading-snug text-ink">
            {ex.text.slice(0, 6).map((line, i) => (
              <p key={i} className={i === 0 ? "font-semibold" : ""}>
                {line}
              </p>
            ))}
          </div>
        ) : null}
        {!ex?.svg ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#fbf8f1] to-transparent" />
        ) : null}
      </div>
      <div className="px-3 py-2.5">
        <p className="text-sm font-semibold text-ink group-hover:underline">{m.name}</p>
        <p className="mt-0.5 text-xs leading-snug text-ink-soft">{m.blurb}</p>
      </div>
    </Link>
  );
}

// The module showcase leaves out admin-hidden modules; refresh every few minutes.
export const revalidate = 300;

const PILLARS = [
  {
    title: "Real news, made kid-safe",
    body: "Actual stories from places like Smithsonian, NASA, and Science News Explores, rewritten for your kid’s age and checked against the original article. Nothing is made up, and anything scary gets left out.",
  },
  {
    title: "Puzzles that fit the kid",
    body: "Mazes, sudoku, crosswords, word finds, riddles, and number patterns, with a word of the day and a real public-domain poem. Every module has its own difficulty dial.",
  },
  {
    title: "Paper, not a screen",
    body: "Print it on any home printer. Answers sit behind a QR code for you to check, so the kid solves first. Kids never need an account.",
  },
];

const STEPS = [
  { n: "1", title: "Pick the modules", body: "Choose modules and sizes for your kid’s page. You can move them around and swap them anytime." },
  { n: "2", title: "Set a morning time", body: "Choose when it arrives: by email with a printable PDF, or waiting on your dashboard." },
  { n: "3", title: "Print & hand it over", body: "It’s fresh every day, so tomorrow’s page is new. Stick it on the fridge or take it to breakfast." },
];


export default async function HomePage() {
  // The free-edition flag is read per request, so turning it on does not wait on the ISR cache.
  await connection();
  const freeGate = await freeEditionGate();
  const freeChoices = freeGate.ok
    ? publicEditions(freeGate.runtime.editions).map((e) => ({
        id: e.id,
        ageKey: e.ageKey,
        ageLabel: e.ageLabel,
        levelLabel: e.levelLabel,
        city: e.weatherCity ?? null,
        label: e.label,
        sendHour: e.sendHour,
        timezone: e.timezone,
      }))
    : [];
  // FreeSignupInline only offers editions without a weather city; with none, fall back to the trial hero.
  const freeHero = freeChoices.some((c) => !c.city);
  const hidden = new Set<string>(await getHiddenModules().catch(() => []));
  const visible = MODULE_CATALOG.filter((m) => !hidden.has(m.id));
  const starter = STARTER_MODULE_IDS.map((id) => visible.find((m) => m.id === id)).filter((m): m is ModuleMeta => !!m);
  const showcase = MODULE_CATEGORIES.map((c) => ({
    category: c,
    modules: visible.filter((m) => m.category === c.id),
  })).filter((g) => g.modules.length > 0);

  return (
    <div className="min-h-full bg-cream">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5">
        <Link href="/" className="flex min-w-0 items-center gap-2">
          <img src="/logo-mark.png" alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-md" />
          <span className="masthead-display whitespace-nowrap text-lg sm:text-xl">Back of the Box</span>
        </Link>
        <HomeHeaderActions />
      </header>

      <section className="border-y border-rule/50">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-12 sm:py-16 lg:grid-cols-[0.92fr_1.08fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-stamp">
              Morning ritual · screen-free
            </p>
            {freeHero ? (
              <>
                <h1 className="mt-3 font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-5xl">
                  A free puzzle page in your inbox every morning.
                </h1>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">
                  Just your email. Pick an age, and each morning you get a printable page: mazes, sudoku,
                  crosswords, a word of the day, and kid-safe news checked against the source.
                </p>
                <div className="mt-6">
                  <FreeSignupInline editions={freeChoices} label="Pick an age and add your email:" primary />
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <GetStartedButton
                    className="btn-secondary"
                    label="Want your own? Make a custom page for each kid →"
                  />
                </div>
                <p className="mt-2 max-w-xl text-sm text-ink-soft">
                  Custom pages: you pick the cards and interests, set each card&apos;s difficulty from 1 to 20, and choose
                  the send time. 30 days free, no card.
                </p>
              </>
            ) : (
              <>
                <h1 className="mt-3 font-display text-4xl leading-[1.05] tracking-tight text-ink sm:text-5xl">
                  A page you can grow with your kid.
                </h1>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft">
                  Start with Easier, Medium, or Harder, then dial each card up or down as they grow — a 1–20 control on every puzzle. Kid-safe news, checked against the source. Add your ZIP for today's weather. 30 days free, no card needed.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <GetStartedButton className="btn-primary" label="Start 30 days free" />
                  <Link href="/modules" className="btn-secondary">
                    See Modules
                  </Link>
                </div>
              </>
            )}
            <p className="mt-4 text-sm text-ink-soft">
              <Link href="/pricing#connector" className="font-semibold text-ink underline-offset-4 hover:underline">
                Or ask Claude or ChatGPT for today&apos;s page →
              </Link>
            </p>
            <div className="mt-5">
              <p className="text-sm font-semibold text-ink">Try one first. Download today’s sample page (PDF), no sign-in:</p>
              <SampleDownload bands={AGE_BANDS} />
            </div>
          </div>

          <div className="mx-auto w-full max-w-[640px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/cereal-box.png"
              alt="A Back of the Box cereal box, morning brain cereal, with a real puzzle page on the front"
              className="mx-auto w-full max-w-[420px] drop-shadow-2xl"
            />
          </div>
        </div>
      </section>

      <section className="border-t border-rule/50">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 px-4 py-14 md:grid-cols-[280px_1fr]">
          <video
            className="mx-auto w-full max-w-[280px] rounded-2xl border border-rule shadow-xl"
            src="/scroll-or-pencil.mp4"
            poster="/scroll-or-pencil.jpg"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="Short video: a phone feed scrolling, then a printed puzzle page and a pencil"
          />
          <div>
            <h2 className="font-display text-2xl text-ink sm:text-3xl">The scroll, or a pencil.</h2>
            <p className="mt-3 max-w-xl leading-relaxed text-ink-soft">
              Mornings go one of two ways. Back of the Box puts a fresh page on the breakfast table instead: a maze, a
              crossword, a joke, and a little real news, all at your kid&apos;s level. It&apos;s free, and all we need is your email.
            </p>
            <p className="mt-4">
              <Link href="/free" className="btn-primary">Get the free daily page</Link>
            </p>
          </div>
        </div>
      </section>

      <DifficultyDemo />

      <section id="sample" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_0.85fr] lg:items-center">
          <div className="order-2 mx-auto w-full max-w-[480px] lg:order-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/dispatch-preview.png"
              alt="A real Back of the Box page: weather, a space-themed crossword, a maze, a joke, a fun fact, a number pattern, a number grid, and a state and capital"
              className="w-full rounded-lg border border-rule shadow-xl"
            />
            <p className="mt-3 text-center text-xs text-ink-soft">
              A real morning page for a 7–9 year old, untouched.
            </p>
          </div>
          <div className="order-1 lg:order-2">
            <h2 className="font-display text-2xl text-ink sm:text-3xl">A real page, not a feed</h2>
            <p className="mt-2 max-w-xl text-ink-soft">
              This is exactly what lands in your inbox. You choose the modules and their sizes, and the rest
              is new every morning. You set the difficulty.
            </p>
            <div className="mt-6 space-y-4">
              {PILLARS.map((p) => (
                <div key={p.title} className="card">
                  <h3 className="font-display text-lg text-ink">{p.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-rule/50">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-ink sm:text-3xl">
                {visible.length} modules to build with
              </h2>
              <p className="mt-1 text-sm font-semibold text-stamp">{visible.length} modules and growing</p>
              <p className="mt-2 max-w-2xl text-ink-soft">
                Mix and match modules in three sizes, from a quick joke to a big crossword. One spot
                can also rotate through a few modules, like sudoku one day and battleship the next.
              </p>
            </div>
            <Link href="/modules" className="text-sm font-semibold text-ink underline-offset-4 hover:underline">
              Browse every module →
            </Link>
          </div>
          <div className="mt-8 space-y-10">
            {starter.length > 0 ? (
              <div>
                <h3 className="font-display text-xl text-ink">Start with these</h3>
                <p className="mt-1 text-sm text-ink-soft">
                  {starter.length === STARTER_MODULE_IDS.length
                    ? "Nine modules for a first morning page. The full list is below."
                    : "A few modules for a first morning page. The full list is below."}
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {starter.map((m) => (
                    <ModuleTile key={m.id} m={m} />
                  ))}
                </div>
              </div>
            ) : null}
            {showcase.map(({ category, modules }) => (
              <div key={category.id}>
                <h3 className="font-display text-xl text-ink">{category.name}</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {modules.map((m) => (
                    <ModuleTile key={m.id} m={m} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="border-t border-rule/50">
        <div className="mx-auto max-w-3xl px-4 py-14">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">Free, or your own</h2>
          <p className="mt-2 text-ink-soft">
            <strong className="text-ink">Free:</strong> a ready-made page for your kid&apos;s age, emailed every morning.
            Just your email.{" "}
            <strong className="text-ink">Custom:</strong> your own page for each kid, with the cards, difficulty, and
            send time you choose, plus booklet PDFs. 30 days free, no card needed, and nothing is charged until the
            trial ends.{" "}
            <Link href="/pricing" className="font-semibold text-ink underline-offset-4 hover:underline">
              Compare plans →
            </Link>
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="card">
              <h3 className="font-display text-lg text-ink">Custom · monthly</h3>
              <p className="mt-2 font-display text-3xl text-ink">
                ${PLANS[0].monthCents / 100}
                <span className="text-base text-ink-soft"> / month</span>
              </p>
              <p className="mt-1 text-sm text-ink-soft">Up to five kids. Cancel anytime.</p>
            </div>
            <div className="card border-ink">
              <h3 className="font-display text-lg text-ink">Custom · yearly · best value</h3>
              <p className="mt-2 font-display text-3xl text-ink">
                ${PLANS[0].yearCents / 100}
                <span className="text-base text-ink-soft"> / year</span>
              </p>
              <p className="mt-1 text-sm text-ink-soft">Up to five kids. Under $3.30 a month.</p>
            </div>
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            No ads, no kid accounts, cancel anytime. <Link href="/privacy" className="font-semibold text-ink underline-offset-4 hover:underline">Read the privacy policy →</Link>
          </p>
        </div>
      </section>

      <section className="border-t border-rule/50 bg-warm/40">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">Three minutes to set up</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {STEPS.map((s) => (
              <article key={s.n} className="card">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-sm font-bold text-cream">
                  {s.n}
                </span>
                <h3 className="mt-3 font-display text-lg text-ink">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{s.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-rule/50 bg-warm/40">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/dad-and-son.jpg"
            alt="An illustration of a dad and his son grinning in front of a space shuttle"
            className="w-full rounded-2xl border border-rule shadow-sm"
            loading="lazy"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-ink-soft">Our story</p>
            <h2 className="mt-2 font-display text-2xl text-ink sm:text-3xl">Built by a dad and his son, for families</h2>
            <div className="mt-4 space-y-3 leading-relaxed text-ink-soft">
              <p>
                We love puzzles. Mazes, crosswords, a good riddle over breakfast. We wanted something to do together in
                the morning that wasn&apos;t a screen.
              </p>
              <p>
                Remember when the morning had a newspaper on the table, a pencil nearby, and nobody was scrolling?
                That&apos;s the feeling we&apos;re after. So we made it together: a page that&apos;s printed fresh every
                day, just for the kid reading it, with a pencil in hand and the news in plain words.
              </p>
              <p>We hope it makes your mornings a little slower, and a lot more fun.</p>
              <p>
                <Link href="/about" className="font-semibold text-ink underline-offset-4 hover:underline">
                  More about us →
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-rule/50">
        <div className="mx-auto max-w-3xl px-4 py-14">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">Questions parents ask</h2>
          <div className="mt-6 divide-y divide-rule/60 rounded-xl border border-rule bg-paper">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg text-ink">
                  {f.q}
                  <span className="text-ink-soft transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{f.a}</p>
                {f.href ? (
                  <Link href={f.href} className="mt-2 inline-block text-sm font-semibold text-ink underline-offset-4 hover:underline">
                    {f.cta ?? "Learn more →"}
                  </Link>
                ) : null}
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-rule/50 bg-ink text-cream">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-14 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl">Tomorrow’s page could be on the table.</h2>
            <p className="mt-2 text-cream/75">Set it up tonight, and it arrives with breakfast.</p>
          </div>
          <GetStartedButton className="inline-flex items-center rounded-full bg-cream px-6 py-3 font-semibold text-ink transition hover:bg-paper" label="Start 30 days free" />
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-8 text-xs text-ink-soft sm:flex-row sm:justify-between">
        <span className="max-w-full text-center">Back of the Box · made for the fridge, not the feed</span>
        <nav className="flex w-full max-w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
          <Link href="/modules" className="hover:text-ink">Modules</Link>
          <Link href="/supplies" className="hover:text-ink">Supplies</Link>
          <Link href="/pricing" className="hover:text-ink">Pricing</Link>
          <Link href="/app"className="hover:text-ink">Dashboard</Link>
          <GetStartedButton className="whitespace-nowrap text-inherit hover:text-ink" label="Start 30 days free" signedInHref="/app/setup" />
          <Link href="/about" className="hover:text-ink">About</Link>
          <Link href="/faq" className="hover:text-ink">FAQ</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy</Link>
          <Link href="/terms" className="hover:text-ink">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}
