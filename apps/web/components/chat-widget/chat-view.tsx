"use client";

/**
 * A chat thread inside the widget: loads the thread + first page via server
 * actions, then mounts the existing `ChatThreadPanel` with its built-in header
 * hidden — the widget draws a slim strip (counterparty/status + live dot)
 * instead. The live dot subscribes to the SAME `chat:{id}` key as the panel,
 * so the shared registry keeps one EventSource between them.
 */
import type { Route } from "next";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChatMessagePage, ChatThread } from "@droptracker/api-types";
import { loadChatMessages, loadChatThread } from "@/app/(site)/chat-actions";
import { ChatLiveDot, ChatThreadPanel } from "@/components/chat/chat-thread";
import { ThreadDelivery, threadHasDelivery } from "@/components/chat/thread-delivery";
import { Alert, SkeletonRows } from "@/components/ui";
import { counterpartyLabel } from "@/lib/chat";
import { getErrorMessage } from "@/lib/errors";
import { useEventStream } from "@/lib/use-event-stream";
import { useT } from "@/lib/i18n/areas/common";
import { useChatWidget } from "./widget-context";

export function ChatView({ threadId }: { threadId: number }) {
  const t = useT();
  const { clearUnread, hint } = useChatWidget();
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [page, setPage] = useState<ChatMessagePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setThread(null);
    setPage(null);
    setError(null);
    Promise.all([loadChatThread(threadId), loadChatMessages(threadId)])
      .then(([loadedThread, p]) => {
        if (!active) return;
        setThread(loadedThread);
        setPage(p);
        // The panel reports the read pointer server-side; mirror it locally so
        // the badge drops without waiting for a refetch.
        clearUnread("chat", threadId);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, t("Couldn't load this conversation.")));
      });
    return () => {
      active = false;
    };
  }, [threadId, clearUnread, t]);

  // While this thread is on screen, its frames land in the panel — keep the
  // inbox row at zero rather than letting hints re-inflate it.
  useEffect(() => {
    if (hint && hint.surface === "chat" && hint.refId === threadId) {
      clearUnread("chat", threadId);
    }
  }, [hint, threadId, clearUnread]);

  // Same key as ChatThreadPanel's internal subscription → one shared stream.
  const channels = useMemo(() => [`chat:${threadId}`], [threadId]);
  const noop = useCallback(() => {}, []);
  const { state: streamState } = useEventStream(channels, noop);

  if (error) {
    return (
      <div className="p-3">
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }
  if (!thread || !page) {
    return (
      <div className="p-3">
        <SkeletonRows rows={5} />
      </div>
    );
  }

  // Every notice of a given code carries the same title, so the strip has to
  // name the clan or three of them read identically.
  const subject =
    thread.kind === "group_notice"
      ? (thread.participants.find((p) => p.party_type === "group")?.name ?? null)
      : null;

  return (
    <div className="flex h-full flex-col">
      <div className="border-osrs-bronze/25 flex shrink-0 items-center gap-2 border-b px-4 py-1.5">
        <span className="text-osrs-parchment-dark/70 min-w-0 flex-1 truncate text-xs">
          {thread.title ?? counterpartyLabel(thread, t)}
          {subject && <span className="text-osrs-parchment-dark/50"> · {subject}</span>}
        </span>
        <Link
          href={`/messages/${threadId}` as Route}
          className="text-osrs-gold-bright shrink-0 text-xs hover:underline"
        >
          {t("Open full page →")}
        </Link>
        <ChatLiveDot state={streamState} />
      </div>
      {threadHasDelivery(thread) && (
        <div className="border-osrs-bronze/15 shrink-0 border-b px-4 py-1.5">
          <ThreadDelivery thread={thread} bodyClassName="max-h-44 overflow-y-auto" />
        </div>
      )}
      <ChatThreadPanel
        thread={thread}
        initialMessages={page.messages}
        initialHasMore={page.has_more}
        hideHeader
        scrollerClassName="min-h-0 flex-1"
        className="m-2 min-h-0 flex-1"
      />
    </div>
  );
}
