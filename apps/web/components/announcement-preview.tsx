"use client";

import { HiddenOnError, PreviewText } from "@/components/embed-editor";
import {
  DEFAULT_CARD_COLOR,
  cardColor,
  cardShades,
  type CardIcon,
  type CardKind,
} from "@/lib/announcement-style";
import type { Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

/**
 * Live previews for the announcement composer: the Discord post (styled like
 * the embed builder's preview) and what members see in game.
 */

export type AnnouncementEmbedDraft = {
  title: string;
  body: string;
  color: string;
  url: string;
  thumbnail: string;
  image: string;
  footer: string;
  timestamp: boolean;
  /** The ping line above the embed, already resolved to names. */
  pings: string[];
};

function timeText(t: Translator): string {
  const now = new Date();
  return t("Today at {time}", {
    time: `${now.getHours().toString().padStart(2, "0")}:${now
      .getMinutes()
      .toString()
      .padStart(2, "0")}`,
  });
}

export function AnnouncementDiscordPreview({ draft }: { draft: AnnouncementEmbedDraft }) {
  const stripColor = /^#[0-9a-fA-F]{6}$/.test(draft.color) ? draft.color : "#c8aa6e";
  const t = useT();
  const when = timeText(t);
  // Discord caps an embed description at 4096; the backend sends 4000.
  const body = draft.body.length > 4000 ? draft.body.slice(0, 4000) : draft.body;

  return (
    <div className="rounded-lg bg-[#313338] p-4 font-sans">
      <div className="flex items-start gap-3">
        <div className="bg-osrs-gold/90 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg">
          <img src="/logo.png" alt="DropTracker" className="h-6 w-6" />
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="font-medium text-white">DropTracker</span>
            <span className="rounded bg-[#5865f2] px-1 text-[10px] font-semibold text-white">
              APP
            </span>
            <span className="text-xs text-[#949ba4]">{when}</span>
          </div>
          {draft.pings.length > 0 && (
            <div className="mt-0.5 flex flex-wrap gap-1 text-sm">
              {draft.pings.map((p) => (
                <span key={p} className="rounded bg-[#5865f2]/30 px-0.5 text-[#c9cdfb]">
                  {p}
                </span>
              ))}
            </div>
          )}
          <div
            className="mt-1 grid max-w-[520px] grid-cols-1 rounded border-l-4 bg-[#2b2d31] py-3 pr-4 pl-3"
            style={{ borderLeftColor: stripColor }}
          >
            <div className="flex gap-4">
              <div className="min-w-0 grow break-words">
                <div
                  className={`text-[15px] font-semibold ${
                    draft.url.trim() ? "text-[#00a8fc] hover:underline" : "text-white"
                  }`}
                >
                  {draft.title.trim() || <span className="text-[#949ba4]">{t("Title")}</span>}
                </div>
                <div className="mt-1 text-sm leading-snug text-[#dbdee1]">
                  {body.trim() ? (
                    <PreviewText text={body} useSamples={false} />
                  ) : (
                    <span className="text-[#949ba4]">{t("Your announcement text")}</span>
                  )}
                </div>
              </div>
              {draft.thumbnail.trim() && (
                <HiddenOnError
                  src={draft.thumbnail}
                  className="h-16 w-16 shrink-0 rounded object-contain"
                />
              )}
            </div>
            {draft.image.trim() && (
              <HiddenOnError src={draft.image} className="mt-3 max-h-64 w-full rounded object-cover" />
            )}
            {(draft.footer.trim() || draft.timestamp) && (
              <div className="mt-2 flex items-center gap-1 text-[11px] text-[#949ba4]">
                {draft.footer.trim() && <span>{draft.footer}</span>}
                {draft.timestamp && (
                  <span>
                    {draft.footer.trim() ? "• " : ""}
                    {when}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The emblem the plugin draws when the card has no item icon: its
 * PopupGlyphs shapes on the same 22px square, drop shadow included. */
export function CardEmblem({
  kind,
  color,
  className,
}: {
  kind: CardKind;
  color: string;
  className?: string;
}) {
  const shape = emblemShape(kind);
  return (
    <svg viewBox="0 0 22 22" className={className} aria-hidden>
      <g transform="translate(1 1)" fill="#000" stroke="#000" strokeWidth="0">
        {shape}
      </g>
      <g fill={color} stroke={color} strokeWidth="0">
        {shape}
      </g>
    </svg>
  );
}

/** A 3x3 bingo board with some cells filled. */
function boardCells(filled: number[]) {
  return Array.from({ length: 9 }, (_, i) => (
    <rect
      key={i}
      x={3 + (i % 3) * 6}
      y={3 + Math.floor(i / 3) * 6}
      width="4"
      height="4"
      opacity={filled.includes(i) ? 1 : 0.35}
    />
  ));
}

function emblemShape(kind: CardKind) {
  switch (kind) {
    case "COMPLETE":
      return (
        <polyline
          points="4,11 8,15 17,5"
          fill="none"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case "BOARD":
      return (
        <>
          <rect x="2" y="2" width="18" height="18" rx="2" fill="none" strokeWidth="2" />
          <circle cx="6.5" cy="6.5" r="1.5" />
          <circle cx="11.5" cy="11.5" r="1.5" />
          <circle cx="15.5" cy="15.5" r="1.5" />
        </>
      );
    case "TILE":
      return boardCells([4]);
    case "LINE":
      return boardCells([3, 4, 5]);
    case "BLACKOUT":
      return boardCells([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    case "LEAD":
      return (
        <>
          <polygon points="2,15 2,6 6,11 11,4 15,11 20,6 20,15" />
          <rect x="2" y="16" width="19" height="2" />
        </>
      );
    case "ENDED":
      return (
        <>
          <rect x="4" y="2" width="2" height="18" />
          <path d="M6 2h3v3h-3zM12 2h3v3h-3zM18 2h1v3h-1zM9 5h3v3h-3zM15 5h3v3h-3zM6 8h3v3h-3zM12 8h3v3h-3zM18 8h1v3h-1z" />
          <rect x="6" y="2" width="13" height="9" fill="none" strokeWidth="1.5" />
        </>
      );
    case "PROGRESS":
      return (
        <>
          <rect x="2" y="14" width="3" height="6" />
          <rect x="9" y="8" width="3" height="12" />
          <rect x="16" y="2" width="3" height="18" />
        </>
      );
    case "STARTED":
      return (
        <>
          <rect x="4" y="2" width="2" height="18" />
          <polygon points="6,2 19,6 6,11" />
        </>
      );
  }
}

/**
 * What the plugin draws (default "Chat + text pop-ups" display): the slim
 * banner at the top of the game screen — the clan's name over the title, in
 * the chosen colour with the chosen icon (a flag on blue by default) — and the
 * full message as a `[DropTracker]` line in the chatbox. Mirrors `services/plugin_notifications.clan_announcement_envelope`
 * and the plugin's BannerRenderer; the banner cuts long titles short, the
 * chat line wraps.
 */
export function AnnouncementInGamePreview({
  groupName,
  title,
  message,
  popup = true,
  color = DEFAULT_CARD_COLOR,
  icon = null,
}: {
  groupName: string;
  title: string;
  message: string;
  /** False: the chat line alone. */
  popup?: boolean;
  /** The card's colour as chosen, #rrggbb. */
  color?: string;
  /** The item on the card; null = the colour's emblem. */
  icon?: CardIcon | null;
}) {
  const t = useT();
  const { accent, standard } = cardColor(color);
  const shades = cardShades(accent);
  const text = `${groupName}: ${message || title || "…"}`;
  return (
    <div className="space-y-2">
      {popup && (
        <div
          className="relative flex h-10 w-full max-w-[340px] items-stretch border border-black text-[12px] shadow-lg"
          style={{ background: shades.body, borderTopColor: accent }}
        >
          <div
            className="flex w-10 shrink-0 items-center justify-center border-r"
            style={{ background: shades.block, borderRightColor: accent }}
          >
            {icon ? (
              <img
                src={`/img/itemdb/${icon.id}.png`}
                alt={icon.name}
                className="size-8 object-contain"
              />
            ) : (
              <CardEmblem kind={standard.kind} color={shades.emblem} className="size-[22px]" />
            )}
          </div>
          <div className="min-w-0 px-2 py-0.5 leading-tight">
            <div className="truncate text-[10px] tracking-wide uppercase" style={{ color: accent }}>
              {groupName} announcement
            </div>
            <div className="truncate font-bold text-[#efe6d2]">{title || t("Title")}</div>
          </div>
          {/* The time left on screen, running down. */}
          <div
            className="absolute bottom-0 left-10 h-0.5 w-3/5"
            style={{ background: accent, opacity: 0.6 }}
          />
        </div>
      )}
      <div className="rounded bg-black/70 px-2 py-1.5 font-mono text-[12px] text-white">
        <span className="text-[#ef1020]">[</span>
        DropTracker
        <span className="text-[#ef1020]">] </span>
        {text}
      </div>
    </div>
  );
}
