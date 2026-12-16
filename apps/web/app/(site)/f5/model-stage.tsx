"use client";

/**
 * One creature on the summoning circle, for a page about it: the same scene the
 * homepage's hero uses (stage.ts), without the rail and panel. Drag to turn;
 * if it is a catalogued boss its hunted-for items orbit it and can be hovered
 * for the item card.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/home";
import { useReducedMotion } from "../(home)/live-hooks";
import type { ItemRef } from "./content";
import { ItemHud, type HudTarget } from "./item-hud";
import type { BossStage as StageHandle, StageSpec } from "./stage";

export function ModelStage({
  spec,
  formNames,
  loot,
  npc,
  label,
}: {
  spec: StageSpec;
  formNames: string[];
  /** Orbiting items, in `spec.loot` order, with where each links. */
  loot: { item: ItemRef; href: string }[];
  /** The page's NPC: item-card figures are for drops from it. */
  npc: { id: number; name: string };
  /** Accessible name of the picture. */
  label: string;
}) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<StageHandle | null>(null);
  const lootRef = useRef(loot);
  lootRef.current = loot;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState(0);
  const [hud, setHud] = useState<HudTarget | null>(null);
  const reduced = useReducedMotion();
  // The scene is built once and told when this changes (stage.setReducedMotion):
  // rebuilding it blanked the boss on phones (suggestion #270).
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const key = spec.key;

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    if (!canvas || !root) return;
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
          onForm: (i) => setForm(i),
          onHover: (hit) => {
            const entry = hit ? lootRef.current[hit.index] : null;
            setHud(hit && entry ? { item: entry.item, href: entry.href, x: hit.x, y: hit.y, pinned: true } : null);
          },
          onPick: (i) => {
            const href = lootRef.current[i]?.href;
            if (href) window.location.assign(href);
          },
        });
      } catch {
        if (!disposed) setFailed(true);
        return;
      }
      stageRef.current = stage;
      const fit = () => stage!.resize(root.clientWidth, root.clientHeight);
      fit();
      stage.setFocus(0.5);
      const ro = new ResizeObserver(fit);
      ro.observe(root);
      let onScreen = true;
      const io = new IntersectionObserver(([entry]) => {
        onScreen = entry?.isIntersecting ?? true;
        stage!.setRunning(onScreen && !document.hidden);
      });
      io.observe(root);
      const onVisibility = () => stage!.setRunning(onScreen && !document.hidden);
      document.addEventListener("visibilitychange", onVisibility);
      stage.show(spec);
      cleanup = () => {
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
      };
    })();

    return () => {
      disposed = true;
      cleanup();
      stage?.dispose();
      stageRef.current = null;
    };
    // `spec` is rebuilt by the server on every render; its key says whether it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    stageRef.current?.setReducedMotion(reduced);
  }, [reduced]);

  if (failed) return null;

  return (
    <div
      className="f5-mstage"
      ref={rootRef}
      data-ready={ready || undefined}
      role="img"
      aria-label={label}
      style={{ "--f5-accent": spec.accent } as CSSProperties}
    >
      <canvas ref={canvasRef} aria-hidden />
      {formNames.length > 1 && (
        <div className="f5-forms f5-mstage-forms" role="group" aria-label={t("Variant")}>
          {formNames.map((name, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={i === form}
              onClick={() => {
                stageRef.current?.setForm(i);
                setForm(i);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <p className="f5-mstage-hint">
        {loot.length > 0
          ? rich(t, "Drag to turn · <hover>hover</hover><tap>tap</tap> an item", {
              hover: (c) => <span className="f5-if-hover">{c}</span>,
              tap: (c) => <span className="f5-if-touch">{c}</span>,
            })
          : t("Drag to turn")}
      </p>
      {hud && <ItemHud target={hud} npc={npc} bossName={npc.name} onClose={() => setHud(null)} />}
    </div>
  );
}
