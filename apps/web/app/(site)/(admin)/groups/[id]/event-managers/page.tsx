import type { Route } from "next";
import { notFound, redirect } from "next/navigation";

type Params = Promise<{ id: string }>;

/** The Event managers tab became the Roles tab (suggestion #275, phase 3):
 * Event manager is one of the group's roles now. Kept so old links land. */
export default async function EventManagersPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  redirect(`/groups/${groupId}/roles` as Route);
}
