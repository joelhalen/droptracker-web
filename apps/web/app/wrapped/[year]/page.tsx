import Link from "next/link";
import { notFound } from "next/navigation";
import type { Route } from "next";
import { api } from "@/lib/api";

/**
 * The signed-in user's way into their Wrapped: one card per linked account,
 * then one per clan that has a story.
 * Signed out, it asks them to sign in. Before launch, only staff get past the
 * API, so everyone else sees a 404.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ year: string }>;

export default async function WrappedYearPage({ params }: { params: Params }) {
  const { year } = await params;
  const y = Number(year);
  if (!Number.isInteger(y)) notFound();
  const mine = await api.myWrapped(y);

  if (!mine) {
    return (
      <main className="mx-auto max-w-md px-6 text-center text-white">
        <p className="font-display text-4xl font-bold">{y} Wrapped</p>
        <p className="mt-4 text-white/70">Sign in with Discord to see your year.</p>
        <Link
          href={`/api/auth/login?redirect=${encodeURIComponent(`/wrapped/${y}`)}` as Route}
          className="mt-6 inline-block rounded-full bg-osrs-gold px-6 py-3 font-semibold text-black"
        >
          Sign in
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-md px-6 py-10 text-center text-white">
      <p className="text-sm uppercase tracking-[0.2em] text-osrs-gold">DropTracker</p>
      <h1 className="font-display mt-2 text-5xl font-bold">{y} Wrapped</h1>
      {!mine.public ? (
        <p className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-xs text-white/70">
          Staff preview. Players cannot see this yet.
        </p>
      ) : null}
      {mine.accounts.length === 0 ? (
        <p className="mt-8 text-white/70">
          No accounts are linked to your Discord yet. Link one from your settings to get a Wrapped.
        </p>
      ) : (
        <ul className="mt-8 grid gap-3">
          {mine.accounts.map((a) => (
            <li key={a.player_id}>
              <Link
                href={`/wrapped/${y}/${a.player_id}` as Route}
                className="flex items-center justify-between rounded-xl border border-white/15 bg-white/5 px-5 py-4 hover:border-osrs-gold/60"
              >
                <span className="text-lg font-semibold">{a.name ?? `Player ${a.player_id}`}</span>
                <span className="text-sm text-osrs-gold">{a.ready ? "Watch" : "Make mine"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {mine.clans.length ? (
        <section className="mt-10 text-left">
          <h2 className="text-center text-sm uppercase tracking-[0.2em] text-osrs-gold">Your clans</h2>
          <ul className="mt-4 grid gap-3">
            {mine.clans.map((c) => (
              <li key={c.group_id}>
                <Link
                  href={`/wrapped/${y}/groups/${c.group_id}` as Route}
                  className="flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 px-5 py-4 hover:border-osrs-gold/60"
                >
                  {c.icon_url ? (
                    <img src={c.icon_url} alt="" className="h-8 w-8 shrink-0 rounded object-contain" />
                  ) : null}
                  <span className="min-w-0 flex-1 truncate text-lg font-semibold">{c.name ?? `Clan ${c.group_id}`}</span>
                  <span className="text-sm text-osrs-gold">Watch</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
