import type { MentionMap, TicketDetail, TicketMessage, TicketStatus } from "@droptracker/api-types";
import { Badge, Card, EmptyState } from "@/components/ui";
import { InlineMarkdown } from "@/components/markdown";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { rich } from "@/lib/i18n";
import { makeTranslator, type Translator } from "@/lib/i18n/core";

// i18n-area: common
// Rendered by server pages (pass `getT()`'s translator) and by the support
// widget (pass `useT()`'s); without `t` it renders English (the admin views).
const ENGLISH = makeTranslator("en", null);

/** Shared transcript renderer for the player view, the admin dashboard and the
 * support widget's ticket view. Messages are mirrored two-way with the
 * ticket's Discord channel: while a ticket is open, replies can come from
 * Discord or the web composer (web102a) — the transcript itself stays a pure
 * renderer either way, and is the permanent record once the channel is
 * deleted at close time. */

export function TicketStatusBadge({
  status,
  t = ENGLISH,
}: {
  status: TicketStatus;
  t?: Translator;
}) {
  if (status === "pending") return <Badge variant="sky">{t("Setting up…")}</Badge>;
  if (status === "open") return <Badge variant="green">{t("Open")}</Badge>;
  if (status === "closing") return <Badge variant="ember">{t("Closing…")}</Badge>;
  return <Badge variant="neutral">{t("Closed")}</Badge>;
}

export function TicketTypeBadge({ type }: { type: string }) {
  const tone =
    type === "players"
      ? "sky"
      : type === "clans"
        ? "purple"
        : type === "support"
          ? "gold"
          : type === "api_token"
            ? "green"
            : "bronze";
  return <Badge variant={tone as never}>{type}</Badge>;
}

function timestamp(unixSeconds: number | null, t?: Translator): string {
  if (!unixSeconds) return "";
  return `${formatDate(unixSeconds, t)} · ${formatRelativeTime(unixSeconds, t)}`;
}

function isImage(contentType?: string | null, filename?: string) {
  if (contentType?.startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp)$/i.test(filename ?? "");
}

/** Exported for the support widget's compact ticket view. */
export function AttachmentList({
  message,
  t = ENGLISH,
}: {
  message: TicketMessage;
  t?: Translator;
}) {
  if (!message.attachments.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {message.attachments.map((att, i) =>
        att.url && isImage(att.content_type, att.filename) ? (
          <a key={i} href={att.url} target="_blank" rel="noreferrer">
            <img
              src={att.url}
              alt={att.filename}
              className="border-osrs-bronze/30 max-h-64 max-w-full rounded-lg border object-contain"
            />
          </a>
        ) : (
          <a
            key={i}
            href={att.url ?? undefined}
            target="_blank"
            rel="noreferrer"
            className={`border-osrs-bronze/30 bg-osrs-surface-2/70 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
              att.url
                ? "text-osrs-gold-bright hover:border-osrs-gold"
                : "text-osrs-parchment-dark/50"
            }`}
          >
            📎 {att.filename}
            {!att.url && <span>{t("(expired)")}</span>}
          </a>
        ),
      )}
    </div>
  );
}

/** Exported for the support widget's compact ticket view. */
export function MessageRow({
  message,
  mentions,
  t = ENGLISH,
}: {
  message: TicketMessage;
  mentions?: MentionMap;
  t?: Translator;
}) {
  if (message.kind === "system") {
    return (
      <div className="text-osrs-parchment-dark/60 flex items-center gap-3 py-1 text-xs">
        <span className="border-osrs-bronze/20 h-px flex-1 border-t" />
        <span>
          {message.content} · {formatRelativeTime(message.date_sent, t)}
        </span>
        <span className="border-osrs-bronze/20 h-px flex-1 border-t" />
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div
        className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
          message.is_staff
            ? "bg-osrs-gold/20 text-osrs-gold"
            : "bg-osrs-surface-2 text-osrs-parchment-dark/80"
        }`}
        aria-hidden
      >
        {message.author_name.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-osrs-parchment font-semibold">{message.author_name}</span>
          {message.is_bot ? (
            <Badge variant="bronze">{t("Bot")}</Badge>
          ) : message.is_staff ? (
            <Badge variant="gold">{t("Staff")}</Badge>
          ) : null}
          <span
            className="text-osrs-parchment-dark/50 text-xs"
            title={message.date_sent ? new Date(message.date_sent * 1000).toISOString() : undefined}
          >
            {timestamp(message.date_sent, t)}
            {message.date_edited ? ` ${t("(edited)")}` : ""}
          </span>
        </div>
        {message.content && (
          <div className="text-osrs-parchment-dark/90 mt-0.5 text-sm break-words whitespace-pre-wrap">
            <InlineMarkdown mentions={mentions}>{message.content}</InlineMarkdown>
          </div>
        )}
        <AttachmentList message={message} t={t} />
      </div>
    </div>
  );
}

export function TicketTranscript({ ticket, t = ENGLISH }: { ticket: TicketDetail; t?: Translator }) {
  if (!ticket.messages.length) {
    return (
      <EmptyState
        title={t("No transcript available")}
        hint={t(
          "This ticket was closed before transcript archiving was introduced, so its conversation wasn't preserved.",
        )}
      />
    );
  }
  return (
    <Card>
      <ol className="space-y-4">
        {ticket.messages.map((m) => (
          <li key={m.id}>
            <MessageRow message={m} mentions={ticket.mentions} t={t} />
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function TicketMetaHeader({ ticket, t = ENGLISH }: { ticket: TicketDetail; t?: Translator }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-osrs-gold text-xl font-bold">
          {t("Ticket #{id}", { id: ticket.ticket_id })}
          {ticket.subject ? ` — ${ticket.subject}` : ""}
        </h1>
      </div>
      <div className="text-osrs-parchment-dark/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <TicketStatusBadge status={ticket.status} t={t} />
        <TicketTypeBadge type={ticket.type} />
        <span>
          {rich(
            t,
            "Opened by <name>{name}</name> {when}",
            { name: (c) => <span className="text-osrs-parchment">{c}</span> },
            { name: ticket.created_by_name ?? t("unknown"), when: formatRelativeTime(ticket.date_added, t) },
          )}
        </span>
        {ticket.claimed_by_name && (
          <span>
            ·{" "}
            {rich(
              t,
              "Handled by <name>{name}</name>",
              { name: (c) => <span className="text-osrs-parchment">{c}</span> },
              { name: ticket.claimed_by_name },
            )}
          </span>
        )}
        {ticket.status === "closed" && ticket.date_closed && (
          <span>
            ·{" "}
            {ticket.closed_by_name
              ? t("Closed {when} by {name}", {
                  when: formatRelativeTime(ticket.date_closed, t),
                  name: ticket.closed_by_name,
                })
              : t("Closed {when}", { when: formatRelativeTime(ticket.date_closed, t) })}
          </span>
        )}
      </div>
    </div>
  );
}
