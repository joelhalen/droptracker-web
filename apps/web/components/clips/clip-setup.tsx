"use client";

/** Shown to a player without clips: how to turn them on. The names in bold are
 *  the plugin's own (DropTrackerConfig and RecorderPanel in the plugin repo). */
import Link from "next/link";
import { ClipGlyph } from "@/components/clips/clip-glyph";
import { buttonVariants } from "@/components/ui";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/account";

export function ClipSetup({ linked }: { linked: boolean }) {
  const t = useT();
  const b = (text: React.ReactNode) => <strong className="text-osrs-parchment">{text}</strong>;
  const steps = [
    ...(linked
      ? []
      : [
          <>
            {t("Link your RuneScape account to DropTracker, so your clips can be saved.")}{" "}
            <Link href="/register" className={buttonVariants({ size: "xs", className: "ml-1" })}>
              {t("Link an account")}
            </Link>
          </>,
        ]),
    t("In RuneLite, open the settings of the DropTracker plugin."),
    rich(t, "Under <b>Screenshots</b>, turn on <b>Capture video clips</b>.", { b }),
    rich(t, "Under <b>Advanced</b>, turn on <b>Use API</b>.", { b }),
    rich(
      t,
      "Play. Good drops, personal bests, pets and deaths are clipped for you. To make a clip yourself, press <b>Clip now</b> under <b>Recorder</b> in the DropTracker side panel.",
      { b },
    ),
  ];
  return (
    <div className="card grid items-center gap-8 p-6 sm:p-8 md:grid-cols-[1fr_16rem]">
      <div>
        <h2 className="text-osrs-gold text-xl font-semibold">{t("You have no clips yet")}</h2>
        <p className="text-osrs-parchment-dark/80 mt-1">
          {t("Clips are off until you turn them on in the RuneLite plugin.")}
        </p>
        <ol className="mt-5 space-y-3">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span
                aria-hidden
                className="bg-osrs-gold/20 text-osrs-gold flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
              >
                {i + 1}
              </span>
              <span className="text-osrs-parchment-dark/90 pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
        <p className="text-osrs-parchment-dark/70 mt-5 text-sm">
          {t("New clips show up on this page a moment after they are recorded.")}
        </p>
      </div>
      <div
        aria-hidden
        className="border-osrs-bronze/40 text-osrs-bronze bg-osrs-surface-1 relative hidden aspect-video items-center justify-center rounded-lg border md:flex"
      >
        <ClipGlyph className="size-14" />
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-white">
          0:20
        </span>
      </div>
    </div>
  );
}
