import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { plainTextChoice } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { getUser, requireGroupPermissionPage } from "@/lib/auth";
import { FeatureGate } from "@/components/feature-gate";
import { EmbedEditor } from "@/components/embed-editor";
import { FooterEditor } from "@/components/footer-editor";
import { EventLayoutEditor } from "@/components/event-layout-editor";
import { NotificationEditor } from "@/components/notification-editor";
import { MessageStyleExplainer } from "@/components/message-style";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Discord embeds") };
}

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ tab?: string }>;

// Access is gated by the (admin)/groups/[id] layout; the custom_embeds
// entitlement is gated here (and re-checked in the Server Action + Web API).
// The Footer tab is gated by custom_footer instead, which every paid plan has.
export default async function GroupEmbedsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupPermissionPage(groupId, "settings.edit");
  const t = await getT();

  const eventsTab = tab === "events";
  const componentsTab = tab === "components";
  const footerTab = tab === "footer";
  // One editor covers embeds and components (NotificationEditor), so an old
  // ?tab=components link lands on it too. The parameter only still matters for
  // a group that sends everything as plain text; see `messageListTab`.
  const notificationsTab = !eventsTab && !footerTab;

  const [subscription, tiers, user] = await Promise.all([
    api.groupSubscription(groupId).catch(() => null),
    api.subscriptionTiers().catch(() => []),
    getUser(),
  ]);
  const [embeds, eventLayouts, layoutMeta, notificationLayouts, notificationMeta, footers, config] =
    await Promise.all([
      notificationsTab ? api.groupEmbeds(groupId).catch(() => null) : null,
      eventsTab ? api.groupEventLayouts(groupId).catch(() => null) : null,
      eventsTab ? api.eventLayoutMeta().catch(() => null) : null,
      notificationsTab ? api.groupNotificationLayouts(groupId).catch(() => null) : null,
      notificationsTab ? api.notificationLayoutMeta().catch(() => null) : null,
      notificationsTab || footerTab ? api.notificationFooters(groupId).catch(() => null) : null,
      // Plain-text choices (Notification style): which types send no embed.
      api.groupConfig(groupId).catch(() => null),
    ]);
  const plainText = plainTextChoice(config);

  // With every type on plain text the embeds go unused, so those groups get
  // one page listing each type's text, and the per-type editor beside it.
  const messageListTab = notificationsTab && plainText.all && !componentsTab;
  const formatEditor =
    notificationsTab &&
    !messageListTab &&
    embeds &&
    notificationLayouts?.enabled &&
    notificationMeta
      ? { embeds, layouts: notificationLayouts.layouts, meta: notificationMeta }
      : null;

  const tabClass = (active: boolean) =>
    `rounded px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-osrs-bronze text-osrs-parchment"
        : "hover:bg-osrs-bronze/30 text-osrs-parchment-dark/80"
    }`;

  return (
    <div>
      <div className="border-osrs-bronze/30 mb-4 inline-flex gap-1 rounded-lg border p-1">
        <Link href={`/groups/${groupId}/embeds`} className={tabClass(notificationsTab && (!plainText.all || messageListTab))}>
          {plainText.all ? t("Message text") : t("Notifications")}
        </Link>
        {plainText.all && (
          <Link
            href={`/groups/${groupId}/embeds?tab=components`}
            className={tabClass(notificationsTab && !messageListTab)}
          >
            {t("Message style")}
          </Link>
        )}
        <Link href={`/groups/${groupId}/embeds?tab=events`} className={tabClass(eventsTab)}>
          {t("Event messages")}
        </Link>
        <Link href={`/groups/${groupId}/embeds?tab=footer`} className={tabClass(footerTab)}>
          {t("Footer")}
        </Link>
      </div>

      <p className="text-osrs-parchment-dark/70 mb-6 text-sm">
        {footerTab ? (
          t(
            "Choose the footer under the bot's notification embeds: keep the DropTracker footer, remove it, or write your own. Set it once for everything, or differently for each type of notification.",
          )
        ) : formatEditor ? (
          rich(
            t,
            "Design the messages the bot posts for your group's notifications. Each type is sent either as an embed or as components; pick a type, then the format you want to edit. Placeholders like <code/> are filled in when each notification is sent.",
            { code: () => <code className="text-osrs-gold-bright">{"{player_name}"}</code> },
          )
        ) : eventsTab ? (
          rich(
            t,
            "Customize the Discord messages the bot posts for your events — start/end announcements, task completions, live standings, and more. These layouts apply to every event your group runs; individual events can override them from their Discord settings. Tokens like <code/> are filled in when each message is sent.",
            { code: () => <code className="text-osrs-gold-bright">{"{team_name}"}</code> },
          )
        ) : (
          messageListTab ? (
          rich(
            t,
            "Your notifications are sent as plain text, so there are no embeds to design. Write the message each notification is sent with here; placeholders like <code/> are filled in when each one is sent.",
            { code: () => <code className="text-osrs-gold-bright">{"{player_name}"}</code> },
          )
          ) : (
          rich(
            t,
            "Customize the Discord embeds the bot posts for your group's notifications, like drops, collection log slots and personal bests, and the message text sent above them. Placeholders like <code/> are filled in when each notification is sent.",
            { code: () => <code className="text-osrs-gold-bright">{"{player_name}"}</code> },
          )
          )
        )}
      </p>
      {footerTab ? (
        <FeatureGate
          entitlement="custom_footer"
          subscription={subscription}
          tiers={tiers}
          groupId={groupId}
          isSuperadmin={user?.is_superadmin}
        >
          {footers ? (
            <FooterEditor groupId={groupId} initial={footers} />
          ) : (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t("Footer settings are unavailable right now. Try again shortly.")}
            </p>
          )}
        </FeatureGate>
      ) : (
      <FeatureGate
        entitlement="custom_embeds"
        subscription={subscription}
        tiers={tiers}
        groupId={groupId}
        isSuperadmin={user?.is_superadmin}
      >
        {formatEditor ? (
          <div className="space-y-4">
            <MessageStyleExplainer />
            <NotificationEditor
              groupId={groupId}
              embeds={formatEditor.embeds}
              footers={footers}
              plainText={plainText}
              layouts={formatEditor.layouts}
              meta={formatEditor.meta}
            />
          </div>
        ) : eventsTab ? (
          eventLayouts && layoutMeta ? (
            <EventLayoutEditor
              scope={{ kind: "group", groupId }}
              entries={eventLayouts.layouts.map((l) => ({
                message_type: l.message_type,
                saved: l.custom,
                base: l.default,
              }))}
              meta={layoutMeta}
            />
          ) : (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t("Event message layouts are unavailable right now — try again shortly.")}
            </p>
          )
        ) : embeds ? (
          <EmbedEditor
            scope={{ kind: "group", groupId }}
            initial={embeds}
            footers={footers}
            plainText={plainText}
            liveLayoutTypes={(notificationLayouts?.layouts ?? [])
              .filter((l) => l.active)
              .map((l) => l.notification_type)}
          />
        ) : (
          <p className="text-osrs-parchment-dark/70 text-sm">
            {t("Embed templates are unavailable right now — try again shortly.")}
          </p>
        )}
      </FeatureGate>
      )}
    </div>
  );
}
