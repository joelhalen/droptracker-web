import Link from "next/link";
import { ClipGlyph } from "@/components/clips/clip-glyph";
import { buttonVariants } from "@/components/ui";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

/**
 * For someone who came from the game and has nothing to look at: their clips are
 * not saved until they claim the account or join a clan's group, or their link
 * ran out.
 */
export async function GuestNotice({ player, expired }: { player?: string; expired?: boolean }) {
  const t = await getT();
  const b = (c: React.ReactNode) => <strong className="text-osrs-parchment">{c}</strong>;
  return (
    <div className="card flex flex-col items-start gap-4 p-6 sm:p-8">
      <ClipGlyph className="text-osrs-bronze size-12" />
      <h2 className="text-osrs-gold text-xl font-semibold">
        {expired
          ? t("This link has expired")
          : t("Clips are not saved for {player} yet", { player: player ?? "" })}
      </h2>
      {expired ? (
        <p className="text-osrs-parchment-dark/90">
          {rich(
            t,
            "Press <b>My clips</b> on the <b>Recorder</b> tab of the DropTracker side panel again, or sign in with Discord.",
            { b },
          )}
        </p>
      ) : (
        <div className="text-osrs-parchment-dark/90 space-y-2">
          <p>{t("To save video clips, do one of these:")}</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              {rich(
                t,
                "<b>Claim your account.</b> Sign in here with Discord, or use <b>/claim-rsn</b> in our Discord server.",
                { b },
              )}
            </li>
            <li>
              {rich(
                t,
                "<b>Join a clan that uses DropTracker.</b> Its members can save clips without claiming.",
                { b },
              )}
            </li>
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Link
          href={expired ? "/api/auth/login?redirect=/clips" : "/api/auth/login?redirect=/register"}
          prefetch={false}
          className={buttonVariants({ variant: "primary" })}
        >
          {expired ? t("Sign in with Discord") : t("Claim my account")}
        </Link>
      </div>
    </div>
  );
}
