"use client";

import { ErrorView } from "@/components/error-view";
import { useT } from "@/lib/i18n/areas/account";

export default function DashboardError({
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
      title={t("Couldn't load your dashboard")}
      message={t("We couldn't reach your account data. Try again, or sign out and back in if this persists.")}
    />
  );
}
