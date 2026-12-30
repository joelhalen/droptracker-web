import type { StatusSummary } from "@/lib/known-issues";
import { getT } from "@/lib/i18n/server";
import { DiscordIcon } from "@/components/icons";
import { DropRate } from "../(home)/hero";
import { ONLINE_WINDOW_LABEL, formatCount, toBotCard, toPlatformPulse } from "../(home)/home-data";

/**
 * What is running right now, in one strip above the headline: drops per second
 * off the live stream, players online, and our Discord bot with its servers
 * and uptime. The avatar's dot is the bot's own presence.
 *
 * A figure nobody has recorded is left out, never guessed. With no backend at
 * all, what remains is the drop rate, which the browser counts for itself.
 */
export async function LivePanel({ status }: { status: StatusSummary | null }) {
  const t = await getT();
  const bot = toBotCard(status);
  const online = toPlatformPulse(status)?.playersOnline ?? null;
  const presence = bot?.online ? t("Online") : t("Offline");

  return (
    <div className="f5-live" data-bot={bot ? "" : undefined}>
      {bot && (
        <span className="f5-live-bot" title={`${t("The DropTracker Discord bot")}: ${presence}`}>
          <img src="/icon.png" alt="" width={40} height={40} />
          <i
            data-online={bot.online}
            role="img"
            aria-label={`${t("The DropTracker Discord bot")}: ${presence}`}
          />
        </span>
      )}
      <dl className="f5-live-stats">
        <DropRate />
        {online !== null && (
          <div title={t(ONLINE_WINDOW_LABEL)}>
            <dt>{t("players online")}</dt>
            <dd>{formatCount(online)}</dd>
          </div>
        )}
        {bot && bot.guilds !== null && (
          <div>
            <dt>{t.plural(bot.guilds, "server", "servers")}</dt>
            <dd>{formatCount(bot.guilds)}</dd>
          </div>
        )}
        {bot?.uptime && (
          <div>
            <dt>
              {bot.uptime.unit === "days"
                ? t.plural(bot.uptime.span, "uptime, {count} day", "uptime, {count} days")
                : t.plural(bot.uptime.span, "uptime, {count} hour", "uptime, {count} hours")}
            </dt>
            <dd>{bot.uptime.percent}</dd>
          </div>
        )}
      </dl>
      <span className="f5-live-links">
        {bot && (
          <a
            className="f5-live-add"
            href="/invite"
            aria-label={t("Add the bot to your Discord server")}
          >
            <b aria-hidden>+</b> <span>{t("Add bot")}</span>
          </a>
        )}
        <a href="/discord" aria-label={t("Join our Discord server")}>
          <DiscordIcon className="" />
          <span>{t("Join Discord")}</span>
        </a>
      </span>
    </div>
  );
}
