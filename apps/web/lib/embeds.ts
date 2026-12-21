/**
 * Discord embed title rules, shared by the embed editor preview.
 *
 * Discord renders an embed *title* as plain text: masked links, bold, code
 * ticks and the rest all show their markers. The backend's notification
 * service therefore flattens markdown out of the title before sending
 * (`strip_title_markdown` in the disc repo's `utils/format.py`), and the
 * preview has to show the same thing — otherwise the editor promises a link
 * the title can never render, which is exactly how group leaders got confused.
 *
 * Keep this in sync with the Python. `apps/web/test/embed-title.test.ts`
 * covers the same cases as `tests/unit/test_format.py::TestStripTitleMarkdown`.
 */

/** `[label](url)` — captures the label, drops the target. */
const TITLE_MD_LINK = /\[([^[\]]*)\]\(\s*<?[^)\s]*>?(?:\s+"[^"]*")?\s*\)/g;

/**
 * Paired emphasis markers only, so a lone marker character survives. Single
 * `_underscore_` is deliberately absent on both sides: OSRS display names
 * contain underscores (the plugin submits `Beast_Owned`), and stripping them
 * would corrupt names for the sake of an italic nobody writes in a title.
 */
const TITLE_MD_MARKERS = [
  /\*\*\*([\s\S]+?)\*\*\*/g,
  /\*\*([\s\S]+?)\*\*/g,
  /\*([\s\S]+?)\*/g,
  /___([\s\S]+?)___/g,
  /__([\s\S]+?)__/g,
  /~~([\s\S]+?)~~/g,
  /`+([^`]+)`+/g,
];

/** Flatten Discord markdown that an embed title cannot render. */
export function flattenTitleMarkdown(text: string): string {
  let out = text.replace(TITLE_MD_LINK, "$1");
  for (const re of TITLE_MD_MARKERS) out = out.replace(re, "$1");
  return out;
}

/**
 * Collapse the whitespace an empty placeholder leaves behind.
 *
 * `{item_emoji} {item_name}` resolves to " Abyssal whip" for an item with no
 * emoji, and Discord renders that leading space. The backend trims it at send
 * time (`tidy_title` in `utils/format.py`), so the preview has to as well —
 * otherwise the editor shows an indent the posted message will not have.
 */
export function tidyTitle(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Tokens whose value is a Discord custom emoji, and the icon the preview draws
 * in their place.
 *
 * These cannot be previewed with a string sample the way every other token is.
 * The message carries `<:item_twisted_bow:1541…>`, which Discord turns into a
 * picture and every other reader — including this preview — sees as raw text.
 * So the token is left unsubstituted and rendered as an image instead.
 *
 * The sample is Twisted bow, matching the backend's own token sample.
 */
export const TOKEN_SAMPLE_ICONS: Readonly<Record<string, string>> = {
  "{item_emoji}": "https://www.droptracker.io/img/itemdb/20997.png",
  // Pet zilyana, matching the {pet_name} sample.
  "{pet_emoji}": "https://www.droptracker.io/img/itemdb/12651.png",
  // Slayer, matching the {skill_name} sample.
  "{skill_emoji}": "https://oldschool.runescape.wiki/images/Slayer_icon.png",
  // An ironman, the most common game mode with an icon.
  "{account_icon}": "/account-types/ironman.png",
};

/** The sample icon for a placeholder token, or undefined if it has none. */
export function sampleIconFor(token: string): string | undefined {
  return TOKEN_SAMPLE_ICONS[token];
}

export type MarkdownSegment = { kind: "text" | "code"; text: string };

/**
 * Split message text on Discord's fenced code blocks (```), for the preview.
 *
 * What is inside a fence is shown as-is, with no markdown. A language tag on
 * the opening line (```py) is not shown, the line break right before an
 * opening fence and right after a closing one belong to the block, and an
 * unclosed fence stays plain text, all as Discord renders them
 * (suggestion #289).
 */
export function splitCodeBlocks(text: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  const fence = /```(?:[A-Za-z0-9_+-]+\n|\n)?([\s\S]*?)```/g;
  let pos = 0;
  for (let m = fence.exec(text); m; m = fence.exec(text)) {
    const inner = m[1] ?? "";
    if (inner.trim() === "") continue; // ``` ``` with nothing inside is text
    let before = text.slice(pos, m.index);
    if (segments.length > 0) before = before.replace(/^\n/, "");
    before = before.replace(/\n$/, "");
    if (before) segments.push({ kind: "text", text: before });
    segments.push({ kind: "code", text: inner.replace(/\n$/, "") });
    pos = m.index + m[0].length;
  }
  let rest = text.slice(pos);
  if (segments.length > 0) rest = rest.replace(/^\n/, "");
  if (rest || segments.length === 0) segments.push({ kind: "text", text: rest });
  return segments;
}

/* ------------------------------------------------------------------ */
/* Multi-line values ({item_list}, {task_list})                         */
/* ------------------------------------------------------------------ */
// Mirrors the backend's utils/format._spread_multiline: Discord ends
// formatting at a line break, so the markdown a template puts around a list
// placeholder is repeated on every line. Keep the two in step.

// Line-start markdown, stacked in any order ("> ## ", "- **", ">>> ## ").
// A ">>> " is matched but never repeated: it already quotes everything after it.
const LINE_MARKER = /^\s*(?:(?:>>>|>|-#|#{1,3}|[-*]|\d+\.)\s+)+$/;
const BLOCK_QUOTE = /^\s*>>>\s+/;
// Longest first, so "**" is not read as "*".
const LINE_WRAPPERS = ["***", "**", "__", "~~", "||", "*", "_", "`"];
const FENCED_BLOCK = /```[\s\S]*?```/g;

/** A value as it reads inside code: link labels only, no emoji or backticks. */
export function plainMarkdown(text: string): string {
  return text
    .replace(/<a?:\w+:\d+>\s?/g, "")
    .replace(/\[([^\]]*)\]\(<?https?:\/\/[^)\s>]*>?\)/g, "$1")
    .replace(/`/g, "");
}

/** Replace `token` with a multi-line `value`, carrying the template's markdown to every line. */
export function spreadMultiline(text: string, token: string, value: string): string {
  const items = value.split("\n");
  let out = text.replace(FENCED_BLOCK, (block, offset: number, whole: string) => {
    if (!block.includes(token)) return block;
    // "## ```{item_list}```": Discord cannot open a code block after other
    // text on the line (it shows the backticks), so each line goes in as
    // inline code instead.
    const lineStart = whole.lastIndexOf("\n", offset - 1) + 1;
    if (whole.slice(lineStart, offset).trim() && block.slice(3, -3).trim() === token) {
      return "`" + token + "`";
    }
    let inner = block.slice(3, -3);
    // "```{item_list}```": the first line would be read as the code language.
    if (inner.startsWith(token)) inner = "\n" + inner;
    if (inner.endsWith(token)) inner = inner + "\n";
    return "```" + inner.split(token).join(plainMarkdown(value)) + "```";
  });
  if (!out.includes(token)) return out;
  out = out
    .split("\n")
    .map((original) => {
      let line = original;
      let done = "";
      while (line.includes(token)) {
        const idx = line.indexOf(token);
        let before = line.slice(0, idx);
        line = line.slice(idx + token.length);
        // Peel wrappers inside out: "||**{x}**||" -> "**", then "||".
        const wrappers: string[] = [];
        for (;;) {
          const wrapper = LINE_WRAPPERS.find((w) => before.endsWith(w) && line.startsWith(w));
          if (!wrapper) break;
          wrappers.push(wrapper);
          before = before.slice(0, -wrapper.length);
          line = line.slice(wrapper.length);
        }
        let pieces = wrappers.includes("`") ? items.map(plainMarkdown) : items;
        for (const wrapper of wrappers) {
          pieces = pieces.map((p) => (p.trim() ? `${wrapper}${p}${wrapper}` : p));
        }
        const prefix = done + before;
        const marker = LINE_MARKER.test(prefix) ? prefix.replace(BLOCK_QUOTE, "") : "";
        done = prefix + pieces.join("\n" + marker);
      }
      return done + line;
    })
    .join("\n");
  return out;
}

/* ------------------------------------------------------------------ */
/* Line-start markdown, for the editor preview                          */
/* ------------------------------------------------------------------ */

/**
 * Discord's line-start markdown: "# " .. "### " headings, "-# " small text,
 * "> " a quoted line, ">>> " quotes the rest of the message, "- " / "* " a
 * bullet. Markers stack ("> ## x", ">>> ## x"). Pure: see the preview test.
 */
export type PreviewLineMarkup = {
  text: string;
  quote: boolean;
  heading: 0 | 1 | 2 | 3;
  small: boolean;
  bullet: boolean;
};

export function previewLines(text: string): PreviewLineMarkup[] {
  let quoteRest = false;
  return text.split("\n").map((raw) => {
    let rest = raw;
    let quote = quoteRest;
    let heading: 0 | 1 | 2 | 3 = 0;
    let small = false;
    let bullet = false;
    for (;;) {
      let m: RegExpExecArray | null;
      if (!quoteRest && (m = /^>>> /.exec(rest))) {
        quoteRest = quote = true;
      } else if (!quote && (m = /^> /.exec(rest))) {
        quote = true;
      } else if (!heading && !small && (m = /^(#{1,3}) (?=\S)/.exec(rest))) {
        heading = (m[1] ?? "#").length as 1 | 2 | 3;
      } else if (!heading && !small && (m = /^-# (?=\S)/.exec(rest))) {
        small = true;
      } else if (!bullet && !heading && (m = /^[-*] (?=\S)/.exec(rest))) {
        bullet = true;
      } else break;
      rest = rest.slice(m[0].length);
    }
    return { text: rest, quote, heading, small, bullet };
  });
}

export const isBlockLine = (line: PreviewLineMarkup) =>
  line.quote || line.heading > 0 || line.small || line.bullet;
