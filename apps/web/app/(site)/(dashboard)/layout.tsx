import type { Route } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

// Authed shell. `requireUser` redirects unauthenticated visitors to sign-in.
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/dashboard");
  const t = await getT();

  const tabs = [
    { href: "/dashboard", label: t("My accounts") },
    { href: "/clips", label: t("My clips") },
    { href: "/settings", label: t("Settings") },
    { href: "/submit", label: t("Submit a drop") },
    { href: "/tickets", label: t("My tickets") },
    { href: "/api-keys", label: t("API access") },
  ] as const;

  return (
    <div className="grid gap-8 md:grid-cols-[12rem_1fr]">
      <aside>
        <nav className="flex flex-col gap-1 text-sm">
          {tabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href as Route}
              className="hover:bg-osrs-bronze/30 rounded px-3 py-2 transition-colors"
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </aside>
      <section>{children}</section>
    </div>
  );
}
