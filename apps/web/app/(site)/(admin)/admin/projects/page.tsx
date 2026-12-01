import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { ProjectTrackerList } from "@/components/admin/project-tracker-list";
import { requireDeveloper } from "@/lib/auth";

export const metadata: Metadata = { title: "Project tracker" };
export const dynamic = "force-dynamic";

export default async function AdminProjectsPage() {
  await requireDeveloper("/admin/projects");
  const [projects, inbox] = await Promise.all([api.adminDevProjects(), api.adminDevInbox("open")]);
  const owed =
    (inbox.counts.awaiting_reply ?? 0) +
    (inbox.counts.fixed_unannounced ?? 0) +
    (inbox.counts.needs_decision ?? 0);

  return (
    <div>
      <p className="text-osrs-parchment-dark/70 mb-6 text-sm">
        Internal feature/task board — projects hold tasks, tasks hold subtask checklists and
        notes, and anything can be marked complete (with a note) at any level. Codebase agents
        write to the same board via{" "}
        <code className="text-osrs-gold-bright">scripts/project_tracker.py</code> in the backend
        repo, so entries here may have been created outside this UI.
      </p>
      <Link
        href={"/admin/projects/inbox" as Route}
        className="border-osrs-bronze/30 bg-osrs-surface-1/60 hover:border-osrs-gold/50 mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4 transition-colors"
      >
        <span>
          <span className="text-osrs-gold font-semibold">Inbox</span>
          <span className="text-osrs-parchment-dark/70 ml-2 text-sm">
            Tickets, bugs and suggestions that still need a reply, a decision or a follow-up
          </span>
        </span>
        <span className="text-osrs-parchment-dark/70 text-sm">
          {owed === 0 ? (
            "Nothing owed"
          ) : (
            <>
              <span className="text-osrs-gold font-semibold">{owed}</span> need you
              {(inbox.counts.awaiting_reply ?? 0) > 0 && ` · ${inbox.counts.awaiting_reply} awaiting a reply`}
              {(inbox.counts.fixed_unannounced ?? 0) > 0 &&
                ` · ${inbox.counts.fixed_unannounced} fixed, not announced`}
            </>
          )}
        </span>
      </Link>
      <ProjectTrackerList projects={projects} />
    </div>
  );
}
