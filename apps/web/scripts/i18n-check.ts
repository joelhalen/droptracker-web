/**
 * Translation checker — `pnpm i18n:check` (from apps/web).
 *
 * Finds every translatable string in the code — `t("…")`, `t.plural(n, "…", "…")`,
 * `t.raw("…")`, `rich(t, "…", …)` and `msg("…")` — and checks it against the
 * dictionaries in `locales/nl/*.json`:
 *
 *   missing      used in code, no Dutch for it where that file looks it up
 *   mismatched   a translation whose {placeholders} or <tags> differ from the
 *                English (always an error: it would drop a value or a link)
 *   unused       dictionary entries no code uses any more
 *   non-literal  t(someVariable) — fine for labels marked with msg(), listed
 *                with --verbose so stray dynamic keys can be audited
 *
 * Where a file looks strings up ("its areas"):
 *   - a `// i18n-area: <area>` comment anywhere in the file wins;
 *   - else the `lib/i18n/areas/<area>` modules it imports (client components);
 *   - else, if it imports `@/lib/i18n/server`, every area (server code);
 *   - else `common`.
 * Every area hook includes `common`, so a key in common satisfies any file.
 *
 * Flags:
 *   --strict          exit non-zero on missing keys too (CI once translated)
 *   --missing[=area]  print missing keys as JSON `{ "English": "" }` grouped by
 *                     the area they belong in, with where each is used
 *   --prune           delete unused entries from the dictionaries
 *   --sort            rewrite dictionaries sorted (also done by --prune)
 *   --merge           fold locales/nl/_incoming/<job>.<area>.json into the area files
 *   --verbose         list non-literal calls
 */
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { pluralKey, placeholdersOf, tagsOf } from "../lib/i18n/core";

const ROOT = new URL("..", import.meta.url).pathname;
const SCAN_DIRS = ["app", "components", "lib"];
const AREAS = ["common", "home", "players", "groups", "events", "account", "activity"] as const;
type Area = (typeof AREAS)[number];
const ANY = "*" as const;

const args = new Set(process.argv.slice(2).map((a) => a.split("=")[0]));
const argValue = (name: string) =>
  process.argv.slice(2).find((a) => a.startsWith(`${name}=`))?.split("=")[1];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".next")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mts)$/.test(name) && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

type Use = { key: string; file: string; line: number; areas: Area[] | typeof ANY };

const uses: Use[] = [];
const nonLiteral: string[] = [];

function literal(node: ts.Expression | undefined): string | null {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

function fileAreas(src: string): Area[] | typeof ANY {
  const tagged = src.match(/\/\/\s*i18n-area:\s*([a-z]+)/);
  if (tagged && (AREAS as readonly string[]).includes(tagged[1]!)) return [tagged[1] as Area];
  const imported = [...src.matchAll(/["']@\/lib\/i18n\/areas\/([a-z]+)["']/g)]
    .map((m) => m[1]!)
    .filter((a): a is Area => (AREAS as readonly string[]).includes(a));
  if (imported.length) return [...new Set(imported)];
  if (/["']@\/lib\/i18n\/server["']/.test(src)) return ANY;
  return ["common"];
}

for (const dir of SCAN_DIRS) {
  for (const file of walk(join(ROOT, dir))) {
    if (file.includes("/lib/i18n/")) continue;
    const src = readFileSync(file, "utf8");
    if (!/\b(t|msg|rich)\b/.test(src)) continue;
    const areas = fileAreas(src);
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const rel = relative(ROOT, file);
    const record = (key: string, node: ts.Node) =>
      uses.push({ key, file: rel, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, areas });
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const [a0, a1, a2] = node.arguments;
        if (ts.isIdentifier(callee) && (callee.text === "t" || callee.text === "msg")) {
          const k = literal(a0);
          if (k !== null) record(k, node);
          else if (a0) nonLiteral.push(`${rel}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${callee.text}(${a0.getText(sf).slice(0, 60)})`);
        } else if (ts.isIdentifier(callee) && callee.text === "rich") {
          const k = literal(a1);
          if (k !== null) record(k, node);
        } else if (
          ts.isPropertyAccessExpression(callee) &&
          ts.isIdentifier(callee.expression) &&
          callee.expression.text === "t"
        ) {
          if (callee.name.text === "plural") {
            const one = literal(a1);
            const other = literal(a2);
            if (one !== null && other !== null) record(pluralKey(one, other), node);
          } else if (callee.name.text === "raw") {
            const k = literal(a0);
            if (k !== null) record(k, node);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

// ---- registries ------------------------------------------------------------
// Shared registries in packages/api-types (group settings, premium features,
// …) hold labels the UI renders with t(field.label). Their `label`, `help`,
// `description` and `placeholder` strings count as used, and must be
// translated in the area named here (where their components look them up).
const REGISTRIES: Record<string, Area> = {
  "group-config.ts": "groups",
  "group-stats.ts": "groups",
  "rank-roles.ts": "groups",
  "recap-design.ts": "groups",
  "page-layouts.ts": "groups",
  "sites.ts": "groups",
  "popup-notices.ts": "groups",
  "entitlements.ts": "account",
  "tier-flair.ts": "account",
  // Files whose label maps / messages use a local msg() or an optional t:
  "pvp.ts": "groups",
  "group-bank.ts": "groups",
  "index.ts": "groups",
  "member-messages.ts": "account",
};
const REGISTRY_PROPS = new Set(["label", "help", "description", "placeholder"]);
const REG_DIR = join(ROOT, "..", "..", "packages", "api-types", "src");
for (const [name, area] of Object.entries(REGISTRIES)) {
  const file = join(REG_DIR, name);
  if (!existsSync(file)) continue;
  const src = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const rel = relative(ROOT, file);
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      REGISTRY_PROPS.has(node.name.text)
    ) {
      const k = literal(node.initializer as ts.Expression);
      if (k && /[a-zA-Z]{2}/.test(k)) {
        uses.push({ key: k, file: rel, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, areas: [area] });
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "msg" || node.expression.text === "t")
    ) {
      const k = literal(node.arguments[0]);
      if (k) uses.push({ key: k, file: rel, line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, areas: [area] });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// ---- dictionaries ----------------------------------------------------------
const dictPath = (a: Area) => join(ROOT, "locales", "nl", `${a}.json`);
const dicts = Object.fromEntries(
  AREAS.map((a) => [a, JSON.parse(readFileSync(dictPath(a), "utf8")) as Record<string, string>]),
) as Record<Area, Record<string, string>>;
/** What is actually on disk (pre-incoming), for --sort/--prune rewrites. */
const onDisk = (a: Area) => JSON.parse(readFileSync(dictPath(a), "utf8")) as Record<string, string>;

// Work in progress: translations written to `locales/nl/_incoming/<job>.<area>.json`
// (one file per parallel worker, so nobody edits the same JSON at once) count
// as present for the checker, but are not shipped until `--merge` folds them
// into the area files.
const INCOMING = join(ROOT, "locales", "nl", "_incoming");
const incoming: { file: string; area: Area; dict: Record<string, string> }[] = [];
for (const name of existsSync(INCOMING) ? readdirSync(INCOMING) : []) {
  const m = name.match(/^[\w-]+\.([a-z]+)\.json$/);
  if (!m || !(AREAS as readonly string[]).includes(m[1]!)) continue;
  incoming.push({
    file: join(INCOMING, name),
    area: m[1] as Area,
    dict: JSON.parse(readFileSync(join(INCOMING, name), "utf8")) as Record<string, string>,
  });
}
if (args.has("--merge")) {
  for (const inc of incoming) {
    for (const [en, nl] of Object.entries(inc.dict)) {
      if (!nl) continue;
      const prev = dicts[inc.area][en];
      if (prev && prev !== nl) {
        console.log(`CONFLICT ${inc.area}: ${JSON.stringify(en)} keeps ${JSON.stringify(prev)}, not ${JSON.stringify(nl)} (${relative(ROOT, inc.file)})`);
        continue;
      }
      dicts[inc.area][en] = nl;
    }
    unlinkSync(inc.file);
  }
  incoming.length = 0;
  args.add("--sort");
}
for (const inc of incoming) {
  for (const [en, nl] of Object.entries(inc.dict)) {
    if (nl && !dicts[inc.area][en]) dicts[inc.area][en] = nl;
  }
}

const has = (a: Area, key: string) => typeof dicts[a][key] === "string" && dicts[a][key] !== "";

const missing = uses.filter((u) =>
  u.areas === ANY
    ? !AREAS.some((a) => has(a, u.key))
    : !has("common", u.key) && !u.areas.some((a) => has(a, u.key)),
);

const mismatched: string[] = [];
for (const a of AREAS) {
  for (const [en, nl] of Object.entries(dicts[a])) {
    if (!nl) continue;
    const pe = placeholdersOf(en).join(",");
    const pn = placeholdersOf(nl).join(",");
    const te = tagsOf(en).join(",");
    const tn = tagsOf(nl).join(",");
    const plural = en.includes("|") === nl.includes("|");
    if (pe !== pn || te !== tn || !plural) {
      mismatched.push(`${a}: ${JSON.stringify(en)} → ${JSON.stringify(nl)}  [{${pe}} vs {${pn}}, <${te}> vs <${tn}>]`);
    }
  }
}

const used = new Set(uses.map((u) => u.key));
const unused = AREAS.flatMap((a) => Object.keys(dicts[a]).filter((k) => !used.has(k)).map((k) => `${a}: ${k}`));

// ---- output ----------------------------------------------------------------
function writeDict(a: Area, d: Record<string, string>) {
  const sorted = Object.fromEntries(Object.keys(d).sort((x, y) => x.localeCompare(y)).map((k) => [k, d[k]!]));
  writeFileSync(dictPath(a), JSON.stringify(sorted, null, 2) + "\n");
}

const merged = args.has("--merge");
if (args.has("--prune")) {
  for (const a of AREAS) {
    const base = merged ? dicts[a] : onDisk(a);
    writeDict(a, Object.fromEntries(Object.entries(base).filter(([k]) => used.has(k))));
  }
} else if (args.has("--sort")) {
  for (const a of AREAS) writeDict(a, merged ? dicts[a] : onDisk(a));
}

if (args.has("--missing")) {
  const only = argValue("--missing");
  const grouped: Record<string, Record<string, string[]>> = {};
  for (const u of missing) {
    const area = u.areas === ANY ? "common" : (u.areas.find((a) => a !== "common") ?? "common");
    if (only && area !== only) continue;
    ((grouped[area] ??= {})[u.key] ??= []).push(`${u.file}:${u.line}`);
  }
  console.log(JSON.stringify(grouped, null, 2));
  process.exit(0);
}

const uniqueMissing = new Set(missing.map((u) => u.key));
console.log(`strings in code: ${used.size}  missing Dutch: ${uniqueMissing.size}  unused entries: ${unused.length}  mismatched: ${mismatched.length}`);
const byArea: Record<string, number> = {};
for (const u of missing) {
  const area = u.areas === ANY ? "(server)" : u.areas.join("+");
  byArea[area] = (byArea[area] ?? 0) + 1;
}
for (const [a, n] of Object.entries(byArea)) console.log(`  missing in ${a}: ${n}`);
for (const m of mismatched) console.error(`MISMATCH ${m}`);
if (args.has("--verbose")) {
  for (const u of unused) console.log(`unused   ${u}`);
  for (const n of nonLiteral) console.log(`dynamic  ${n}`);
  for (const u of missing) console.log(`missing  ${u.file}:${u.line}  ${JSON.stringify(u.key)}`);
}
if (mismatched.length || (args.has("--strict") && uniqueMissing.size)) process.exit(1);
