import { Fragment, type ReactNode } from "react";
import { interpolate, type Translator, type Vars } from "./core";

/**
 * Rich text: a translated sentence with elements inside it.
 *
 *   rich(t, "Read the <a>docs</a> before you <b>submit</b>.", {
 *     a: (c) => <Link href="/docs">{c}</Link>,
 *     b: (c) => <strong>{c}</strong>,
 *   })
 *
 * The whole sentence is one dictionary entry, so a translator can move the
 * link to wherever it belongs in their word order. `<br/>`-style self-closing
 * tags call their renderer with no children. Tags may nest. A tag with no
 * renderer keeps its text and drops the markup, so a typo never loses words.
 */
export type RichTags = Readonly<Record<string, (children: ReactNode) => ReactNode>>;

type Node = string | { tag: string; children: Node[] };

const TOKEN = /<(\/?)([a-zA-Z][\w-]*)\s*(\/?)>/g;

/** Parses `<x>…</x>` / `<x/>` markup into a tree. Unbalanced tags are kept as text. */
export function parseRich(template: string): Node[] {
  const root: Node[] = [];
  const stack: { tag: string; children: Node[] }[] = [];
  const top = () => (stack.length ? stack[stack.length - 1]!.children : root);
  let last = 0;
  for (const m of template.matchAll(TOKEN)) {
    const [whole, closing, tag, selfClosing] = m as unknown as [string, string, string, string];
    const at = m.index ?? 0;
    if (at > last) top().push(template.slice(last, at));
    last = at + whole.length;
    if (selfClosing) {
      top().push({ tag, children: [] });
    } else if (!closing) {
      const node = { tag, children: [] as Node[] };
      top().push(node);
      stack.push(node);
    } else if (stack.length && stack[stack.length - 1]!.tag === tag) {
      stack.pop();
    } else {
      top().push(whole);
    }
  }
  if (last < template.length) top().push(template.slice(last));
  return root;
}

function render(nodes: Node[], tags: RichTags, keyPrefix: string): ReactNode[] {
  return nodes.map((n, i) => {
    const key = `${keyPrefix}${i}`;
    if (typeof n === "string") return <Fragment key={key}>{n}</Fragment>;
    const inner = render(n.children, tags, `${key}.`);
    const fn = tags[n.tag];
    return <Fragment key={key}>{fn ? fn(inner.length ? inner : null) : inner}</Fragment>;
  });
}

/** Translate `english`, fill `{vars}`, then render its tags. */
export function rich(t: Translator, english: string, tags: RichTags, vars?: Vars): ReactNode {
  return <>{render(parseRich(interpolate(t.raw(english), vars)), tags, "")}</>;
}
