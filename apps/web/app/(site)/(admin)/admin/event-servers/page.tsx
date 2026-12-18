import type { Metadata } from "next";
import { EventServersManager } from "@/components/admin/event-servers/event-servers-manager";
import { eventServersApi } from "@/lib/api/event-servers";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Event servers" };
export const dynamic = "force-dynamic";

export default async function AdminEventServersPage() {
  await requireSuperadmin("/admin/event-servers");
  return <EventServersManager initial={await eventServersApi.list()} />;
}
