import type { StatusSummary } from "@/lib/known-issues";
import { getT } from "@/lib/i18n/server";
import { formatCount, toBotCard } from "../(home)/home-data";

/**
 * Our Discord bot, after Discord's own profile card for it: its banner, the
 * avatar overlapping it with a presence dot, and the APP badge. The whole card
 * is the "add to your server" link.
 *
 * Every figure is recorded by the bot itself (services/bot_presence.py in the
 * backend repo). A figure nobody has recorded is left out, and with no data at
 * all the card is not drawn.
 */
export async function BotCard({ status }: { status: StatusSummary | null }) {
  const bot = toBotCard(status);
  if (!bot) return null;
  const t = await getT();
  const presence = bot.online ? t("Online") : t("Offline");

  return (
    <aside className="f5-app" aria-label={t("The DropTracker Discord bot")}>
      <a className="f5-app-card" href="/invite" title={t("Add the bot to your Discord server")}>
        <span className="f5-app-banner" aria-hidden />
        <span className="f5-app-id">
          <span className="f5-app-avatar">
            <img src="/icon.png" alt="" width={46} height={46} />
            <i data-online={bot.online} role="img" aria-label={presence} />
          </span>
          <span className="f5-app-name">
            <b>DropTracker.io</b>
            <span className="f5-app-badge">APP</span>
          </span>
          <span className="f5-app-add" aria-hidden>
            +
          </span>
        </span>
        {(bot.guilds !== null || bot.uptime) && (
          <span className="f5-app-stats">
            {bot.guilds !== null && (
              <span>
                <b>{formatCount(bot.guilds)}</b> {t.plural(bot.guilds, "server", "servers")}
              </span>
            )}
            {bot.uptime && (
              <span>
                <b>{bot.uptime.percent}</b>{" "}
                {bot.uptime.unit === "days"
                  ? t.plural(bot.uptime.span, "uptime, {count} day", "uptime, {count} days")
                  : t.plural(bot.uptime.span, "uptime, {count} hour", "uptime, {count} hours")}
              </span>
            )}
          </span>
        )}
      </a>
    </aside>
  );
}
