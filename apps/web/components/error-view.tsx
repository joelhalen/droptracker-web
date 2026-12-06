"use client";

/**
 * Shared client error boundary UI for route-group `error.tsx` files. Keeps a
 * failed data fetch from taking down the whole app and offers a retry.
 */
import { useEffect } from "react";
import { Button, buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/common";

export function ErrorView({
  error,
  reset,
  title,
  message,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  message?: string;
}) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="border-osrs-bronze/30 mx-auto max-w-lg rounded border px-6 py-12 text-center">
      <h1 className="text-osrs-gold text-2xl font-bold">{title ?? t("Something went wrong")}</h1>
      <p className="text-osrs-parchment-dark/80 mt-3 text-sm">
        {message ??
          t("We couldn't load this page. The service may be busy — try again in a moment.")}
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button variant="secondary" onClick={reset}>
          {t("Try again")}
        </Button>
        <a href="/" className={buttonVariants({ variant: "ghost" })}>
          {t("Back to home")}
        </a>
      </div>
    </div>
  );
}
