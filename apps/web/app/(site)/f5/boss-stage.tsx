"use client";

/**
 * The hero's boss stage: the 3D scene (stage.ts), the panel describing whoever
 * is on it, the rail that picks the boss, and the card that appears when an
 * item is hovered.
 *
 * React owns only the selection. The panel and rail are server-rendered with
 * the first boss so the hero reads complete before three.js arrives; the canvas
 * fades in once the first model has been drawn.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { Route } from "next";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/home";
import { useReducedMotion } from "../(home)/live-hooks";
import { ASSET_BASE, type BossInfo } from "./content";
import { ItemHud, type HudTarget } from "./item-hud";
import type { BossStage as StageHandle, StageSpec } from "./stage";

export type StageBoss = BossInfo & {
  href: string;
  /** This month's platform-wide figures; absent when nothing was tracked. */
  live?: { rank: number; loot: string; lootShort: string; drops: string; players: string };
  dropLinks: { href: string }[];
};

/** Seconds a boss holds the stage before the next one is summoned. */
const HOLD_SECONDS = 16;
/** After a visitor picks a boss, leave it alone for this long. */
const HANDS_OFF_SECONDS = 60;
/**
 * Where the boss stands on a wide hero, as a fraction of the page's content
 * column (the copy takes the left of it, the info panel the right). Narrow
 * heroes stack instead and centre the boss.
 */
const WIDE_FOCUS = 0.57;
const CONTENT_WIDTH = 1152;
const WIDE_QUERY = "(min-width: 1100px)";
/** Must match stage.ts MAX_ORBIT: how many of a boss's items are in the ring. */
const ORBITING = 8;

const specOf = (boss: StageBoss): StageSpec => ({
  key: boss.slug,
  forms: boss.forms.map((f) => `bosses/${f.slug}`),
  loot: boss.drops.map((d) => d.file),
  accent: boss.accent,
});

export function BossStage({ bosses, month }: { bosses: StageBoss[]; month: string }) {
  const [index, setIndex] = useState(0);
  const [formIndex, setFormIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turned, setTurned] = useState(false);
  const [hud, setHud] = useState<HudTarget | null>(null);
  const reduced = useReducedMotion();
  // The scene is built once and told when this changes (stage.setReducedMotion):
  // rebuilding it blanked the boss on phones (suggestion #270).
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const t = useT();

  const rootRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<StageHandle | null>(null);
  const handsOffUntil = useRef(0);
  const visible = useRef(true);
  const indexRef = useRef(0);
  indexRef.current = index;
  const bossesRef = useRef(bosses);
  bossesRef.current = bosses;

  const boss = bosses[Math.min(index, bosses.length - 1)]!;
  const form = boss.forms[Math.min(formIndex, boss.forms.length - 1)]!;
  const anyLive = useMemo(() => bosses.some((b) => b.live), [bosses]);

  const holdOff = useCallback(() => {
    handsOffUntil.current = Date.now() + HANDS_OFF_SECONDS * 1000;
  }, []);

  // `/f5#boss=zulrah` opens on that boss and holds it.
  useEffect(() => {
    const slug = /boss=([a-z0-9-]+)/.exec(window.location.hash)?.[1];
    const i = slug ? bosses.findIndex((b) => b.slug === slug || b.forms.some((f) => f.slug === slug)) : -1;
    if (i >= 0) {
      handsOffUntil.current = Date.now() + 10 * 60 * 1000;
      setIndex(i);
    }
    // Read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Card position for an orbiting item, in the stage root's coordinates. */
  const hudAt = useCallback((itemIndex: number, x: number, y: number): HudTarget | null => {
    const b = bossesRef.current[indexRef.current];
    const drop = b?.drops[itemIndex];
    const wrap = wrapRef.current;
    const root = rootRef.current;
    if (!b || !drop || !wrap || !root) return null;
    const wr = wrap.getBoundingClientRect();
    const rr = root.getBoundingClientRect();
    return {
      item: drop,
      href: b.dropLinks[itemIndex]?.href ?? "#",
      x: x + wr.left - rr.left,
      y: y + wr.top - rr.top,
      pinned: true,
    };
  }, []);

  // Build the scene once. three.js is imported here, not at module scope, so it
  // stays out of the page's first bundle.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let disposed = false;
    let stage: StageHandle | null = null;
    let cleanup = () => {};

    (async () => {
      try {
        const [THREE, { createBossStage }] = await Promise.all([import("three"), import("./stage")]);
        if (disposed) return;
        stage = createBossStage(THREE, canvas, {
          reducedMotion: reducedRef.current,
          onReady: () => setReady(true),
          onError: () => setFailed(true),
          onForm: (i) => setFormIndex(i),
          onHover: (hit) => {
            if (!hit) {
              setHud((h) => (h && !h.fromGrid ? null : h));
              return;
            }
            handsOffUntil.current = Date.now() + HANDS_OFF_SECONDS * 1000;
            setHud(hudAt(hit.index, hit.x, hit.y));
          },
          onPick: (i) => {
            const href = bossesRef.current[indexRef.current]?.dropLinks[i]?.href;
            if (href) window.location.assign(href);
          },
        });
      } catch {
        // No WebGL (or it was refused): the panel and rail still work as a
        // plain boss directory, with the portrait standing in for the model.
        if (!disposed) setFailed(true);
        return;
      }
      stageRef.current = stage;

      const wide = window.matchMedia(WIDE_QUERY);
      const fit = () => {
        const w = wrap.clientWidth;
        stage!.resize(w, wrap.clientHeight);
        const column = Math.min(CONTENT_WIDTH, w);
        const focus = wide.matches ? ((w - column) / 2 + column * WIDE_FOCUS) / w : 0.5;
        stage!.setFocus(focus);
        // The backdrop glow and the hint follow the boss.
        rootRef.current?.style.setProperty("--f5-focus", `${(focus * 100).toFixed(2)}%`);
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(wrap);
      wide.addEventListener("change", fit);

      // Stop drawing when nobody can see it.
      const io = new IntersectionObserver(([entry]) => {
        visible.current = entry?.isIntersecting ?? true;
        stage!.setRunning(visible.current && !document.hidden);
      });
      io.observe(wrap);
      const onVisibility = () => stage!.setRunning(visible.current && !document.hidden);
      document.addEventListener("visibilitychange", onVisibility);

      stage.show(specOf(bossesRef.current[indexRef.current]!));

      cleanup = () => {
        ro.disconnect();
        io.disconnect();
        wide.removeEventListener("change", fit);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    })();

    return () => {
      disposed = true;
      cleanup();
      stage?.dispose();
      stageRef.current = null;
    };
  }, [hudAt]);

  useEffect(() => {
    stageRef.current?.setReducedMotion(reduced);
  }, [reduced]);

  // The slug, not the object: a server resync hands over new objects for the
  // same boss, and that must not restart its entrance.
  useEffect(() => {
    setFormIndex(0);
    setHud(null);
    stageRef.current?.show(specOf(bossesRef.current[indexRef.current]!));
  }, [boss.slug]);

  // Rotate through the line-up unless the visitor has taken over.
  useEffect(() => {
    if (reduced || bosses.length < 2) return;
    const timer = setInterval(() => {
      if (document.hidden || !visible.current) return;
      if (Date.now() < handsOffUntil.current) return;
      setIndex((i) => (i + 1) % bosses.length);
    }, HOLD_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [reduced, bosses.length]);

  // Keep the active chip in view without moving the page.
  useEffect(() => {
    const rail = railRef.current;
    const chip = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!rail || !chip) return;
    const target = chip.offsetLeft - rail.clientWidth / 2 + chip.clientWidth / 2;
    rail.scrollTo({ left: target, behavior: reduced ? "auto" : "smooth" });
  }, [index, reduced]);

  const pick = useCallback(
    (i: number) => {
      holdOff();
      setIndex(i);
    },
    [holdOff],
  );

  /** Hovering or focusing an icon in the panel: bring its item forward and card it. */
  const showFromGrid = useCallback(
    (itemIndex: number, el: HTMLElement) => {
      holdOff();
      const root = rootRef.current;
      const drop = boss.drops[itemIndex];
      if (!root || !drop) return;
      stageRef.current?.highlight(itemIndex < ORBITING ? itemIndex : null);
      const r = el.getBoundingClientRect();
      const rr = root.getBoundingClientRect();
      const grid = el.closest("ul")?.getBoundingClientRect() ?? r;
      setHud({
        item: drop,
        href: boss.dropLinks[itemIndex]?.href ?? "#",
        // Left edge of the whole grid, level with this icon.
        x: grid.left - rr.left,
        y: r.top + r.height / 2 - rr.top,
        pinned: false,
        fromGrid: true,
      });
    },
    [boss, holdOff],
  );

  const hideFromGrid = useCallback(() => {
    stageRef.current?.highlight(null);
    setHud((h) => (h?.fromGrid ? null : h));
  }, []);

  const raid = boss.title !== boss.forms[0]!.name;

  return (
    <div
      className="f5-stage"
      ref={rootRef}
      data-ready={ready || undefined}
      data-failed={failed || undefined}
      style={{ "--f5-accent": boss.accent } as CSSProperties}
    >
      <div
        className="f5-stage-view"
        ref={wrapRef}
        onPointerDown={() => {
          holdOff();
          setTurned(true);
        }}
      >
        <canvas ref={canvasRef} aria-hidden />
        {failed && (
          <img
            className="f5-stage-still"
            src={`${ASSET_BASE}/thumbs/${form.slug}.png`}
            alt={form.name}
            width={220}
            height={220}
          />
        )}
        {!failed && !turned && (
          <p className="f5-stage-hint">
            {rich(t, "Drag to turn · <hover>hover</hover><tap>tap</tap> an item", {
              hover: (c) => <span className="f5-if-hover">{c}</span>,
              tap: (c) => <span className="f5-if-touch">{c}</span>,
            })}
          </p>
        )}

        {/* Narrow screens only: the full panel sits below the pitch there, so the
            scene itself says who is on it. Decorative duplicate of the panel. */}
        <div className="f5-stage-cap" aria-hidden>
          <p>
            {boss.live ? (
              <>
                {rich(t, "<b>#{rank}</b> richest in {month}", { b: (c) => <b>{c}</b> }, {
                  rank: boss.live.rank,
                  month,
                })}
              </>
            ) : (
              boss.lair
            )}
          </p>
          <strong key={boss.slug}>{boss.title}</strong>
          <span>
            {form.name !== boss.title ? `${form.name} · ` : ""}
            {boss.live
              ? t("{loot} looted", { loot: boss.live.loot })
              : t("Combat {level}", { level: form.combat.toLocaleString("en-US") })}
          </span>
        </div>
      </div>

      <aside className="f5-info" aria-live="polite" aria-atomic>
        <p className="f5-info-kicker">
          {boss.live ? (
            <>
              {rich(t, "<b>#{rank}</b> richest in {month}", { b: (c) => <b>{c}</b> }, {
                rank: boss.live.rank,
                month,
              })}
            </>
          ) : (
            boss.lair
          )}
        </p>
        <h2 key={boss.slug} className="f5-info-name">
          {boss.title}
        </h2>
        <p className="f5-info-meta">
          {raid && <>{form.name} · </>}
          {t("Combat {level}", { level: form.combat.toLocaleString("en-US") })}
          {boss.live && <> · {boss.lair}</>}
        </p>

        {boss.forms.length > 1 && (
          <div className="f5-forms" role="group" aria-label={t("Variant")}>
            {boss.forms.map((f, i) => (
              <button
                key={f.slug}
                type="button"
                aria-pressed={i === formIndex}
                onClick={() => {
                  holdOff();
                  stageRef.current?.setForm(i);
                  setFormIndex(i);
                }}
              >
                {f.name}
              </button>
            ))}
          </div>
        )}

        {boss.live && (
          <dl className="f5-info-live">
            <div>
              <dt>{t("looted")}</dt>
              <dd>{boss.live.loot}</dd>
            </div>
            <div>
              <dt>{t("drops")}</dt>
              <dd>{boss.live.drops}</dd>
            </div>
            <div>
              <dt>{t("players")}</dt>
              <dd>{boss.live.players}</dd>
            </div>
          </dl>
        )}

        {boss.drops.length > 0 && (
          <>
            <p className="f5-info-label">{t("Hunted for")}</p>
            <ul className="f5-loot" onPointerLeave={hideFromGrid}>
              {boss.drops.map((drop, i) => (
                <li key={drop.itemId}>
                  <Link
                    href={(boss.dropLinks[i]?.href ?? "#") as Route}
                    aria-label={drop.pet ? t("{name} (pet)", { name: drop.name }) : drop.name}
                    data-pet={drop.pet || undefined}
                    onPointerEnter={(e) => showFromGrid(i, e.currentTarget)}
                    onFocus={(e) => showFromGrid(i, e.currentTarget)}
                    onBlur={hideFromGrid}
                  >
                    <img src={`/img/itemdb/${drop.itemId}.png`} alt="" width={36} height={32} loading="lazy" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <Link href={boss.href as Route} className="f5-info-more">
          {t("Drop table and leaderboards →")}
        </Link>
      </aside>

      <nav className="f5-rail" aria-label={t("Choose a boss")}>
        <p className="f5-rail-label">
          {anyLive ? t("Richest in {month}", { month }) : t("Bestiary")}
        </p>
        <div className="f5-rail-track" ref={railRef}>
          {bosses.map((b, i) => (
            <button
              key={b.slug}
              type="button"
              className="f5-chip"
              aria-pressed={i === index}
              aria-label={
                b.live
                  ? t("{name}, number {rank}, {loot} looted", {
                      name: b.title,
                      rank: b.live.rank,
                      loot: b.live.loot,
                    })
                  : b.title
              }
              title={b.title}
              style={{ "--f5-chip": b.accent } as CSSProperties}
              onClick={() => pick(i)}
            >
              <span className="f5-chip-art">
                <img src={`${ASSET_BASE}/thumbs/${b.slug}.png`} alt="" width={48} height={48} loading="lazy" />
                {b.live && <i>{b.live.rank}</i>}
              </span>
              {b.live && <span className="f5-chip-value">{b.live.lootShort}</span>}
            </button>
          ))}
        </div>
      </nav>

      {hud && <ItemHud target={hud} npc={form.site} bossName={form.name} onClose={() => setHud(null)} />}
    </div>
  );
}
