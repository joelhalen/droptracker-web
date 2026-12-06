import { test } from "node:test";
import assert from "node:assert/strict";
import {
  interpolate,
  localeFromAcceptLanguage,
  makeTranslator,
  normalizeLocale,
  placeholdersOf,
  pluralKey,
  tagsOf,
} from "../lib/i18n/core";
import { requestLocale, staticLocalePath } from "../lib/i18n/routing";
import { parseRich } from "../lib/i18n/rich";

const NL = {
  Leaderboards: "Ranglijsten",
  "Welcome back, {name}": "Welkom terug, {name}",
  [pluralKey("{count} drop", "{count} drops")]: "{count} drop|{count} drops",
  [pluralKey("{count} tile", "{count} tiles")]: "{count} vakje|{count} vakjes",
  Empty: "",
};

test("English renders the key itself, with placeholders filled", () => {
  const t = makeTranslator("en", NL);
  assert.equal(t("Leaderboards"), "Leaderboards");
  assert.equal(t("Welcome back, {name}", { name: "Zezima" }), "Welcome back, Zezima");
  assert.equal(t.locale, "en");
});

test("Dutch translates, and falls back to English when an entry is missing or blank", () => {
  const t = makeTranslator("nl", NL);
  assert.equal(t("Leaderboards"), "Ranglijsten");
  assert.equal(t("Welcome back, {name}", { name: "Zezima" }), "Welkom terug, Zezima");
  assert.equal(t("Not translated yet"), "Not translated yet");
  assert.equal(t("Empty"), "Empty");
});

test("plurals pick one/other and fill {count}", () => {
  const nl = makeTranslator("nl", NL);
  assert.equal(nl.plural(1, "{count} tile", "{count} tiles"), "1 vakje");
  assert.equal(nl.plural(3, "{count} tile", "{count} tiles"), "3 vakjes");
  assert.equal(nl.plural(0, "{count} tile", "{count} tiles"), "0 vakjes");
  const en = makeTranslator("en", NL);
  assert.equal(en.plural(1, "{count} tile", "{count} tiles"), "1 tile");
  assert.equal(nl.plural(2, "{count} pet", "{count} pets"), "2 pets", "untranslated plural falls back");
});

test("unknown placeholders stay visible rather than vanishing", () => {
  assert.equal(interpolate("Hi {name} {who}", { name: "A" }), "Hi A {who}");
  assert.equal(interpolate("{n} left", { n: 0 }), "0 left");
});

test("locale normalisation and Accept-Language", () => {
  assert.equal(normalizeLocale("nl-NL"), "nl");
  assert.equal(normalizeLocale("NL"), "nl");
  assert.equal(normalizeLocale("de"), "en");
  assert.equal(normalizeLocale(undefined), "en");
  assert.equal(localeFromAcceptLanguage("nl-BE,nl;q=0.9,en;q=0.8"), "nl");
  assert.equal(localeFromAcceptLanguage("en-US,en;q=0.9,nl;q=0.5"), "en");
  assert.equal(localeFromAcceptLanguage("de-DE,fr;q=0.5"), null);
  assert.equal(localeFromAcceptLanguage("de,nl;q=0.4"), "nl");
});

test("request locale: the stored choice wins; browser language only when auto-detect is on", () => {
  assert.equal(requestLocale({ cookie: "nl", acceptLanguage: "en", autoDetect: true }), "nl");
  assert.equal(requestLocale({ cookie: "en", acceptLanguage: "nl", autoDetect: true }), "en");
  assert.equal(requestLocale({ cookie: undefined, acceptLanguage: "nl", autoDetect: false }), "en");
  assert.equal(requestLocale({ cookie: undefined, acceptLanguage: "nl", autoDetect: true }), "nl");
});

test("static pages map to their per-language copy; everything else is untouched", () => {
  assert.equal(staticLocalePath("/", "nl"), "/l/nl");
  assert.equal(staticLocalePath("/f5", "en"), "/l/en/f5");
  assert.equal(staticLocalePath("/premium", "nl"), "/l/nl/premium");
  assert.equal(staticLocalePath("/docs/api", "nl"), "/l/nl/docs/api");
  assert.equal(staticLocalePath("/docs/getting-started", "nl"), null);
  assert.equal(staticLocalePath("/players/5", "nl"), null);
});

test("every static path has a prerendered copy under app/l/[locale]", async () => {
  const { existsSync } = await import("node:fs");
  const { STATIC_LOCALIZED_PATHS } = await import("../lib/i18n/routing");
  for (const p of STATIC_LOCALIZED_PATHS) {
    const dir = p === "/" ? "(home)" : p.slice(1);
    assert.ok(existsSync(new URL(`../app/l/[locale]/${dir}/page.tsx`, import.meta.url)), p);
  }
});

test("rich text parses tags, nesting, self-closing and keeps stray markup as text", () => {
  assert.deepEqual(parseRich("Read the <a>docs</a>."), ["Read the ", { tag: "a", children: ["docs"] }, "."]);
  assert.deepEqual(parseRich("<b>x <i>y</i></b>"), [
    { tag: "b", children: ["x ", { tag: "i", children: ["y"] }] },
  ]);
  assert.deepEqual(parseRich("a<br/>b"), ["a", { tag: "br", children: [] }, "b"]);
  assert.deepEqual(parseRich("5 </b> 6"), ["5 ", "</b>", " 6"]);
});

test("placeholder and tag extraction for the checker", () => {
  assert.deepEqual(placeholdersOf("{b} and {a} and {b}"), ["a", "b"]);
  assert.deepEqual(tagsOf("Read <a>this</a> and <br/>"), ["a", "br"]);
});
