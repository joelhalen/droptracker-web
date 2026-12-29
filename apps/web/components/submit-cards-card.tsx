"use client";

/**
 * The clan's Submit cards (suggestion #307): messages the bot keeps in Discord
 * channels, each with a button members press to send an entry. Up to ten, each
 * with its own channel, title, text, button label and colour. Rendered inside
 * the "Discord channels" settings section, but saved card by card rather than
 * with the page's Save button, because cards are rows and not config keys.
 */
import { useEffect, useState, useTransition } from "react";
import type { SubmitCard, SubmitCardInput, SubmitCardList } from "@droptracker/api-types";
import { changeSubmitCard, fetchGroupDiscordChannels } from "@/app/(site)/(admin)/groups/[id]/settings/actions";
import { DiscordChannelPicker } from "@/components/discord-channel-picker";
import { Alert, Badge, Button, Input, Textarea } from "@/components/ui";
import type { DiscordChannel } from "@/lib/api";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/groups";

const EMPTY: SubmitCardInput = { channel_id: "", title: "", message: "", button_label: "", color: "" };
const DEFAULT_COLOR = "#c8aa6e";

function toInput({ channel_id, title, message, button_label, color }: SubmitCard): SubmitCardInput {
  return { channel_id, title, message, button_label, color };
}

export function SubmitCardsPanel({ groupId, initial }: { groupId: number; initial: SubmitCardList | null }) {
  const t = useT();
  const [list, setList] = useState<SubmitCardList>(initial ?? { cards: [], limit: 10 });
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  /** The card being edited, "new", or null. One at a time. */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    fetchGroupDiscordChannels(groupId)
      .then((res) => active && setChannels(res.channels))
      .catch(() => {
        /* the picker falls back to a typed id when the list is empty */
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  function run(cardId: number | null, card: SubmitCardInput | null) {
    setError(null);
    startTransition(async () => {
      try {
        setList(await changeSubmitCard(groupId, cardId, card));
        setEditing(null);
        setRemoving(null);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the card. Please try again.")));
      }
    });
  }

  const channelName = (id: string) => {
    const name = channels.find((c) => c.id === id)?.name;
    return name ? `#${name}` : t("Unknown channel ({id})", { id });
  };

  if (!initial) return <Alert variant="error">{t("Couldn't load your Submit cards. Reload the page to try again.")}</Alert>;

  return (
    <div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{t("Submit cards")}</span>
          <span className="text-osrs-parchment-dark/60 block text-xs">
            {t(
              "Cards with a button members press to send a drop, PB or other entry. Give each its own channel and wording, such as one for your bingo and one for SOTW. Every card accepts every kind of entry. Changes reach Discord within a minute or two.",
            )}
          </span>
        </div>
        <Button
          variant="secondary"
          size="sm"
          type="button"
          disabled={pending || editing === "new" || list.cards.length >= list.limit}
          onClick={() => setEditing("new")}
        >
          {t("Add a card")}
        </Button>
      </div>

      {list.cards.length >= list.limit && (
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
          {t("You have all {limit} cards. Remove one to add another.", { limit: list.limit })}
        </p>
      )}
      {error && <p role="alert" className="text-osrs-red mt-3 text-sm">{error}</p>}

      <ul className="mt-4 space-y-3">
        {list.cards.map((card) => (
          <li key={card.id} className="border-osrs-bronze/30 rounded border p-3">
            {editing === card.id ? (
              <CardForm
                start={toInput(card)}
                channels={channels}
                pending={pending}
                onSave={(input) => run(card.id, input)}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <span
                  aria-hidden
                  className="border-osrs-bronze/40 h-8 w-1.5 shrink-0 rounded-sm border"
                  style={card.color ? { backgroundColor: card.color } : undefined}
                />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{card.title || t("Submit an entry")}</span>
                  <span className="text-osrs-parchment-dark/60 block truncate text-xs">
                    {channelName(card.channel_id)}
                  </span>
                </div>
                {!card.posted && <Badge>{t("Not posted yet")}</Badge>}
                <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={() => setEditing(card.id)}>
                  {t("Edit")}
                </Button>
                {removing === card.id ? (
                  <>
                    <Button variant="danger" size="sm" type="button" disabled={pending} onClick={() => run(card.id, null)}>
                      {t("Remove from Discord")}
                    </Button>
                    <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={() => setRemoving(null)}>
                      {t("Cancel")}
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={() => setRemoving(card.id)}>
                    {t("Remove")}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
        {editing === "new" && (
          <li className="border-osrs-bronze/30 rounded border p-3">
            <CardForm
              start={EMPTY}
              channels={channels}
              pending={pending}
              onSave={(input) => run(null, input)}
              onCancel={() => setEditing(null)}
            />
          </li>
        )}
      </ul>
    </div>
  );
}

function CardForm({
  start,
  channels,
  pending,
  onSave,
  onCancel,
}: {
  start: SubmitCardInput;
  channels: DiscordChannel[];
  pending: boolean;
  onSave: (card: SubmitCardInput) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [card, setCard] = useState(start);
  const set = (patch: Partial<SubmitCardInput>) => setCard((c) => ({ ...c, ...patch }));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="mb-1 block text-sm font-medium">{t("Channel")}</span>
          <DiscordChannelPicker
            channels={channels}
            value={card.channel_id}
            onChange={(channel_id) => set({ channel_id })}
            disabled={pending}
          />
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t("Title")}</span>
          <Input
            value={card.title}
            maxLength={100}
            placeholder={t("Submit an entry")}
            onChange={(e) => set({ title: e.target.value })}
            disabled={pending}
            className="w-full"
          />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{t("Text")}</span>
        <Textarea
          value={card.message}
          maxLength={1000}
          rows={4}
          placeholder={t(
            "Got a drop, a personal best or a collection log slot the plugin didn't catch? Tap Submit, fill in what you got and add your screenshot.",
          )}
          onChange={(e) => set({ message: e.target.value })}
          disabled={pending}
          className="w-full"
        />
        <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
          {t("Discord formatting works here. Leave any field blank for the default.")}
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{t("Button label")}</span>
          <Input
            value={card.button_label}
            maxLength={80}
            placeholder={t("Submit")}
            onChange={(e) => set({ button_label: e.target.value })}
            disabled={pending}
            className="w-full"
          />
        </label>
        <div>
          <span className="mb-1 block text-sm font-medium">{t("Color")}</span>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={t("Color")}
              value={card.color || DEFAULT_COLOR}
              onChange={(e) => set({ color: e.target.value })}
              disabled={pending}
              className="border-osrs-bronze/40 h-9 w-14 cursor-pointer rounded border bg-transparent"
            />
            {card.color ? (
              <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={() => set({ color: "" })}>
                {t("No color")}
              </Button>
            ) : (
              <span className="text-osrs-parchment-dark/60 text-xs">{t("No color")}</span>
            )}
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" type="button" disabled={pending || !card.channel_id.trim()} onClick={() => onSave(card)}>
          {pending ? t("Saving…") : t("Save card")}
        </Button>
        <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </div>
  );
}
