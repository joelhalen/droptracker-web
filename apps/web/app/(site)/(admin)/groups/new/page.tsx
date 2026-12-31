import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { resumeStep } from "@/lib/group-setup-presets";
import { SiteGroupSetup } from "@/components/setup/group-setup-site";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Create a group") };
}

export default async function NewGroupPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; step?: string }>;
}) {
  await requireUser("/groups/new");
  const t = await getT();
  // Resume support: the wizard stamps ?group&step after the group is created
  // so a refresh/remount drops back into the configuration steps.
  const params = await searchParams;
  const groupId = params.group ? Number(params.group) : null;
  const resuming = groupId != null && Number.isFinite(groupId) && groupId > 0 ? groupId : null;
  // The wizard writes its answers over the group's settings. An old link to a
  // clan that finished setting up long ago goes to its admin page instead.
  if (resuming != null) {
    const setup = await api.groupSetupStatus(resuming).catch(() => null);
    if (setup && !setup.onboarding) redirect(`/groups/${resuming}/admin`);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-osrs-gold text-2xl font-bold">{t("Create a group")}</h1>
        <p className="text-osrs-parchment-dark/70 text-sm">
          {t(
            "Three short steps: connect your clan, choose what to post, and pick where it goes.",
          )}
        </p>
      </div>
      <SiteGroupSetup
        initialGroupId={resuming}
        initialStep={resumeStep(params.step, resuming != null)}
      />
    </div>
  );
}
