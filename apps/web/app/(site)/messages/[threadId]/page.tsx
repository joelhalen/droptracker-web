import type { Metadata } from "next";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AccessDenied } from "@/components/access-denied";
import { ChatThreadPanel } from "@/components/chat/chat-thread";
import { ThreadDelivery } from "@/components/chat/thread-delivery";
import { counterpartyLabel } from "@/lib/chat";
import { Badge } from "@/components/ui";
import { msg, rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Messages") };
}

type Params = Promise<{ threadId: string }>;

const KIND_BADGE: Record<string, { label: string; variant: "gold" | "ember" | "sky" }> = {
  staff_dm: { label: msg("DropTracker staff"), variant: "gold" },
  group_notice: { label: msg("Group notice"), variant: "ember" },
  event_invite: { label: msg("Clan challenge"), variant: "sky" },
};

/**
 * A single conversation on its own page — where the Discord DM buttons land.
 *
 * Staff messages ("Reply on DropTracker") and group notices ("View notice")
 * both link here, so this has to work for three different readers of three
 * different thread kinds: the subject of a staff chat, site staff answering
 * one, and any admin of a clan a notice was raised against. It carries none of
 * that logic itself — the backend's membership resolver decides, and a reader
 * with no seat gets the same 404 a nonexistent thread gets, so thread ids
 * can't be probed.
 *
 * The chat widget shows these same threads in its popup; this page exists for
 * the case where someone arrives cold from Discord, on a phone, and wants the
 * whole conversation rather than a corner of the screen.
 */
export default async function MessageThreadPage({ params }: { params: Params }) {
  const { threadId: raw } = await params;
  const threadId = Number(raw);
  const returnTo = `/messages/${Number.isFinite(threadId) ? threadId : ""}`;
  await requireUser(returnTo);
  const t = await getT();

  let thread;
  let page;
  try {
    [thread, page] = await Promise.all([api.chatThread(threadId), api.chatMessages(threadId)]);
  } catch (e) {
    // Non-participants get 404 from the API by design (an id must not confirm
    // that a conversation exists). Render the same non-confirming denial the
    // ticket page uses rather than a bare 404 — the common case is a stale
    // link or the wrong Discord account, and that deserves an explanation.
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
      return (
        <AccessDenied
          icon="💬"
          title={t("Conversation unavailable")}
          message={t(
            "This conversation doesn't exist, or your account isn't part of it. If you followed a link from Discord, make sure you're signed in with the same Discord account that received it.",
          )}
          back={{ href: "/dashboard", label: t("Dashboard") }}
        />
      );
    }
    throw e;
  }

  const badge = KIND_BADGE[thread.kind];
  const heading = thread.title ?? counterpartyLabel(thread, t);
  // A notice's title is the problem, identical for every clan that hits it, so
  // the clan it is about has to be said out loud. A challenge's title already
  // names both clans, and repeating one of them here would just be noise.
  const subject =
    thread.kind === "group_notice"
      ? (thread.participants.find((p) => p.party_type === "group")?.name ?? null)
      : null;

  return (
    <div className="space-y-4">
      <Link
        href="/dashboard"
        className="text-osrs-parchment-dark/70 hover:text-osrs-gold text-sm"
      >
        {t("← Dashboard")}
      </Link>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-cinzel text-osrs-gold-bright text-2xl">{heading}</h1>
          {badge && <Badge variant={badge.variant}>{t(badge.label)}</Badge>}
        </div>
        {subject && (
          <p className="text-osrs-parchment-dark/70 text-sm">
            {rich(t, "About <name/>", {
              name: () => <span className="text-osrs-parchment font-medium">{subject}</span>,
            })}
          </p>
        )}
        <ThreadDelivery thread={thread} className="pt-0.5" />
      </div>
      <ChatThreadPanel
        thread={thread}
        initialMessages={page.messages}
        initialHasMore={page.has_more}
        heading={heading}
      />
    </div>
  );
}
