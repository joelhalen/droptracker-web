"use client";

/** Ready-made banners for a Skill/Boss of the Week: one drawn with the boss or
 * skill on it, or the clan's own picture with the boss put on it. */
import { useEffect, useRef, useState, useTransition } from "react";
import type { BannerTemplate } from "@droptracker/api-types";
import {
  drawRaceBanner,
  fetchBannerTemplate,
  removeBannerTemplate,
  saveBannerTemplate,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { Button } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { prepareBanner } from "@/lib/event-banner";
import { useT } from "@/lib/i18n/areas/events";

const select =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1.5 text-sm outline-none";

export function RaceBannerTools({
  groupId,
  eventId,
  ready,
  onSaved,
}: {
  groupId: number | null;
  eventId: number;
  /** A boss or skill has been picked and saved. */
  ready: boolean;
  onSaved: (url: string | null) => void;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** The look just drawn, so the next one differs. */
  const [last, setLast] = useState<string | null>(null);
  const [template, setTemplate] = useState<BannerTemplate | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (groupId == null) return;
    let cancelled = false;
    fetchBannerTemplate(groupId, eventId)
      .then((tpl) => !cancelled && setTemplate(tpl))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId]);

  const run = (fn: () => Promise<void>) =>
    startTransition(async () => {
      setError(null);
      try {
        await fn();
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        setError(
          code === "small"
            ? t("That picture is too small. Use at least 800 by 320 pixels.")
            : code === "unreadable"
              ? t("That file couldn't be read. Use a PNG, JPEG or WebP picture.")
              : getErrorMessage(err, t("The banner couldn't be made. Please try again.")),
        );
      }
    });

  const draw = async (style: "plain" | "template") => {
    const res = await drawRaceBanner(groupId, eventId, { style, last });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    if (res.variant) setLast(res.variant);
    onSaved(res.banner_url);
  };

  const store = async (change: { picture?: Blob; side?: string; show_name?: boolean }) => {
    const form = new FormData();
    if (change.picture) form.set("file", change.picture, "banner.jpg");
    form.set("side", change.side ?? template?.side ?? "right");
    form.set("show_name", String(change.show_name ?? template?.show_name ?? true));
    const res = await saveBannerTemplate(groupId, eventId, form);
    if (res.ok) setTemplate(res.template);
    else setError(res.message);
    return res.ok;
  };

  if (!ready) {
    return (
      <p className="text-osrs-parchment-dark/55 text-xs">
        {t("Once the boss or skill is picked, you can have a banner made here or on the last step.")}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => draw("plain"))}>
        {pending ? t("Working on it...") : last ? t("Make another") : t("Make a banner")}
      </Button>
      <p className="text-osrs-parchment-dark/55 text-xs">
        {t("Draws one with the boss or skill on it. Press again for another look.")}
      </p>
      {groupId != null && (
        <details className="border-osrs-bronze/20 rounded border p-3">
          <summary className="cursor-pointer text-sm">{t("Use your clan's own banner")}</summary>
          <div className="mt-2 space-y-3">
            <p className="text-osrs-parchment-dark/55 text-xs">
              {t("Upload a picture with room for the boss. It is kept for your clan, so every race can use it with its own boss or skill on it.")}
            </p>
            {template && (
              <img
                src={template.url}
                alt={t("Your clan's banner")}
                className="border-osrs-bronze/30 aspect-[5/2] w-full max-w-xs rounded border object-cover"
              />
            )}
            <input
              ref={file}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = "";
                if (picked)
                  run(async () => {
                    await store({ picture: (await prepareBanner(picked)).blob });
                  });
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" disabled={pending} onClick={() => file.current?.click()}>
                {template ? t("Change picture") : t("Upload a picture")}
              </Button>
              {template && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    run(async () => {
                      const res = await removeBannerTemplate(groupId, eventId);
                      if (res.ok) setTemplate(null);
                      else setError(res.message);
                    })
                  }
                >
                  {t("Remove")}
                </Button>
              )}
            </div>
            {template && (
              <>
                <label className="flex flex-wrap items-center gap-2 text-sm">
                  {t("Boss or skill goes")}
                  <select
                    className={select}
                    value={template.side}
                    disabled={pending}
                    onChange={(e) => {
                      const side = e.target.value;
                      run(async () => {
                        await store({ side });
                      });
                    }}
                  >
                    <option value="left">{t("on the left")}</option>
                    <option value="center">{t("in the middle")}</option>
                    <option value="right">{t("on the right")}</option>
                  </select>
                </label>
                {template.side !== "center" && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={template.show_name}
                      disabled={pending}
                      onChange={(e) => {
                        const show_name = e.target.checked;
                        run(async () => {
                          await store({ show_name });
                        });
                      }}
                    />
                    {t("Write its name beside it")}
                  </label>
                )}
                <Button type="button" disabled={pending} onClick={() => run(() => draw("template"))}>
                  {pending ? t("Working on it...") : t("Use it for this race")}
                </Button>
              </>
            )}
          </div>
        </details>
      )}
      {error && <p className="text-osrs-red text-xs">{error}</p>}
    </div>
  );
}
