import Link from "next/link";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

/** Under the clips of someone who came from the game without signing in. */
export async function SignInHint() {
  const t = await getT();
  return (
    <p className="text-osrs-parchment-dark/70 text-sm">
      {rich(
        t,
        "You opened this page from RuneLite. It stays open for 12 hours in this browser. <a>Sign in with Discord</a> to see the clips of all your accounts together.",
        {
          a: (c) => (
            <Link
              href="/api/auth/login?redirect=/clips"
              prefetch={false}
              className="text-osrs-gold-bright hover:underline"
            >
              {c}
            </Link>
          ),
        },
      )}
    </p>
  );
}
