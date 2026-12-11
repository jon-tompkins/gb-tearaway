"use client";

import Link from "next/link";
import { useState } from "react";
import type { FreeEditionChoice } from "./FreeSignup";

/** Compact homepage signup: pick an age range, add an email, subscribe. */
const ZONE_ABBR: Record<string, string> = {
  "America/New_York": "ET", "America/Chicago": "CT", "America/Denver": "MT", "America/Los_Angeles": "PT",
};

/** "6:00 a.m. ET" from the selected edition (admin can change send time/zone). */
function sendLabel(e?: FreeEditionChoice): string {
  if (!e) return "every morning";
  const h = e.sendHour % 12 || 12;
  return `${h}:00 ${e.sendHour < 12 || e.sendHour === 24 ? "a.m." : "p.m."} ${ZONE_ABBR[e.timezone] ?? e.timezone}`;
}

export function FreeSignupInline({
  editions,
  label = "Or get a free daily page by email:",
  primary = false,
}: {
  editions: FreeEditionChoice[];
  /** Line above the form. */
  label?: string;
  /** Hero use: the Subscribe button gets the primary style. */
  primary?: boolean;
}) {
  const options = editions.filter((e) => !e.city);
  const [editionId, setEditionId] = useState(options[0]?.id ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const hp = String(new FormData(e.currentTarget).get("hp_field") ?? "");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/free/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, editionId, hp_field: hp }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(data.error || "Something went wrong. Please try again.");
      else setDone(true);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!options.length) return null;

  if (done) {
    return (
      <p role="status" className="mt-4 text-sm font-semibold text-ink">
        Check your email for a confirmation link. Nothing is sent until you open it.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 max-w-xl">
      <p className="text-sm font-semibold text-ink">{label}</p>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Age range"
          value={editionId}
          onChange={(e) => setEditionId(e.target.value)}
          className="rounded-full border border-rule bg-paper px-4 py-2 text-sm font-semibold text-ink"
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.ageLabel}
            </option>
          ))}
        </select>
        <input
          type="email"
          required
          aria-label="Email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-w-0 flex-1 rounded-full border border-rule bg-paper px-4 py-2 text-sm text-ink"
        />
        <div className="absolute -left-[9999px] h-0 overflow-hidden" aria-hidden="true">
          <input name="hp_field" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <button type="submit" disabled={busy} className={`${primary ? "btn-primary" : "btn-secondary"} whitespace-nowrap`}>
          {busy ? "Sending…" : "Subscribe"}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-stamp">{error}</p> : null}
      <p className="mt-2 text-xs text-ink-soft">
        Same page for every family, {sendLabel(options.find((o) => o.id === editionId))}. Unsubscribe anytime.{" "}
        <Link href="/free" className="underline underline-offset-2">
          More options
        </Link>
      </p>
    </form>
  );
}
