"use client";

import { searchAnnouncementIcons } from "@/app/(site)/(admin)/groups/[id]/announcements/actions";
import { CardEmblem } from "@/components/announcement-preview";
import { NameSearch } from "@/components/event-task-form";
import {
  CARD_COLORS,
  CARD_ICONS,
  cardColor,
  isHexColor,
  type CardIcon,
} from "@/lib/announcement-style";
import { useT } from "@/lib/i18n/areas/groups";

const chip = (on: boolean) =>
  `rounded border transition-colors ${
    on
      ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
      : "border-osrs-bronze/40 hover:border-osrs-gold"
  }`;

/**
 * Colour and icon of the in-game pop-up card (suggestion #319). Icons are game
 * items only: the player's client draws them, so nothing is uploaded.
 */
export function AnnouncementCardStyle({
  groupId,
  color,
  onColor,
  icon,
  onIcon,
  fieldClass,
}: {
  groupId: number;
  color: string;
  onColor: (hex: string) => void;
  icon: CardIcon | null;
  onIcon: (icon: CardIcon | null) => void;
  fieldClass: string;
}) {
  const t = useT();
  const look = cardColor(color);
  const valid = isHexColor(color);
  const icons =
    icon && !CARD_ICONS.some((i) => i.id === icon.id) ? [icon, ...CARD_ICONS] : CARD_ICONS;

  return (
    <div className="space-y-3">
      <div role="group" aria-label={t("Card colour")} className="space-y-1.5">
        <span className="text-osrs-parchment-dark/70 block text-xs">{t("Card colour")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {CARD_COLORS.map((c) => {
            const on = valid && !look.custom && look.standard.kind === c.kind;
            return (
              <button
                key={c.kind}
                type="button"
                onClick={() => onColor(c.hex)}
                aria-pressed={on}
                className={`flex items-center gap-1.5 px-2 py-1 text-xs ${chip(on)}`}
              >
                <span className="size-3.5 rounded-sm" style={{ background: c.hex }} />
                {t(c.label)}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-osrs-parchment-dark/70">{t("Or your own:")}</span>
          <input
            type="color"
            aria-label={t("Pick a custom colour")}
            value={valid ? color : look.accent}
            onChange={(e) => onColor(e.target.value)}
            className="border-osrs-bronze/40 h-8 w-10 cursor-pointer rounded border bg-transparent"
          />
          <input
            aria-label={t("Custom colour code")}
            value={color}
            onChange={(e) => onColor(e.target.value.trim())}
            maxLength={7}
            spellCheck={false}
            className={`${fieldClass} max-w-28`}
          />
        </div>
        {!valid ? (
          <p className="text-xs text-red-400">{t("Write the colour like {example}.", { example: "#3d9be9" })}</p>
        ) : look.custom ? (
          <p className="text-osrs-parchment-dark/60 text-xs">
            {look.accent !== color.toLowerCase() && (
              <>{t("Lightened a little so the text on the card stays readable.")} </>
            )}
            {t(
              "Custom colours need an up-to-date plugin. Members on an older version see the closest standard colour: {color}.",
              { color: t(look.standard.label) },
            )}
          </p>
        ) : null}
      </div>

      <div role="group" aria-label={t("Card icon")} className="space-y-1.5">
        <span className="text-osrs-parchment-dark/70 block text-xs">
          {t("Card icon")}
          {icon && <span className="text-osrs-parchment"> · {icon.name}</span>}
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => onIcon(null)}
            aria-pressed={!icon}
            title={t("Standard emblem for this colour")}
            aria-label={t("Standard emblem for this colour")}
            className={`flex size-10 items-center justify-center ${chip(!icon)}`}
          >
            <CardEmblem kind={look.standard.kind} color={look.accent} className="size-6" />
          </button>
          {icons.map((i) => (
            <button
              key={i.id}
              type="button"
              onClick={() => onIcon(i)}
              aria-pressed={icon?.id === i.id}
              title={i.name}
              aria-label={i.name}
              className={`flex size-10 items-center justify-center ${chip(icon?.id === i.id)}`}
            >
              <img
                src={`/img/itemdb/${i.id}.png`}
                alt=""
                loading="lazy"
                className="size-8 object-contain"
              />
            </button>
          ))}
        </div>
        {/* Enter in the search box must not submit (publish) the form. */}
        <div
          className="max-w-xs"
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
          }}
        >
          <NameSearch
            placeholder={t("Search any item…")}
            search={(q) => searchAnnouncementIcons(groupId, q)}
            iconBase="itemdb"
            onPick={(e) => onIcon({ id: e.id, name: e.name })}
          />
        </div>
      </div>
    </div>
  );
}
