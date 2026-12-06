# Translations

The site is written in English; each other language is a set of dictionaries
here that map the English text to its translation. Read `lib/i18n/core.ts` for
the model and `GLOSSARY.md` for how Dutch should read.

```
locales/nl/common.json     shared components, site chrome  (shipped on every page)
locales/nl/home.json       homepage (/, /f5)
locales/nl/players.json    players, NPCs, items, leaderboards, PBs, search, item values
locales/nl/groups.json     public group pages + group admin (settings, members, embeds, points, …)
locales/nl/events.json     events (public + admin), loot sweep, board game
locales/nl/account.json    dashboard, settings, submit, register, tickets, suggestions, premium, docs, legal
locales/nl/activity.json   the Discord Activity
```

## Writing translatable code

```tsx
// client component
import { useT } from "@/lib/i18n/areas/events";
const t = useT();
<h2>{t("Team standings")}</h2>
<p>{t("{name} completed {task}", { name, task })}</p>
<span>{t.plural(n, "{count} tile", "{count} tiles")}</span>
{rich(t, "Read the <a>rules</a> first.", { a: (c) => <Link href="/docs">{c}</Link> })}

// server component / metadata / server action
import { getT } from "@/lib/i18n/server";
const t = await getT();

// a label defined away from where it renders
import { msg } from "@/lib/i18n";
const LABELS = { bingo: msg("Bingo board") };
…{t(LABELS[kind])}
```

- Translate whole sentences, never fragments glued together (`t("Won by") + name`
  breaks Dutch word order). Use placeholders.
- Never wrap item/NPC/boss names or anything that comes from the database.
- Superadmin staff pages (`/admin/*`, `components/admin/*`) stay English.

## Adding or changing strings

1. Write the English in code as usual, wrapped.
2. `pnpm i18n:check` lists what has no Dutch yet. `pnpm i18n:check --missing=events`
   prints the missing strings as JSON, ready to fill in.
3. Add the Dutch to the right area file. The checker rejects a translation
   whose `{placeholders}` or `<tags>` differ from the English.
4. Changing English text orphans the old entry: `pnpm i18n:check --prune`
   removes unused entries.

Anything not yet translated shows in English, so a missing entry is never a
broken page.

## Static pages

The cacheable pages (homepage, premium, docs index, …) are prerendered once
per language under `app/l/[locale]/`, and the middleware serves the visitor's
copy. To make a new page static, see `lib/i18n/routing.ts`.
