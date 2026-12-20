"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ApiKey, ApiKeyTier } from "@droptracker/api-types";
import { updateApiKey } from "@/app/(site)/(admin)/admin/api-keys/actions";
import { KeyCard } from "@/components/admin/api-keys-manager";
import { Alert } from "@/components/ui";

/**
 * The key list's controls (tier, overrides, revoke, submit access) on the key
 * detail page, so a key found misbehaving can be throttled or revoked where it
 * was found. The server actions re-assert superadmin; a developer sees the
 * controls but a change comes back as an error.
 */
export function ApiKeyActions({ initialKey, tiers }: { initialKey: ApiKey; tiers: ApiKeyTier[] }) {
  const [apiKey, setApiKey] = useState(initialKey);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="space-y-2">
      {error && <Alert variant="error">{error}</Alert>}
      <KeyCard
        apiKey={apiKey}
        tiers={tiers}
        pending={pending}
        onChange={(input) => {
          setError(null);
          start(async () => {
            const result = await updateApiKey(apiKey.id, input);
            if (result.ok) {
              setApiKey(result.value);
              router.refresh();
            } else {
              setError(result.error);
            }
          });
        }}
      />
    </div>
  );
}
