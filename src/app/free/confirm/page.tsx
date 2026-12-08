import Link from "next/link";
import { notFound } from "next/navigation";
import { freeEditionGate } from "@/lib/free/runtime";
import { FreeShell } from "../shell";

export const dynamic = "force-dynamic";

/**
 * Double opt-in step. The emailed link opens this page; only the button's
 * POST confirms, so mail scanners that prefetch the link can't.
 */
export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; status?: string }>;
}) {
  // Same gate as /free/confirmed: the confirm POST fails while paused anyway.
  const gate = await freeEditionGate();
  if (!gate.ok) notFound();
  const { token, status } = await searchParams;

  if (status === "unsubscribed") {
    return (
      <FreeShell>
        <h1 className="font-display text-3xl text-ink">This link is out of date</h1>
        <p className="mt-4 text-ink-soft">
          This link is from before you unsubscribed &mdash; sign up again to resubscribe.
        </p>
        <Link href="/free" className="btn-primary mt-6 inline-block">
          Sign up again
        </Link>
      </FreeShell>
    );
  }

  return (
    <FreeShell>
      <h1 className="font-display text-3xl text-ink">Confirm your subscription</h1>
      <p className="mt-4 text-ink-soft">One tap and the free daily page starts arriving each morning. You can unsubscribe from any email.</p>
      {token ? (
        <form action="/api/free/confirm" method="post" className="mt-6">
          <input type="hidden" name="token" value={token} />
          <button type="submit" className="btn-primary">
            Confirm my subscription
          </button>
        </form>
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Open the confirmation link from your email.</p>
      )}
    </FreeShell>
  );
}
