import type { Metadata } from "next";
import { SeasonalBoardsManager } from "@/components/admin/seasonal-boards/seasonal-boards-manager";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Seasonal boards" };
export const dynamic = "force-dynamic";

export default async function AdminSeasonalBoardsPage() {
  await requireSuperadmin("/admin/seasonal-boards");
  return <SeasonalBoardsManager initial={await api.adminLootboardSeasons()} />;
}
