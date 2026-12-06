import { notFound } from "next/navigation";
import { requireGroupAdminPage } from "@/lib/auth";
import { api } from "@/lib/api";
import { ManualSubmissionsReview } from "@/components/manual-submissions-review";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Params = Promise<{ id: string }>;

/** Manual-submission review queue (suggestion #45, Phase 2). Admin access is
 * gated by the group admin layout; the backend re-checks on every action. */
export default async function GroupSubmissionsPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  await requireGroupAdminPage(groupId); // web64a: event managers only reach Events
  if (!Number.isFinite(groupId)) notFound();
  const t = await getT();

  const queue = await api.manualSubmissions(groupId);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-osrs-gold text-xl font-semibold">{t("Manual submissions")}</h2>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {rich(
            t,
            "Drops submitted on the website that are held for approval under your group's <em>Hold for admin approval</em> policy. Approving counts the drop toward this group's leaderboards (and posts the notification if it meets your thresholds); rejecting leaves it off this group entirely. Either way the drop still counts globally and for the player's other groups. Got one wrong? <em>Undo</em> puts it back in the queue and reverses an approval — the leaderboard credit comes back off and the Discord announcement is deleted. Manual collection log slots, personal bests, combat achievements and pets held by the same policy are listed separately: approving posts their announcement, rejecting means it never posts.",
            { em: (c) => <span className="text-osrs-parchment-dark">{c}</span> },
          )}
        </p>
      </div>
      <ManualSubmissionsReview groupId={groupId} initial={queue} />
    </section>
  );
}
