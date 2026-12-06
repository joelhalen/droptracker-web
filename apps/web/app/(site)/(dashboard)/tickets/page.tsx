import type { Metadata } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { Card, EmptyState } from "@/components/ui";
import { TicketStatusBadge, TicketTypeBadge } from "@/components/ticket-transcript";
import { formatRelativeTime } from "@/lib/format";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("My tickets") };
}
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ page?: string }>;

export default async function MyTicketsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireUser("/tickets");
  const t = await getT();
  const { page } = await searchParams;
  const pageNum = Math.max(1, Number(page) || 1);
  const data = await api.myTickets({ page: pageNum });
  const totalPages = Math.max(1, Math.ceil(data.meta.total / data.meta.limit));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-osrs-gold text-xl font-bold">{t("My tickets")}</h1>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {rich(
            t,
            "Support conversations you were part of, archived from Discord. Need help with something new? <a>Open a ticket in our Discord</a>.",
            {
              a: (c) => (
                <a
                  href="/discord"
                  className="text-osrs-gold-bright hover:underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {c}
                </a>
              ),
            },
          )}
        </p>
      </div>

      {data.items.length === 0 ? (
        <EmptyState
          title={t("No tickets yet")}
          hint={t(
            "Tickets you open (or help with) in the DropTracker Discord will be archived here after they're handled.",
          )}
        />
      ) : (
        <Card padding="p-0">
          <table className="w-full text-left text-sm">
            <thead className="bg-osrs-brown-dark/60 text-osrs-parchment-dark/70">
              <tr>
                <th className="px-4 py-2 font-medium">{t("Ticket")}</th>
                <th className="px-4 py-2 font-medium">{t("Type")}</th>
                <th className="px-4 py-2 font-medium">{t("Status")}</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("Messages")}</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("Last activity")}</th>
              </tr>
            </thead>
            <tbody className="divide-osrs-bronze/15 divide-y">
              {data.items.map((ticket) => (
                <tr key={ticket.ticket_id} className="hover:bg-osrs-bronze/10 transition-colors">
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/tickets/${ticket.ticket_id}`}
                      className="text-osrs-gold-bright font-medium hover:underline"
                    >
                      #{ticket.ticket_id}
                      {ticket.subject ? ` — ${ticket.subject.slice(0, 70)}${ticket.subject.length > 70 ? "…" : ""}` : ""}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <TicketTypeBadge type={ticket.type} />
                  </td>
                  <td className="px-4 py-2.5">
                    <TicketStatusBadge status={ticket.status} t={t} />
                  </td>
                  <td className="hidden px-4 py-2.5 sm:table-cell">{ticket.message_count}</td>
                  <td className="text-osrs-parchment-dark/70 hidden px-4 py-2.5 sm:table-cell">
                    {formatRelativeTime(ticket.date_updated ?? ticket.date_added, t)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {totalPages > 1 && (
        <div className="text-osrs-parchment-dark/70 flex items-center gap-3 text-sm">
          {pageNum > 1 && (
            <Link href={`/tickets?page=${pageNum - 1}`} className="text-osrs-gold-bright hover:underline">
              {t("← Newer")}
            </Link>
          )}
          <span>{t("Page {page} of {total}", { page: pageNum, total: totalPages })}</span>
          {pageNum < totalPages && (
            <Link href={`/tickets?page=${pageNum + 1}`} className="text-osrs-gold-bright hover:underline">
              {t("Older →")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
