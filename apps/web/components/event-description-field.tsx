"use client";

/**
 * The event's description and banner, shared by the guided setup and the
 * General tab. Both also go on the Discord event, so the field says what fits
 * there and offers the server's own emojis.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import type { DiscordEmoji } from "@droptracker/api-types";
import {
  listEventEmojis,
  removeEventBanner,
  uploadEventBanner,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { EmojiText } from "@/components/emoji-text";
import { RaceBannerTools } from "@/components/race-banner";
import { Button } from "@/components/ui";
import { emojiUrl, splitEmoji } from "@/lib/emoji-text";
import { getErrorMessage } from "@/lib/errors";
import { bannerForm, prepareBanner, type PreparedBanner } from "@/lib/event-banner";
import { useT } from "@/lib/i18n/areas/events";

/** What a Discord event's text can hold. */
export const DISCORD_DESCRIPTION_MAX = 1000;

const COMMON = [..."⚔🛡🏆🥇🥈🥉👑💰💎🎁🎉🔥⭐✨💀🐉🐍🦴🐾🎯🎲🗡🏹🔮📅⏰📣📌✅❌❗❓💪👀🙌🍀🎣🪓⛏🌿"].filter(
  (c) => c !== "\uFE0F",
);

export function EventDescriptionField({
  groupId,
  eventId,
  value,
  onChange,
  rows = 4,
  className,
  setting,
}: {
  groupId: number | null;
  /** null while the event is still being created. */
  eventId: number | null;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  className: string;
  setting?: string;
}) {
  const t = useT();
  const area = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [server, setServer] = useState<DiscordEmoji[] | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (!open || server !== null) return;
    let cancelled = false;
    listEventEmojis(groupId, eventId)
      .then((r) => {
        if (cancelled) return;
        setServer(r.emojis);
        setStale(r.stale);
      })
      .catch(() => !cancelled && setServer([]));
    return () => {
      cancelled = true;
    };
  }, [open, server, groupId, eventId]);

  const insert = (text: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const needle = filter.trim().toLowerCase();
  const shown = (server ?? []).filter((e) => e.name.toLowerCase().includes(needle));
  const hasCustom = splitEmoji(value).some((p) => typeof p !== "string");
  const over = value.length - DISCORD_DESCRIPTION_MAX;

  return (
    <div data-setting={setting} className="text-sm">
      <div className="mb-1 flex items-end justify-between gap-2">
        <label htmlFor="event-description" className="text-osrs-parchment-dark/70 text-xs">
          {t("Description (optional)")}
        </label>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="border-osrs-bronze/40 hover:border-osrs-gold/60 rounded border px-2 py-0.5 text-xs"
        >
          🙂 {t("Add emoji")}
        </button>
      </div>
      <textarea
        id="event-description"
        ref={area}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        className={className}
      />
      {open && (
        <div className="border-osrs-bronze/30 bg-osrs-surface-1 mt-1 space-y-2 rounded border p-2">
          <div className="flex flex-wrap gap-0.5">
            {COMMON.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => insert(c)}
                className="hover:bg-osrs-bronze/25 size-8 rounded text-lg leading-none"
              >
                {c}
              </button>
            ))}
          </div>
          <div className="border-osrs-bronze/20 space-y-1 border-t pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-osrs-parchment-dark/70 text-xs">{t("From your server")}</span>
              {(server?.length ?? 0) > 12 && (
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={t("Search emojis")}
                  aria-label={t("Search emojis")}
                  className="border-osrs-bronze/40 bg-osrs-brown-dark/40 rounded border px-2 py-0.5 text-xs"
                />
              )}
            </div>
            {server === null ? (
              <p className="text-osrs-parchment-dark/50 text-xs">{t("Loading...")}</p>
            ) : shown.length > 0 ? (
              <div className="flex max-h-36 flex-wrap gap-0.5 overflow-y-auto">
                {shown.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    title={`:${e.name}:`}
                    onClick={() => insert(`<${e.animated ? "a" : ""}:${e.name}:${e.id}>`)}
                    className="hover:bg-osrs-bronze/25 flex size-8 items-center justify-center rounded"
                  >
                    <img
                      src={emojiUrl(e.id, e.animated)}
                      alt={`:${e.name}:`}
                      loading="lazy"
                      className="size-6 object-contain"
                    />
                  </button>
                ))}
              </div>
            ) : needle ? (
              <p className="text-osrs-parchment-dark/50 text-xs">{t("No emoji by that name.")}</p>
            ) : stale ? (
              <p className="text-osrs-parchment-dark/50 text-xs">
                {t("The bot is still reading your server's emojis.")}{" "}
                <button
                  type="button"
                  onClick={() => setServer(null)}
                  className="text-osrs-gold underline"
                >
                  {t("Try again")}
                </button>
              </p>
            ) : (
              <p className="text-osrs-parchment-dark/50 text-xs">
                {t("Your server has no emojis of its own, or the bot can't see them.")}
              </p>
            )}
          </div>
        </div>
      )}
      {hasCustom && (
        <p className="border-osrs-bronze/25 mt-1 max-h-40 overflow-y-auto rounded border px-2 py-1.5 whitespace-pre-line">
          <EmojiText>{value}</EmojiText>
        </p>
      )}
      <p
        className={`mt-1 text-xs ${over > 0 ? "text-osrs-gold" : "text-osrs-parchment-dark/55"}`}
      >
        {over > 0
          ? t(
              "The Discord event shows the first 1,000 characters, so the last {count} are only on the event page.",
              { count: over },
            )
          : t("Shown on the event page and on the Discord event.")}
      </p>
    </div>
  );
}

export function EventBannerField({
  url,
  onPick,
  onRemove,
  setting,
}: {
  url: string | null;
  onPick: (banner: PreparedBanner) => Promise<void> | void;
  onRemove: () => Promise<void> | void;
  setting?: string;
}) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const pick = (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    startTransition(async () => {
      setError(null);
      try {
        await onPick(await prepareBanner(file));
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        setError(
          code === "small"
            ? t("That picture is too small. Use at least 800 by 320 pixels.")
            : code === "unreadable"
              ? t("That file couldn't be read. Use a PNG, JPEG or WebP picture.")
              : getErrorMessage(err, t("The banner couldn't be saved. Please try again.")),
        );
      }
    });
  };

  return (
    <div data-setting={setting} className="space-y-1.5 text-sm">
      <span className="text-osrs-parchment-dark/70 block text-xs">{t("Banner (optional)")}</span>
      {url && (
        <img
          src={url}
          alt={t("The event's banner")}
          className="border-osrs-bronze/30 aspect-[5/2] w-full max-w-lg rounded border object-cover"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => pick(e.target.files?.[0])}
          className="hidden"
        />
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {pending ? t("Saving...") : url ? t("Change picture") : t("Upload a picture")}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  await onRemove();
                } catch (err) {
                  setError(getErrorMessage(err, t("The banner couldn't be removed.")));
                }
              })
            }
          >
            {t("Remove")}
          </Button>
        )}
      </div>
      <p className="text-osrs-parchment-dark/55 text-xs">
        {t(
          "Shown on the event page and the Discord event. 800 by 320 pixels fits exactly; other shapes are cropped to the middle.",
        )}
      </p>
      {error && <p className="text-osrs-red text-xs">{error}</p>}
    </div>
  );
}

/** The banner of a saved event: each change is stored at once. */
export function SavedEventBanner({
  groupId,
  eventId,
  url,
  onSaved,
  setting,
  race,
}: {
  groupId: number | null;
  eventId: number;
  url: string | null;
  onSaved: (url: string | null) => void;
  setting?: string;
  /** A Skill/Boss of the Week: also offer ready-made banners. */
  race?: { ready: boolean };
}) {
  return (
    <div className="space-y-2">
    <EventBannerField
      setting={setting}
      url={url}
      onPick={async (banner) => {
        const res = await uploadEventBanner(groupId, eventId, bannerForm(banner));
        onSaved(res.banner_url);
      }}
      onRemove={async () => {
        const res = await removeEventBanner(groupId, eventId);
        onSaved(res.banner_url);
      }}
    />
    {race && (
      <RaceBannerTools groupId={groupId} eventId={eventId} ready={race.ready} onSaved={onSaved} />
    )}
    </div>
  );
}
