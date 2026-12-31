/**
 * Turns one event's own details into what the message editor's preview shows
 * (suggestion #312). Pure, so the rules are tested without the editor.
 */
import type { EventLayoutTokenDoc, EventMessagePreview } from "@droptracker/api-types";
import { EVENT_TOKEN_RE, resolveLines } from "@/lib/components-v2";

export type PreviewType = EventMessagePreview["types"][string];

export type TokenValues = {
  /** `{token}` -> text. A token the message leaves out is absent, so its line
   * drops exactly as the sender drops it. */
  samples: Map<string, string>;
  /** Tokens whose text is made up rather than read from the event. */
  examples: Set<string>;
};

/** Without `own` (the clan-wide editor) every token shows its generic sample,
 * and none is singled out: the whole preview is an example. */
export function tokenValues(tokens: EventLayoutTokenDoc[], own?: PreviewType): TokenValues {
  const samples = new Map<string, string>();
  const examples = new Set<string>();
  for (const { token, sample } of tokens) {
    const key = `{${token}}`;
    if (!own || !(token in own.values)) {
      samples.set(key, sample);
      if (own && sample) examples.add(key);
      continue;
    }
    const value = own.values[token];
    if (value == null) continue;
    samples.set(key, value);
    if (own.example.includes(token)) examples.add(key);
  }
  return { samples, examples };
}

/** Each line of a block that would be sent, and whether it holds made-up text. */
export function previewLines(
  content: string,
  { samples, examples }: TokenValues,
): { text: string; example: boolean }[] {
  return content.split("\n").flatMap((raw) => {
    const example = [...examples].some((token) => raw.includes(token));
    return resolveLines(raw, samples, true, EVENT_TOKEN_RE).map((text) => ({ text, example }));
  });
}

/** The first `limit` rows of already worded standings. A table arrives as a
 * code block with a header line, which doesn't count as a row. */
export function standingsRows(text: string, limit: number): { table: boolean; lines: string[] } {
  const lines = text.split("\n");
  if (lines[0]?.startsWith("```")) {
    return { table: true, lines: lines.slice(1, -1).slice(0, limit + 1) };
  }
  return { table: false, lines: lines.slice(0, limit) };
}
