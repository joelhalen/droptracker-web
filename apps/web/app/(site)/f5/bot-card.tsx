import type { StatusSummary } from "@/lib/known-issues";
import { getT } from "@/lib/i18n/server";
import { formatCount, toBotCard } from "../(home)/home-data";

/** Coin piles from the game, smallest to largest, for the banner. */
const COINS = [617, 1004, 995, 1004, 617];

/**
 * Our Discord bot, drawn after Discord's own profile card for it: banner,
 * overlapping avatar with a presence dot, APP badge, and the add button.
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
    <aside className="f5-bot" aria-label={t("The DropTracker Discord bot")}>
      <div className="f5-bot-card">
        <div className="f5-bot-banner" aria-hidden>
          {COINS.map((id, i) => (
            <img key={i} src={`https://www.droptracker.io/img/itemdb/${id}.png`} alt="" />
          ))}
        </div>

        <div className="f5-bot-id">
          <span className="f5-bot-avatar">
            <img src="/icon.png" alt="" width={56} height={56} />
            <i data-online={bot.online} role="img" aria-label={presence} title={presence} />
          </span>
          <div className="f5-bot-names">
            <p className="f5-bot-name">
              <b>DropTracker.io</b>
              <span className="f5-bot-badge">
                <svg viewBox="0 0 16 16" aria-hidden>
                  <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" />
                </svg>
                APP
              </span>
            </p>
            <p className="f5-bot-tag">DropTracker.io#1296</p>
          </div>
          <a
            className="f5-bot-add"
            href="/invite"
            aria-label={t("Add the bot to your Discord server")}
          >
            <span aria-hidden>+</span>
            <span className="f5-bot-add-label">{t("Add App")}</span>
          </a>
        </div>

        {(bot.guilds !== null || bot.uptime) && (
          <p className="f5-bot-stats">
            {bot.guilds !== null && (
              <span>
                <b>{formatCount(bot.guilds)}</b> {t.plural(bot.guilds, "server", "servers")}
              </span>
            )}
            {bot.uptime && (
              <span>
                <b>{bot.uptime.percent}</b>{" "}
                {bot.uptime.unit === "days"
                  ? t.plural(bot.uptime.span, "uptime, past day", "uptime, past {count} days")
                  : t.plural(bot.uptime.span, "uptime, past hour", "uptime, past {count} hours")}
              </span>
            )}
          </p>
        )}
      </div>
    </aside>
  );
}
