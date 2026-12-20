import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requireGroupAdminPage } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { WrappedDesigner } from "@/components/wrapped/wrapped-designer";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Wrapped designer") };
}

type Params = Promise<{ id: string }>;
type Search = Promise<{ year?: string }>;

/** The year a clan designs: this year through January, then last year's
 *  story stays editable until it is replaced. */
function wrappedYear(now = new Date()): number {
  return now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
}

/**
 * A clan's Wrapped designer. Group admins only, and before launch only site
 * staff: the API answers 404 to anyone else, which lands here as notFound().
 */
export default async function GroupWrappedDesignPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupAdminPage(groupId);
  const { year: asked } = await searchParams;
  const year = asked && /^\d{4}$/.test(asked) ? Number(asked) : wrappedYear();
  const state = await api.groupWrappedDesign(year, groupId);
  if (!state) notFound();
  return <WrappedDesigner groupId={groupId} year={year} initial={state} />;
}
