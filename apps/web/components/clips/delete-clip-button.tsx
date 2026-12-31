"use client";

/** Deletes a clip after a second click. */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteClip } from "@/app/(site)/clips/actions";
import { Button } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/account";

export function DeleteClipButton({
  clipId,
  title,
  onDeleted,
}: {
  clipId: string;
  /** Names the clip for screen readers, where there are many buttons. */
  title?: string;
  /** Without it, the page goes back to the list. */
  onDeleted?: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = () => {
    setError(null);
    startTransition(async () => {
      try {
        await deleteClip(clipId);
        if (onDeleted) onDeleted();
        else router.replace("/clips");
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't delete the clip. Please try again.")));
      }
    });
  };

  if (!asking)
    return (
      <Button
        size="xs"
        variant="ghost"
        aria-label={title && t("Delete {clip}", { clip: title })}
        onClick={() => setAsking(true)}
      >
        {t("Delete")}
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center justify-end gap-2 text-xs">
      <span role="status" className={error ? "text-osrs-red" : undefined}>
        {error ?? t("Delete for good?")}
      </span>
      <Button size="xs" variant="danger" autoFocus disabled={pending} onClick={remove}>
        {pending ? t("Deleting…") : t("Delete")}
      </Button>
      <Button size="xs" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
        {t("Cancel")}
      </Button>
    </span>
  );
}
