"use client";

import { useRouter } from "next/navigation";
import type { Route } from "next";
import { WrappedStory } from "@/components/wrapped/wrapped-story";
import { WrappedMediaControls } from "@/components/wrapped/wrapped-media";
import type { Wrapped, WrappedMedia } from "@/lib/wrapped";

export function WrappedStoryPage({ wrapped, media }: { wrapped: Wrapped; media: WrappedMedia | null }) {
  const router = useRouter();
  return (
    <WrappedStory
      wrapped={wrapped}
      onClose={() => router.push(`/players/${wrapped.subject.id}` as Route)}
      endActions={
        media ? (
          <WrappedMediaControls year={wrapped.year} playerId={wrapped.subject.id} initial={media} />
        ) : undefined
      }
    />
  );
}
