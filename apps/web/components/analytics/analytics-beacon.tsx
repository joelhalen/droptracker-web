"use client";

/** Records page views for product analytics (lib/analytics.ts). Renders nothing. */
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { flush, trackPageView } from "@/lib/analytics";

export function AnalyticsBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname) trackPageView(pathname);
  }, [pathname]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush(true);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  return null;
}
