import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { DevInboxView } from "@/components/admin/dev-inbox";
import { requireDeveloper } from "@/lib/auth";

export const metadata: Metadata = { title: "Inbox" };
export const dynamic = "force-dynamic";

export default async function AdminProjectsInboxPage() {
  await requireDeveloper("/admin/projects/inbox");
  const [inbox, projects] = await Promise.all([api.adminDevInbox("open"), api.adminDevProjects()]);

  return (
    <div className="space-y-4">
      <Link
        href={"/admin/projects" as Route}
        className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
      >
        ← Project tracker
      </Link>
      <p className="text-osrs-parchment-dark/70 text-sm">
        Tickets, bug reports and suggestions that still need something from you. A report stays
        here until it has been dealt with <em>and</em> the reporter has been told, even after its
        Discord thread archives. It is kept current automatically from who spoke last, commits
        that cite the report, and linked tasks.
      </p>
      <DevInboxView
        inbox={inbox}
        projects={projects
          .filter((p) => p.status === "active")
          .map((p) => ({ id: p.id, name: p.name }))}
      />
    </div>
  );
}
