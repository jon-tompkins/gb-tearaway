"use client";

import { useState } from "react";

/** "Get notified when printed books launch": one email field, posts to /api/waitlist. */
export function BooksWaitlist() {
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
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, list: "books", hp_field: hp }),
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

  if (done) {
    return (
      <p role="status" className="text-sm font-semibold text-ink">
        You&apos;re on the list. We&apos;ll email you once, when printed books launch.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="text-sm font-semibold text-ink">Get notified when printed books launch:</p>
      <div className="mt-2 flex flex-col gap-2">
        <input
          type="email"
          required
          aria-label="Email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="min-w-0 rounded-full border border-rule bg-paper px-4 py-2 text-sm text-ink"
        />
        <div className="absolute -left-[9999px] h-0 overflow-hidden" aria-hidden="true">
          <input name="hp_field" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>
        <button type="submit" disabled={busy} className="btn-secondary whitespace-nowrap">
          {busy ? "Sending…" : "Notify me"}
        </button>
      </div>
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-stamp">{error}</p> : null}
    </form>
  );
}
