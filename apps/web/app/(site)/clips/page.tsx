import type { Metadata } from "next";
import { ClipLibrary } from "@/components/clips/clip-library";
import { SignInHint } from "@/components/clips/sign-in-hint";
import { ClipSetup } from "@/components/clips/clip-setup";
import { GuestNotice } from "@/components/clips/guest-notice";
import { clipLibrary, signInFor } from "@/lib/clip-viewer";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("My clips"), robots: { index: false } };
}

/**
 * Every recorder clip from all of the player's own accounts, or without signing
 * in those of the one a link from the plugin was opened for. Directly under
 * (site), not (dashboard): that layout's guard would send a signed-out visitor
 * to the dashboard after signing in instead of back here.
 */
export default async function ClipsPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[]; link?: string | string[] }>;
}) {
  const [t, library, { account, link }] = await Promise.all([getT(), clipLibrary(), searchParams]);
  if (!library) {
    // Someone whose link ran out may have no Discord account to sign in with.
    if (link !== "expired") signInFor("/clips");
    return <GuestNotice expired />;
  }
  const guest = library.signed_in ? null : library.game_account;
  // A clan member's clips are saved without claiming; anyone else has to do one of the two.
  const saves =
    library.game_account?.can_save ||
    library.accounts.some((a) => a.player_id !== library.game_account?.player_id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-osrs-gold text-2xl font-bold">{t("My clips")}</h1>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {guest
            ? t(
                "Clips of {player}. Only you can see this list, and other players' names are left out.",
                { player: guest.player_name },
              )
            : t(
                "Clips from all of your accounts. Only you can see this list, and other players' names are left out.",
              )}
        </p>
      </div>
      {library.clips.length > 0 ? (
        <ClipLibrary initial={library} account={typeof account === "string" ? Number(account) : null} />
      ) : guest && !guest.can_save ? (
        <GuestNotice player={guest.player_name} />
      ) : (
        <ClipSetup linked={saves} />
      )}
      {guest && (library.clips.length > 0 || guest.can_save) && <SignInHint />}
    </div>
  );
}
