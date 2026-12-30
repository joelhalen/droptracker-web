import { Fragment } from "react";
import { emojiUrl, splitEmoji } from "@/lib/emoji-text";

/** Plain text with a server's own Discord emojis shown as pictures. */
export function EmojiText({ children }: { children: string }) {
  return splitEmoji(children).map((part, i) =>
    typeof part === "string" ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <img
        key={i}
        src={emojiUrl(part.id, part.animated)}
        alt={`:${part.name}:`}
        title={`:${part.name}:`}
        loading="lazy"
        className="inline-block size-[1.35em] object-contain align-[-0.3em]"
      />
    ),
  );
}
