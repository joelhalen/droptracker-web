import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api, ApiError, apiErrorCode } from "@/lib/api";
import { getUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { AccessDenied } from "@/components/access-denied";
import { CompetitionTeamView } from "@/components/competition-team-view";
import { EventTeamView } from "@/components/event-team-view";
import { isCompetitionKind } from "@/lib/competition";

export const revalidate = 15;

type Params = Promise<{ id: string; teamId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id, teamId } = await params;
  const t = await getT();
  try {
    const detail = await api.eventTeam(Number(id), Number(teamId));
    return {
      title: `${detail.team.name} — ${detail.event.name}`,
      description: t("Team progress, roster and activity for {team} in {event}.", {
        team: detail.team.name,
        event: detail.event.name,
      }),
    };
  } catch {
    return { title: t("Team") };
  }
}

export default async function EventTeamPage({ params }: { params: Params }) {
  const { id, teamId } = await params;
  const t = await getT();
  const eventId = Number(id);
  const teamIdNum = Number(teamId);
  if (!Number.isFinite(eventId) || !Number.isFinite(teamIdNum)) notFound();
  // Signed-in reads carry the session so private events stay visible to
  // members of participating clans; anonymous reads stay cached. Public
  // drafts need no session either way (web74a).
  const user = await getUser().catch(() => null);
  // Restricted-event denials mirror the event page (web57a): signed-in
  // outsiders get a 403 with a reason code, anonymous viewers a 404 that's
  // indistinguishable from a missing team — offered a sign-in that returns here.
  let detail;
  try {
    detail = await (user ? api.eventTeamAuthed(eventId, teamIdNum) : api.eventTeam(eventId, teamIdNum));
  } catch (err) {
    const code = apiErrorCode(err);
    if (code === "event_draft" || code === "event_private") {
      return (
        <AccessDenied
          title={code === "event_draft" ? t("This event isn't live yet") : t("This event is private")}
          message={t(
            "This team belongs to an event that's only visible to event admins and members of participating clans. If your clan is taking part, ask a clan admin to add you to the group on DropTracker.",
          )}
          back={{ href: "/events", label: t("Browse events") }}
        />
      );
    }
    if (err instanceof ApiError && err.status === 404 && !user) {
      return (
        <AccessDenied
          title={t("Team not available")}
          message={t(
            "This team doesn't exist — or its event is restricted to participants. If someone shared this link with you, sign in with Discord and we'll bring you back here to check your access.",
          )}
          signInReturnTo={`/events/${eventId}/teams/${teamIdNum}`}
          back={{ href: "/events", label: t("Browse events") }}
        />
      );
    }
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  // SOTW/BOTW: a race team's page is the race — its standing, its players
  // on the board, and who hasn't gained yet (no task list to show).
  if (isCompetitionKind(detail.event.kind)) {
    const board = await api.eventCompetition(eventId).catch(() => null);
    if (board) {
      return (
        <CompetitionTeamView
          detail={detail}
          board={board}
          live={detail.event.status === "active"}
          viewerPlayerIds={user?.players.map((p) => p.id) ?? []}
        />
      );
    }
  }
  // Loot Sweep: the team's sets draw as the event's icon board, locked to
  // this team (not readable while the organisers hide the tasks).
  const sweep =
    detail.event.kind === "loot_sweep" && !detail.tasks_hidden
      ? await api.eventLootSweep(eventId).catch(() => null)
      : null;
  return (
    <EventTeamView
      detail={detail}
      live={detail.event.status === "active"}
      lootSweep={sweep ? { board: sweep } : null}
    />
  );
}
