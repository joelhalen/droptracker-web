import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Alert } from "@/components/ui";
import { ToolsDirectory } from "@/components/tools/tools-directory";
import { FeaturedToolCard } from "@/components/tools/featured-tool";
import { FEATURED_TOOLS, LEGACY_TOOL_SECTIONS, type ToolDirectory } from "@/lib/tools-directory";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Tools"),
    description: t(
      "Tools and communities The DropTracker uses or recommends for Old School RuneScape players and clans.",
    ),
    // Staff preview for now; drop this when the page goes public.
    robots: { index: false, follow: false },
  };
}
export const dynamic = "force-dynamic";

export default async function ToolsPage() {
  // Staff preview: the Web API only answers staff and the maintainers of a
  // listing (so they can edit theirs). Going public means opening up
  // GET /tools/listings and dropping the sign-in here and `robots` above.
  await requireUser("/tools");
  const t = await getT();

  let directory: ToolDirectory | null = null;
  let loadError: string | null = null;
  try {
    directory = await api.toolListings();
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) forbidden();
    loadError = err instanceof Error ? err.message : t("Could not load the directory.");
  }

  return (
    <div className="space-y-12">
      <header className="max-w-2xl">
        <span className="bg-osrs-red/20 text-osrs-red rounded px-2 py-0.5 text-xs font-medium">
          {t("Staff preview")}
        </span>
        <h1 className="text-osrs-gold mt-2 text-4xl font-bold">{t("Tools")}</h1>
        <p className="text-osrs-parchment-dark/80 mt-3 text-lg">
          {t("Tools and communities for Old School RuneScape players and clans. Some we built, the rest we use and recommend.")}
        </p>
      </header>

      <section aria-labelledby="tools-ours" className="space-y-4">
        <h2 id="tools-ours" className="text-osrs-gold text-xl font-bold">
          {t("Made by us")}
        </h2>
        {FEATURED_TOOLS.map((tool) => (
          <FeaturedToolCard key={tool.slug} tool={tool} />
        ))}
      </section>

      <section aria-labelledby="tools-community" className="space-y-6">
        <div>
          <h2 id="tools-community" className="text-osrs-gold text-xl font-bold">
            {t("From the community")}
          </h2>
          <p className="text-osrs-parchment-dark/70 text-sm">
            {t("Not run by The DropTracker. We just use them and think you should too.")}
          </p>
        </div>
        {directory ? (
          <ToolsDirectory
            initialListings={directory.listings}
            initialSections={directory.sections ?? LEGACY_TOOL_SECTIONS}
            canAdmin={directory.can_admin}
          />
        ) : (
          <Alert>{loadError}</Alert>
        )}
      </section>
    </div>
  );
}
