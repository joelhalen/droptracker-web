"use client";

/**
 * "Join our Discord" prompt for support tickets. Shown only when the API says
 * the viewer is definitely NOT in the main server (`discord_member === false`);
 * `null`/missing means unknown (no linked Discord, or the bot's member cache is
 * stale) and renders nothing, so members are never nagged on a guess.
 *
 * When the opener joins, the webhook bot adds them to their open ticket
 * channels by itself (services/ticket_system.py, late joiners).
 */
import { useT } from "@/lib/i18n/areas/common";
import { rich } from "@/lib/i18n";

export const DISCORD_INVITE_URL = "https://discord.gg/droptracker";

export function DiscordJoinNudge({
  discordMember,
  context,
  className = "",
}: {
  discordMember: boolean | null | undefined;
  /** "create": before a ticket exists. "ticket": viewing one. */
  context: "create" | "ticket";
  className?: string;
}) {
  const t = useT();
  if (discordMember !== false) return null;
  const strong = { b: (c: React.ReactNode) => <span className="text-osrs-parchment font-semibold">{c}</span> };
  return (
    <div
      role="note"
      className={`border-osrs-gold/30 bg-osrs-gold/5 text-osrs-parchment-dark/90 rounded border px-3 py-2 text-xs ${className}`}
    >
      <p>
        {context === "create"
          ? rich(
              t,
              "<b>Join our Discord</b> to follow your ticket there too and get replies faster. You'll be added to it automatically once you join.",
              strong,
            )
          : rich(
              t,
              "<b>Join our Discord</b> to follow this ticket there too and get replies faster. You'll be added to the ticket automatically once you join.",
              strong,
            )}
      </p>
      <a
        href={DISCORD_INVITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="text-osrs-gold-bright mt-1 inline-block font-semibold hover:underline"
      >
        discord.gg/droptracker ↗
      </a>
    </div>
  );
}
