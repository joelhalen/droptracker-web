"use client";

import { useRouter } from "next/navigation";
import type { Route } from "next";
import { WrappedStory } from "@/components/wrapped/wrapped-story";
import type { GroupWrapped } from "@/lib/wrapped";

export function GroupWrappedStoryPage({ wrapped }: { wrapped: GroupWrapped }) {
  const router = useRouter();
  return (
    <WrappedStory
      wrapped={wrapped}
      onClose={() => router.push(`/groups/${wrapped.subject.id}` as Route)}
    />
  );
}
