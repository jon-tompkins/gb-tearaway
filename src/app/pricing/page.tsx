import Link from "next/link";
import { AppNav } from "@/components/AppNav";
import { GetStartedButton } from "@/components/GetStartedButton";
import { FreeSignupInline } from "@/app/free/FreeSignupInline";
import { freeEditionGate, publicEditions } from "@/lib/free/runtime";
import { PLANS } from "@/lib/plans";
import { BooksWaitlist } from "./BooksWaitlist";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Pricing | Back of the Box",
  description:
    "Free daily puzzle pages by email, or your own custom page for each kid for $5 a month or $39 a year. Printed puzzle books are coming soon.",
};

const CONNECTOR_URL = "https://www.backofthebox.xyz/mcp";

const PRICING_FAQ = [
  {
    q: "What's the difference between free and custom?",
    a: "The free page is the same for every family on an edition: you pick an age and it arrives each morning. A custom page is built for one kid. You choose the cards and interests, set each card's difficulty, and pick when it's sent.",
  },
  {
    q: "Do I need a card for the custom trial?",
    a: "No. Custom pages are free for 30 days with no card. Pick a plan whenever you're ready, and nothing is charged until the trial ends.",
  },
  {
    q: "How many kids does the plan cover?",
    a: `Up to ${PLANS[0].kids}. Each kid gets their own page, difficulty, and send time.`,
  },
  {
    q: "Can I cancel?",
    a: "Yes, anytime, from the Plan page in your dashboard. To stop the free page, use the unsubscribe link at the bottom of any email.",
  },
  {
    q: "What will printed books cost?",
    a: "We plan to sell them at cost: what printing and shipping cost us, nothing added. They aren't out yet. Join the list and we'll email you when they are.",
  },
];

export default async function PricingPage() {
  const gate = await freeEditionGate();
  const freeChoices = gate.ok
    ? publicEditions(gate.runtime.editions).map((e) => ({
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
  const freeOpen = freeChoices.some((c) => !c.city);
  const plan = PLANS[0];

  return (
    <>
      <AppNav />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">Pricing</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">
          Start with the free daily page. Pay only if you want a page made for each of your kids.
        </p>

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          <section className="card flex flex-col">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-stamp">Free</p>
            <h2 className="mt-1 font-display text-2xl text-ink">Free daily editions</h2>
            <p className="mt-2 font-display text-3xl text-ink">$0</p>
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-soft">
              <li>A ready-made puzzle page for your kid&apos;s age, emailed every morning</li>
              <li>Just your email. No account, no child&apos;s name</li>
              <li>Ask Claude or ChatGPT for today&apos;s free page (<a href="#connector" className="underline underline-offset-2">how</a>)</li>
              <li>Unsubscribe anytime</li>
            </ul>
            <div className="mt-auto pt-2">
              {freeOpen ? (
                <FreeSignupInline editions={freeChoices} label="Pick an age and add your email:" primary />
              ) : (
                <p className="mt-4 text-sm text-ink-soft">Free editions aren&apos;t open for signup right now.</p>
              )}
            </div>
          </section>

          <section className="card flex flex-col border-ink">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-stamp">Custom</p>
            <h2 className="mt-1 font-display text-2xl text-ink">Your own page for each kid</h2>
            <p className="mt-2 font-display text-3xl text-ink">
              ${plan.monthCents / 100}
              <span className="text-base text-ink-soft"> / month</span>
            </p>
            <p className="text-sm text-ink-soft">or ${plan.yearCents / 100} a year · up to {plan.kids} kids</p>
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-ink-soft">
              <li>Choose the cards and interests on each page</li>
              <li>A 1–20 difficulty dial on every card</li>
              <li>A separate page for each kid</li>
              <li>Your own send time</li>
              <li>
                Multi-page booklet PDFs (<Link href="/app/booklet" className="underline underline-offset-2">Booklet</Link>)
              </li>
              <li>Build and edit pages from Claude or ChatGPT</li>
            </ul>
            <div className="mt-auto pt-5">
              <GetStartedButton className="btn-primary" label="Start 30 days free" signedInHref="/app/billing" />
              <p className="mt-2 text-xs text-ink-soft">30 days free, no card. Cancel anytime.</p>
            </div>
          </section>

          <section className="card flex flex-col">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-stamp">Coming soon</p>
            <h2 className="mt-1 font-display text-2xl text-ink">Printed puzzle books</h2>
            <p className="mt-2 font-display text-3xl text-ink">At cost</p>
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              Bound books of puzzles, printed and mailed to you. We&apos;ll charge what printing and shipping cost us,
              nothing more. Not available yet.
            </p>
            <div id="books" className="mt-auto scroll-mt-24 pt-5">
              <BooksWaitlist />
            </div>
          </section>
        </div>

        <section id="connector" className="mt-14 max-w-3xl scroll-mt-24">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">Use it from Claude or ChatGPT</h2>
          <p className="mt-2 text-ink-soft">
            Add Back of the Box as a connector and ask for a page in chat. Free gets you today&apos;s free page. With a
            custom plan you can also build and edit your own pages.
          </p>
          <p className="mt-4 text-sm font-semibold text-ink">Connector URL</p>
          <code className="mt-1 block w-fit max-w-full overflow-x-auto rounded-lg border border-rule bg-paper px-3 py-2 font-mono text-sm text-ink">
            {CONNECTOR_URL}
          </code>
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-soft">
            <li>
              <strong className="text-ink">Claude:</strong> Settings → Connectors → Add custom connector, then paste the
              URL.
            </li>
            <li>
              <strong className="text-ink">ChatGPT:</strong> add it as a custom connector in Settings and paste the same
              URL.
            </li>
            <li>Then ask: &ldquo;Get today&apos;s Back of the Box page.&rdquo;</li>
          </ol>
        </section>

        <section className="mt-14 max-w-3xl">
          <h2 className="font-display text-2xl text-ink sm:text-3xl">Pricing questions</h2>
          <div className="mt-6 divide-y divide-rule/60 rounded-xl border border-rule bg-paper">
            {PRICING_FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg text-ink">
                  {f.q}
                  <span className="text-ink-soft transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-8 text-sm text-ink-soft">
            More questions? See the <Link href="/faq" className="font-semibold text-ink underline-offset-4 hover:underline">FAQ</Link> or email{" "}
            <a className="font-semibold text-stamp hover:underline" href="mailto:support@backofthebox.xyz">
              support@backofthebox.xyz
            </a>
            .
          </p>
        </section>
      </main>
    </>
  );
}
