"use client";

import { useRouter } from "next/navigation";
import type { Route } from "next";
import { WrappedStory } from "@/components/wrapped/wrapped-story";
import type { Wrapped } from "@/lib/wrapped";

export function WrappedStoryPage({ wrapped }: { wrapped: Wrapped }) {
  const router = useRouter();
  return (
    <WrappedStory
      wrapped={wrapped}
      onClose={() => router.push(`/players/${wrapped.subject.id}` as Route)}
    />
  );
}
