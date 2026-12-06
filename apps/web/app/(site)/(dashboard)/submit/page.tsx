import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { SubmitForm } from "@/components/submit-form";
import { EmptyState } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Submit a drop") };
}

export default async function SubmitPage() {
  const user = await requireUser("/submit");
  const t = await getT();

  return (
    <div>
      <h1 className="text-osrs-gold mb-6 text-2xl font-bold">{t("Submit a drop")}</h1>
      {user.players.length ? (
        <SubmitForm players={user.players} />
      ) : (
        <EmptyState
          title={t("Link an account first")}
          hint={t("You need at least one linked OSRS account before you can submit a drop.")}
          action={
            <Link href="/dashboard" className="text-osrs-gold-bright text-sm hover:underline">
              {t("Go to my accounts →")}
            </Link>
          }
        />
      )}
    </div>
  );
}
