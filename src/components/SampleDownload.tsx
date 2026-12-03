"use client";

import { useState } from "react";

/** Compact sample-PDF picker: age dropdown + download button. */
export function SampleDownload({ bands }: { bands: { id: string; label: string; ages: string }[] }) {
  const [band, setBand] = useState(bands[0]?.id ?? "");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select
        aria-label="Age range"
        value={band}
        onChange={(e) => setBand(e.target.value)}
        className="rounded-full border border-rule bg-paper px-4 py-1.5 text-sm font-semibold text-ink"
      >
        {bands.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label} (ages {b.ages})
          </option>
        ))}
      </select>
      <a
        href={`/api/sample/${band}`}
        className="rounded-full border border-rule bg-paper px-4 py-1.5 text-sm font-semibold text-ink transition hover:border-ink/40"
      >
        Download ↓
      </a>
    </div>
  );
}
