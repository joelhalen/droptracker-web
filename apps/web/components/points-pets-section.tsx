"use client";

/**
 * Points page: how pets pay.
 *
 * A member earns a pet's "New pets" points once per group. This section
 * decides what later copies (duplicates) pay: nothing (the default), every
 * pet, or only the pets the admin picks, at the new-pet rate or a flat
 * amount. It also holds the "pets owned before DropTracker" option, which
 * pays out the moment it is turned on, so it previews the payout and asks
 * for a confirm instead of saving with the rest.
 *
 * Backend: data/submissions/pet_points.py (disc).
 */

import { useEffect, useMemo, useState, useTransition } from "react";
import type {
  EventPetCategory,
  PetDuplicateMode,
  PointsBehavior,
  PriorOwnedPetsResult,
} from "@droptracker/api-types";
import {
  fetchPointsPetCatalog,
  previewPriorOwnedPets,
  savePointsSettings,
  setPriorOwnedPets,
} from "@/app/(site)/(admin)/groups/[id]/points/manage/actions";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Card } from "@/components/ui";
import { ItemDbIcon } from "@/components/item-db-icon";
import { groupPetCatalog, PetPicker } from "@/components/pet-picker";
import { QuantityInput } from "@/components/quantity-input";
import { useT } from "@/lib/i18n/areas/groups";
import { msg, rich } from "@/lib/i18n";

const field =
  "bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-osrs-gold/60";

const MODE_OPTIONS: { value: PetDuplicateMode; label: string; help: string }[] = [
  { value: "none", label: msg("Never"), help: msg("Only the first copy of each pet pays.") },
  { value: "all", label: msg("Every pet"), help: msg("Every duplicate pays.") },
  {
    value: "selected",
    label: msg("Only pets I choose"),
    help: msg("Good for paying out on rare pets but not easy ones."),
  },
];

/** Pet keys shared by the Behavior section, which must not save them. */
export const PET_BEHAVIOR_KEYS = [
  "pet_duplicates",
  "pet_duplicate_pets",
  "pet_duplicate_award",
  "pet_prior_owned",
] as const;

export function PetsSection({
  groupId,
  initial,
  newPetAward,
  disabled,
}: {
  groupId: number;
  initial: PointsBehavior;
  /** The "New pets" rule's award, for the "same as a new pet" hint. */
  newPetAward: number;
  disabled: boolean;
}) {
  const t = useT();
  const [mode, setMode] = useState<PetDuplicateMode>(initial.pet_duplicates);
  const [chosen, setChosen] = useState<Set<string>>(
    () => new Set(initial.pet_duplicate_pets.map((n) => n.toLowerCase())),
  );
  const [customAward, setCustomAward] = useState(initial.pet_duplicate_award !== null);
  const [award, setAward] = useState(initial.pet_duplicate_award ?? newPetAward);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const [catalog, setCatalog] = useState<EventPetCategory[] | null>(null);
  useEffect(() => {
    if (mode !== "selected" || catalog !== null) return;
    let cancelled = false;
    fetchPointsPetCatalog(groupId)
      .then((rows) => !cancelled && setCatalog(rows))
      .catch(() => !cancelled && setCatalog([]));
    return () => {
      cancelled = true;
    };
  }, [mode, catalog, groupId]);

  const allPets = useMemo(() => groupPetCatalog(catalog ?? []).flatMap((g) => g.pets), [catalog]);

  const save = () =>
    startTransition(async () => {
      setError(null);
      setSaved(false);
      // Send display spellings. Names already saved but missing from the
      // catalog (it failed to load) are kept as they were.
      const byKey = new Map(allPets.map((p) => [p.name.toLowerCase(), p.name]));
      const keptRaw = initial.pet_duplicate_pets.filter((n) => chosen.has(n.toLowerCase()));
      const names = [
        ...new Set([
          ...[...chosen].map((k) => byKey.get(k)).filter((n): n is string => Boolean(n)),
          ...keptRaw,
        ]),
      ];
      try {
        const result = await savePointsSettings(groupId, {
          behavior: {
            pet_duplicates: mode,
            pet_duplicate_pets: names,
            pet_duplicate_award: customAward ? award : null,
          },
        });
        setMode(result.behavior.pet_duplicates);
        setChosen(new Set(result.behavior.pet_duplicate_pets.map((n) => n.toLowerCase())));
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Pets")}</h2>
        <p className="text-osrs-parchment-dark/70 mt-0.5 text-sm">
          {t("Each member earns the New pets award once per pet. Choose what duplicates pay.")}
        </p>
      </div>

      <Card padding="p-4" className="space-y-5 text-sm">
        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-osrs-parchment mb-1 font-medium">{t("Duplicate pets")}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {MODE_OPTIONS.map((o) => (
              <label
                key={o.value}
                className={`cursor-pointer rounded border p-3 ${
                  mode === o.value
                    ? "border-osrs-gold/70 bg-osrs-gold/10"
                    : "border-osrs-bronze/30 hover:border-osrs-bronze/60"
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="pet-duplicates"
                    value={o.value}
                    checked={mode === o.value}
                    onChange={() => setMode(o.value)}
                  />
                  <span className="text-osrs-parchment font-medium">{t(o.label)}</span>
                </span>
                <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">{t(o.help)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {mode === "selected" && (
          <PetPicker
            catalog={catalog}
            chosen={chosen}
            onChange={setChosen}
            disabled={disabled}
            summary={(picked, total) =>
              t("{picked} of {total} pets pay on duplicates", { picked, total: total ?? "…" })
            }
          />
        )}

        {mode !== "none" && (
          <fieldset className="space-y-2" disabled={disabled}>
            <legend className="text-osrs-parchment mb-1 font-medium">{t("Points per duplicate")}</legend>
            <label className="flex items-center gap-2">
              <input type="radio" checked={!customAward} onChange={() => setCustomAward(false)} />
              <span>
                {rich(
                  t,
                  "Same as a new pet <hint>({points} pts, or that pet's override)</hint>",
                  { hint: (c) => <span className="text-osrs-parchment-dark/60 text-xs">{c}</span> },
                  { points: newPetAward },
                )}
              </span>
            </label>
            <label className="flex flex-wrap items-center gap-2">
              <input type="radio" checked={customAward} onChange={() => setCustomAward(true)} />
              <span>{t("A set amount")}</span>
              <QuantityInput
                min={0}
                value={award}
                disabled={disabled || !customAward}
                onChange={setAward}
                className={`${field} w-28`}
              />
              <span className="text-osrs-parchment-dark/60 text-xs">{t("pts")}</span>
            </label>
          </fieldset>
        )}

        {error && <Alert variant="error">{error}</Alert>}
        {saved && <Alert variant="success">{t("Pet settings saved.")}</Alert>}
        <button
          type="button"
          onClick={save}
          disabled={disabled || pending}
          className="bg-osrs-gold/90 text-osrs-brown-dark rounded px-4 py-2 text-sm font-semibold hover:bg-osrs-gold disabled:opacity-50"
        >
          {pending ? t("Saving…") : t("Save pet settings")}
        </button>

        <PriorOwnedPets groupId={groupId} initial={initial.pet_prior_owned} disabled={disabled} />
      </Card>
    </section>
  );
}

/* --- Pets owned before DropTracker ---------------------------------------- */

function PriorOwnedPets({
  groupId,
  initial,
  disabled,
}: {
  groupId: number;
  initial: boolean;
  disabled: boolean;
}) {
  const t = useT();
  const [enabled, setEnabled] = useState(initial);
  const [preview, setPreview] = useState<PriorOwnedPetsResult | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<void>) =>
    startTransition(async () => {
      setError(null);
      setDone(null);
      try {
        await fn();
      } catch (err) {
        setError(getErrorMessage(err));
      }
    });

  const check = () => run(async () => setPreview(await previewPriorOwnedPets(groupId)));

  const turnOn = () =>
    run(async () => {
      const result = await setPriorOwnedPets(groupId, true);
      setEnabled(true);
      setPreview(null);
      setDone(
        result.awards
          ? t("Paid {points} points to {members} for {pets}.", {
              points: result.points.toLocaleString(),
              members: t.plural(result.members, "{count} member", "{count} members"),
              pets: t.plural(result.awards, "{count} pet", "{count} pets"),
            })
          : t("Turned on. Nothing to pay right now."),
      );
    });

  const turnOff = () =>
    run(async () => {
      await setPriorOwnedPets(groupId, false);
      setEnabled(false);
      setDone(t("Turned off. Points already paid stay."));
    });

  const btn =
    "rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50";

  return (
    <div className="border-osrs-bronze/25 space-y-3 border-t pt-4">
      <div>
        <div className="text-osrs-parchment font-medium">{t("Pets owned before DropTracker")}</div>
        <p className="text-osrs-parchment-dark/60 mt-0.5 text-xs">
          {enabled
            ? t(
                "On. Pets in members' collection logs are paid once, and checked again every hour. The next copy of one of those pets counts as a duplicate.",
              )
            : t(
                "Off. A pet a member already had pays as new the first time DropTracker sees it. Turn this on to pay from their collection log instead.",
              )}
        </p>
      </div>

      {enabled ? (
        <button
          type="button"
          onClick={turnOff}
          disabled={disabled || pending}
          className={`${btn} border-osrs-bronze/40 hover:border-osrs-bronze/70 border`}
        >
          {pending ? t("Working…") : t("Turn off")}
        </button>
      ) : preview ? (
        <div className="bg-osrs-brown-dark/40 border-osrs-gold/40 space-y-3 rounded border p-3">
          {preview.awards ? (
            <>
              <p>
                {rich(
                  t,
                  "Turning this on pays <strong>{points} points</strong> to {members} for {pets} they already own.",
                  { strong: (c) => <strong className="text-osrs-gold-bright">{c}</strong> },
                  {
                    points: preview.points.toLocaleString(),
                    members: t.plural(preview.members, "{count} member", "{count} members"),
                    pets: t.plural(preview.awards, "{count} pet", "{count} pets"),
                  },
                )}
              </p>
              <ul className="text-osrs-parchment-dark/80 grid gap-1 text-xs sm:grid-cols-2">
                {preview.by_pet.slice(0, 8).map((p) => (
                  <li key={p.pet} className="flex items-center gap-1.5">
                    <ItemDbIcon itemId={p.item_id} size={18} />
                    {t("{pet}: {members} × {points} pts", {
                      pet: p.pet,
                      members: p.members,
                      points: p.points_each,
                    })}
                  </li>
                ))}
                {preview.by_pet.length > 8 && (
                  <li>
                    {t.plural(
                      preview.by_pet.length - 8,
                      "and {count} more pet",
                      "and {count} more pets",
                    )}
                  </li>
                )}
              </ul>
            </>
          ) : (
            <p>{t("No member has an unpaid pet in their collection log right now.")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={turnOn}
              disabled={disabled || pending}
              className={`${btn} bg-osrs-gold/90 text-osrs-brown-dark hover:bg-osrs-gold`}
            >
              {pending
                ? t("Working…")
                : preview.awards
                  ? t("Turn on and pay {points} points", {
                      points: preview.points.toLocaleString(),
                    })
                  : t("Turn on")}
            </button>
            <button
              type="button"
              onClick={() => setPreview(null)}
              disabled={pending}
              className={`${btn} border-osrs-bronze/40 hover:border-osrs-bronze/70 border`}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={check}
          disabled={disabled || pending}
          className={`${btn} border-osrs-gold/50 text-osrs-gold-bright hover:border-osrs-gold border`}
        >
          {pending ? t("Checking…") : t("Check what this would pay")}
        </button>
      )}

      {error && <Alert variant="error">{error}</Alert>}
      {done && <Alert variant="success">{done}</Alert>}
    </div>
  );
}
