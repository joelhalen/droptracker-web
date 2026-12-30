/** Custom Discord emojis (`<:name:123>`) inside plain text. */
const EMOJI_RE = /<(a?):(\w{2,32}):(\d{15,21})>/g;

export type EmojiPart = string | { name: string; id: string; animated: boolean };

export function emojiUrl(id: string, animated = false, size = 48): string {
  return `https://cdn.discordapp.com/emojis/${id}.${animated ? "gif" : "webp"}?size=${size}`;
}

export function splitEmoji(text: string): EmojiPart[] {
  const parts: EmojiPart[] = [];
  let last = 0;
  for (const m of text.matchAll(EMOJI_RE)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ name: m[2]!, id: m[3]!, animated: m[1] === "a" });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** For places that can only hold text, such as a page's description tag. */
export function emojiToText(text: string): string {
  return text.replace(EMOJI_RE, ":$2:");
}
