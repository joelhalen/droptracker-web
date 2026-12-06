"use client";

/**
 * Manual submission inside the Discord Activity: the website's own
 * `SubmitForm`, talking to the Web API through bearer BFF routes instead of
 * the site's cookie session. Same fields, same validation, same pipeline, so
 * a submission from here behaves exactly like one from the site or `/submit`.
 */
import { useMemo } from "react";
import { SubmitForm } from "@/components/submit-form";
import { Card } from "@/components/ui";
import { activitySubmitTransport } from "@/lib/activity/api";
import { useActivityAuth } from "@/lib/activity/auth-context";
import { useMyProfile } from "@/lib/activity/use-my-profile";
import { ErrorNote, LoadingBlock, SectionHeading } from "@/components/activity/bits";
import { ActivityClaimRsn } from "@/components/activity/claim-rsn";
import { useT } from "@/lib/i18n/areas/activity";

export function ActivitySubmitView() {
  const t = useT();
  const { sessionToken } = useActivityAuth();
  const { me, loading, failed, refresh } = useMyProfile();
  // Stable per session: the form refetches its clan notices when this changes.
  const transport = useMemo(
    () => (sessionToken ? activitySubmitTransport(sessionToken) : null),
    [sessionToken],
  );

  if (!sessionToken || !transport) {
    return (
      <ErrorNote>
        {t("Approve the Discord sign-in prompt to submit — relaunch the activity if you missed it.")}
      </ErrorNote>
    );
  }
  if (loading) return <LoadingBlock rows={6} />;
  if (failed || !me) {
    return <ErrorNote>{t("Couldn't load your accounts — relaunch the activity.")}</ErrorNote>;
  }

  return (
    <div>
      <SectionHeading>{t("Submit manually")}</SectionHeading>
      <p className="text-osrs-parchment-dark/70 mb-3 text-[13px]">
        {t(
          "For something the plugin didn't catch — on mobile, say. Add a screenshot so your clan can check it; some clans hold manual submissions until a staff member approves them.",
        )}
      </p>
      {me.players.length === 0 ? (
        <ActivityClaimRsn onClaimed={refresh} />
      ) : (
        <Card padding="p-4">
          <SubmitForm players={me.players} transport={transport} />
        </Card>
      )}
    </div>
  );
}
