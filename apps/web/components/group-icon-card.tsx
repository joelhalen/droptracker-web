"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/groups";
import { removeGroupIcon, uploadGroupIcon } from "@/app/(site)/(admin)/groups/[id]/settings/actions";

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/gif,image/webp";

/**
 * Group icon uploader. Rendered at the top of the "Group profile" section of
 * the settings page, styled like one of its fields (label, help, control)
 * rather than as a card of its own. The icon shows on the public group
 * profile, in Discord notification embeds, and as the social preview image
 * when the group's pages are shared.
 */
export function GroupIconPanel({
  groupId,
  initialIconUrl,
}: {
  groupId: number;
  initialIconUrl?: string;
}) {
  const t = useT();
  const [iconUrl, setIconUrl] = useState(initialIconUrl);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  function onPick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > MAX_BYTES) {
      setError(t("Icons are capped at 2 MB — try a smaller image."));
      return;
    }
    const form = new FormData();
    form.set("file", file);
    startTransition(async () => {
      try {
        const res = await uploadGroupIcon(groupId, form);
        setIconUrl(res.icon_url);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't upload the icon. Please try again.")));
      }
    });
  }

  function onRemove() {
    setError(null);
    startTransition(async () => {
      try {
        await removeGroupIcon(groupId);
        setIconUrl(undefined);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't remove the icon. Please try again.")));
      }
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        {/* Plain <img>: uploaded GIFs stay animated (next/image would re-encode). */}
        {iconUrl ? (
          <img
            src={iconUrl}
            alt={t("Group icon")}
            width={64}
            height={64}
            className="border-osrs-bronze/40 size-16 rounded-lg border object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="border-osrs-bronze/40 text-osrs-parchment-dark/50 flex size-16 items-center justify-center rounded-lg border border-dashed text-2xl"
          >
            ◇
          </div>
        )}
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{t("Group icon")}</span>
          <span className="text-osrs-parchment-dark/60 block text-xs">
            {t(
              "Shown on your group page, Discord notifications, and link previews. PNG, JPEG, GIF, or WEBP up to 2 MB.",
            )}
          </span>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              onPick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            type="button"
            disabled={pending}
            onClick={() => fileInput.current?.click()}
          >
            {pending ? t("Working…") : iconUrl ? t("Replace icon") : t("Upload icon")}
          </Button>
          {iconUrl && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              disabled={pending}
              onClick={onRemove}
            >
              {t("Remove")}
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-osrs-red mt-3 text-sm">{error}</p>}
    </div>
  );
}
