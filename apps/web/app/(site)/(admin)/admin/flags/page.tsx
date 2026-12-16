import type { Metadata } from "next";
import { FlagsManager } from "@/components/admin/flags/flags-manager";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Feature flags" };
export const dynamic = "force-dynamic";

export default async function AdminFlagsPage() {
  await requireSuperadmin("/admin/flags");
  return <FlagsManager initial={await api.adminFlags()} />;
}
