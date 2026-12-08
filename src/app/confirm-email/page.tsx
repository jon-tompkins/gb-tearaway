import type { Metadata } from "next";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Confirm email · Back of the Box",
  robots: { index: false, follow: false },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-cream">
      <header className="mx-auto flex max-w-xl items-center px-4 py-5">
        <Link href="/" className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.png" alt="" width={32} height={32} className="h-8 w-8 rounded-md" />
          <span className="masthead-display text-lg">Back of the Box</span>
        </Link>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-16">{children}</main>
    </div>
  );
}

export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; status?: string }>;
}) {
  const { token, status } = await searchParams;

  if (status === "ok") {
    return (
      <Shell>
        <h1 className="font-display text-3xl text-ink">Address confirmed</h1>
        <p className="mt-4 text-ink-soft">The daily Back of the Box page will be sent here from now on.</p>
      </Shell>
    );
  }
  if (status === "stale") {
    return (
      <Shell>
        <h1 className="font-display text-3xl text-ink">That link is out of date</h1>
        <p className="mt-4 text-ink-soft">
          The address on this page has changed since this email went out. Nothing was changed. Check the newest email, or update the address in the app.
        </p>
      </Shell>
    );
  }
  if (status === "invalid") {
    return (
      <Shell>
        <h1 className="font-display text-3xl text-ink">That link didn&apos;t work</h1>
        <p className="mt-4 text-ink-soft">
          It may have expired (links last 7 days). Save the address again in the app to get a new one.
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="font-display text-3xl text-ink">Confirm this address</h1>
      <p className="mt-4 text-ink-soft">
        Confirm you want a daily Back of the Box page sent to this inbox. If you didn&apos;t expect this, close this page. Nothing will be sent.
      </p>
      {token ? (
        <form action="/api/delivery-email/confirm" method="post" className="mt-6">
          <input type="hidden" name="token" value={token} />
          <button type="submit" className="btn-primary">
            Confirm this address
          </button>
        </form>
      ) : (
        <p className="mt-6 text-sm text-ink-soft">Open the confirmation link from your email.</p>
      )}
    </Shell>
  );
}
