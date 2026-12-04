"use client";

/**
 * Scroll-in motion for the page below the hero.
 *
 * Anything marked `data-reveal` fades and rises into place the first time it
 * scrolls into view (`data-reveal="2"` etc. staggers siblings). The hidden
 * starting state only applies once this has mounted and put `data-anim` on the
 * page root, so without JavaScript, or with reduced motion, everything is simply
 * there.
 */
import { useEffect } from "react";
import { prefersReducedMotion } from "@/components/motion";

export function RevealOnScroll() {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const root = document.querySelector<HTMLElement>(".f5-page");
    if (!root) return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.shown = "1";
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    // Whatever is already on screen is shown before the hidden state exists,
    // so nothing visible ever blinks out.
    const fold = window.innerHeight;
    for (const el of targets) {
      if (el.getBoundingClientRect().top < fold) el.dataset.shown = "1";
      else io.observe(el);
    }
    root.dataset.anim = "1";
    return () => io.disconnect();
  }, []);
  return null;
}
