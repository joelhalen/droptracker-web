/**
 * How to start the test build. Kept short on purpose: the README inside the
 * zip is the full version and ships with the build it describes, so it cannot
 * go stale the way a copy here would.
 */
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

const LAUNCHERS = [
  { system: "Windows", file: "run-droptracker-dev.bat" },
  { system: "macOS", file: "run-droptracker-dev.command" },
  { system: "Linux", file: "run-droptracker-dev.sh" },
] as const;

const JAGEX_ACCOUNTS_URL = "https://github.com/runelite/runelite/wiki/Using-Jagex-Accounts";

export async function HowToRun() {
  const t = await getT();
  return (
    <ol className="text-osrs-parchment-dark/90 list-decimal space-y-2 pl-5 text-sm">
      <li>{t("Unzip the download.")}</li>
      <li>
        {t("Run the launcher for your system.")}
        <ul className="mt-1 space-y-0.5">
          {LAUNCHERS.map((launcher) => (
            <li key={launcher.system}>
              <span className="text-osrs-parchment-dark/60">{launcher.system}:</span>{" "}
              <code className="font-mono text-[0.85em]">{launcher.file}</code>
            </li>
          ))}
        </ul>
      </li>
      <li>
        {rich(
          t,
          "On a Jagex account? Do RuneLite's one-time setup first: <a>Using Jagex Accounts</a>. The launcher also asks about this the first time you run it.",
          {
            a: (c) => (
              <a
                href={JAGEX_ACCOUNTS_URL}
                target="_blank"
                rel="noreferrer"
                className="text-osrs-gold-bright hover:underline"
              >
                {c}
              </a>
            ),
          },
        )}
      </li>
      <li>
        {t(
          "Keep that folder. Each time you run the launcher it checks for a newer test build and updates itself, so you only download from here once. Your download has a personal update key in it, so please don't share the folder.",
        )}
      </li>
      <li>
        {t(
          "It uses your normal RuneLite profile and Plugin Hub plugins. The README in the zip has the details.",
        )}
      </li>
    </ol>
  );
}
