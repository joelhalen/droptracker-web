import type { Metadata } from "next";
import { requireGroupAdminPage } from "@/lib/auth";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { AnnouncementComposer } from "@/components/announcement-composer";
import { AnnouncementList } from "@/components/announcement-list";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Announcements") };
}

type Params = Promise<{ id: string }>;

export default async function GroupAnnouncementsPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  await requireGroupAdminPage(groupId); // web64a: event managers only reach Events
  if (!Number.isFinite(groupId)) notFound();
  const t = await getT();

  const [existing, group, config] = await Promise.all([
    api.announcements(`group:${groupId}`),
    api.group(groupId).catch(() => null),
    api.groupConfig(groupId).catch(() => null),
  ]);
  // null = couldn't tell (config unreachable): leave Discord on and let the
  // backend's own check have the final say.
  const discordChannelSet = config ? Boolean(config.announcements_channel_id) : null;

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <section>
        <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
          {t("New announcement")}
        </h2>
        <AnnouncementComposer
          groupId={groupId}
          groupName={group?.name ?? null}
          discordChannelSet={discordChannelSet}
        />
      </section>

      <section>
        <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">{t("Published")}</h2>
        <AnnouncementList items={existing.items} groupId={groupId} />
      </section>
    </div>
  );
}
