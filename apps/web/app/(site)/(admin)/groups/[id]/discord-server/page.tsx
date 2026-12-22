import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DiscordServerSettings } from "@/components/discord-server/discord-server-settings";
import { api } from "@/lib/api";
import { requireGroupPermissionPage } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Discord server") };
}

type Params = Promise<{ id: string }>;

/** GuildTracker settings for the clan's Discord server. Hidden (404) unless
 * it is switched on for this viewer; staff only while it is being tried out. */
export default async function GroupDiscordServerPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupPermissionPage(groupId, "settings.edit");
  const server = await api.discordServer(groupId);
  if (!server.available) notFound();
  return <DiscordServerSettings groupId={groupId} initial={server} />;
}
