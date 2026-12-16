/**
 * Product analytics, browser side (services/product_analytics.py).
 *
 * Page views carry the route *pattern* (/players/[id]), never names, slugs or
 * query strings. A signed-out visitor is a random id kept in localStorage
 * (`dt_aid`), made only after the server has said analytics is on for them
 * (`X-Analytics: on`). Events queue in memory and go in small batches; when
 * the server says the flag is off ("off"), sending stops for the rest of the
 * visit. Everything here fails silently.
 */
const ENDPOINT = "/api/analytics/beacon";
const OFF_KEY = "dt_aoff";
const AID_KEY = "dt_aid";
const ON_KEY = "dt_aon";
const FLUSH_MS = 10_000;
const MAX_QUEUE = 20;

// A path segment after one of these is an entity id or name.
const ENTITY_PARENTS = new Set([
  "players",
  "player",
  "groups",
  "group",
  "events",
  "event",
  "npcs",
  "npc",
  "items",
  "item",
  "wrapped",
  "tickets",
  "competitions",
  "clan-log",
  "sites",
  "u",
  "l",
  "docs",
]);

type Queued = {
  name: "page_view" | "feature_use";
  props: Record<string, string | number | boolean>;
};

let queue: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function off(): boolean {
  try {
    return sessionStorage.getItem(OFF_KEY) === "1";
  } catch {
    return true;
  }
}

function anonId(): string | undefined {
  try {
    if (localStorage.getItem(ON_KEY) !== "1") return undefined;
    let id = localStorage.getItem(AID_KEY);
    if (!id || !/^[0-9a-f]{32}$/.test(id)) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(AID_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}

/** "/players/Zezima/loot" -> "/players/[id]/loot" */
export function routePattern(pathname: string): string {
  const parts = pathname.split("?")[0]!.split("/").filter(Boolean);
  const out = parts.map((seg, i) => {
    if (i > 0 && ENTITY_PARENTS.has(parts[i - 1]!.toLowerCase())) return "[id]";
    if (/^\d+$/.test(seg) || seg.length > 32) return "[id]";
    return seg.toLowerCase();
  });
  return ("/" + out.join("/")).slice(0, 120);
}

function body(): string {
  const events = queue;
  queue = [];
  return JSON.stringify({ events, anon_id: anonId() });
}

export function flush(useBeacon = false): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length || off()) {
    queue = [];
    return;
  }
  const payload = body();
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, payload);
      return;
    }
    void fetch(ENDPOINT, { method: "POST", body: payload, keepalive: true })
      .then((res) => {
        const state = res.headers.get("x-analytics");
        if (state === "off") {
          sessionStorage.setItem(OFF_KEY, "1");
          localStorage.removeItem(ON_KEY);
          localStorage.removeItem(AID_KEY);
        } else if (state === "on") {
          localStorage.setItem(ON_KEY, "1");
        }
      })
      .catch(() => {});
  } catch {
    /* never surface */
  }
}

function enqueue(e: Queued): void {
  if (typeof window === "undefined" || off()) return;
  queue.push(e);
  if (queue.length >= MAX_QUEUE) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
}

export function trackPageView(pathname: string): void {
  enqueue({ name: "page_view", props: { route: routePattern(pathname) } });
}

/** Call from a feature's own click handler: trackFeature("lootboard.download"). */
export function trackFeature(feature: string): void {
  enqueue({ name: "feature_use", props: { feature: feature.slice(0, 80) } });
}
