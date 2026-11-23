import { strict as assert } from "node:assert";
import { test } from "node:test";
import { homeAudience, homeCookieUpdate, homeRewrite, isEarlyViewer } from "../lib/home-preview";

const member = { groups: [{}, {}] };
const inSubscribedGroup = { groups: [{}, { flair: { style: "gold" } }] };

test("the early audience is supporters, members of subscribed groups, and staff", () => {
  assert.equal(isEarlyViewer({ is_supporter: true }), true);
  assert.equal(isEarlyViewer(inSubscribedGroup), true);
  assert.equal(isEarlyViewer({ is_superadmin: true }), true);
  assert.equal(isEarlyViewer({ is_developer: true }), true);
});

test("everyone else is not: signed out, no groups, or only unsubscribed groups", () => {
  assert.equal(isEarlyViewer(null), false);
  assert.equal(isEarlyViewer({}), false);
  assert.equal(isEarlyViewer(member), false);
  assert.equal(isEarlyViewer({ is_supporter: false, groups: [{ flair: null }] }), false);
});

test("an eligible visitor gets the cookie once, and it is then left alone", () => {
  assert.equal(homeCookieUpdate(inSubscribedGroup, undefined), "new");
  assert.equal(homeCookieUpdate(inSubscribedGroup, "new"), undefined);
  assert.equal(homeCookieUpdate(inSubscribedGroup, "garbage"), "new");
});

test("choosing the classic homepage is respected while eligible", () => {
  assert.equal(homeCookieUpdate({ is_supporter: true }, "classic"), undefined);
});

test("the cookie is cleared when the visitor is no longer eligible or signs out", () => {
  assert.equal(homeCookieUpdate(member, "new"), null);
  assert.equal(homeCookieUpdate(null, "new"), null);
  assert.equal(homeCookieUpdate(null, "classic"), null);
  // Nothing to clear: do not send a Set-Cookie on every anonymous page view.
  assert.equal(homeCookieUpdate(null, undefined), undefined);
  assert.equal(homeCookieUpdate(member, undefined), undefined);
});

const at = (over: Partial<Parameters<typeof homeRewrite>[0]>) =>
  homeRewrite({ pathname: "/", host: "www.droptracker.io", cookie: undefined, audience: "subscribers", ...over });

test("only a visitor holding the cookie has / swapped during the early phase", () => {
  assert.equal(at({ cookie: "new" }), "/f5");
  assert.equal(at({}), null);
  assert.equal(at({ cookie: "classic" }), null);
  assert.equal(at({ cookie: "anything-else" }), null);
});

test("only / is ever swapped", () => {
  assert.equal(at({ cookie: "new", pathname: "/leaderboards" }), null);
  assert.equal(at({ cookie: "new", pathname: "/f5" }), null);
  assert.equal(at({ cookie: "new", pathname: "" }), null);
});

test("the Discord Activity's root is never swapped", () => {
  assert.equal(at({ cookie: "new", host: "activity.droptracker.io" }), null);
  assert.equal(at({ audience: "everyone", host: "activity.droptracker.io" }), null);
  assert.equal(at({ cookie: "new", host: "www.droptracker.io:443" }), "/f5");
});

test("the public launch swaps / for everyone, except those who chose classic", () => {
  assert.equal(at({ audience: "everyone" }), "/f5");
  assert.equal(at({ audience: "everyone", cookie: "classic" }), null);
});

test("off serves the old homepage to everyone, cookie or not", () => {
  assert.equal(at({ audience: "off", cookie: "new" }), null);
});

test("an unset or unknown audience setting means everyone: the page is public", () => {
  assert.equal(homeAudience(undefined), "everyone");
  assert.equal(homeAudience("nonsense"), "everyone");
  assert.equal(homeAudience("everyone"), "everyone");
});

test("the audience can still be narrowed or closed by setting", () => {
  assert.equal(homeAudience("subscribers"), "subscribers");
  assert.equal(homeAudience("off"), "off");
});

test("with no setting, an anonymous visitor to / gets the new homepage", () => {
  assert.equal(
    homeRewrite({ pathname: "/", host: "www.droptracker.io", cookie: undefined, audience: homeAudience(undefined) }),
    "/f5",
  );
});
