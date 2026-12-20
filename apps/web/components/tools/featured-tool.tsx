"use client";

import type { FeaturedTool } from "@/lib/tools-directory";
import { useT } from "@/lib/i18n/areas/account";

/** Wide card for one of our own projects, pinned above the directory. */
export function FeaturedToolCard({ tool }: { tool: FeaturedTool }) {
  const t = useT();
  return (
    <article className="border-osrs-gold/40 bg-osrs-surface-2 relative overflow-hidden rounded-2xl border p-6 shadow-lg sm:p-7">
      {/* Soft glow behind the logo; decoration only. */}
      <div
        aria-hidden
        className="bg-osrs-gold/10 pointer-events-none absolute -left-16 -top-16 size-64 rounded-full blur-3xl"
      />
      <div className="relative flex flex-col gap-6 md:flex-row md:items-center">
        <img
          src={tool.logo}
          alt=""
          width={96}
          height={96}
          className="size-20 shrink-0 rounded-2xl sm:size-24"
        />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <span className="text-osrs-gold text-xs font-semibold uppercase tracking-wider">
              {t(tool.kicker)}
            </span>
            <h3 className="text-osrs-gold-bright mt-0.5 text-2xl font-bold">{tool.name}</h3>
          </div>
          <p className="text-osrs-parchment-dark/90 max-w-2xl">
            {t(tool.summary)} <span className="text-osrs-parchment font-medium">{t(tool.note)}</span>
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {tool.features.map((f) => (
              <li
                key={f}
                className="border-osrs-bronze/40 bg-osrs-surface-1/60 text-osrs-parchment-dark/80 rounded-full border px-2.5 py-0.5 text-xs"
              >
                {t(f)}
              </li>
            ))}
          </ul>
        </div>
        <a
          href={tool.href}
          target="_blank"
          rel="noopener noreferrer"
          className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold-bright shrink-0 self-start rounded-lg px-4 py-2 text-sm font-semibold transition-colors md:self-center"
        >
          {t(tool.cta)} <span aria-hidden>↗</span>
        </a>
      </div>
    </article>
  );
}
