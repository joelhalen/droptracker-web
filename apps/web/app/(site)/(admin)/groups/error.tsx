"use client";

import { ErrorView } from "@/components/error-view";
import { useT } from "@/lib/i18n/areas/groups";

export default function GroupAdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();
  return (
    <ErrorView
      error={error}
      reset={reset}
      title={t("Couldn't load group admin")}
      message={t("We couldn't reach this group's data. Try again, or head back to your dashboard.")}
    />
  );
}
