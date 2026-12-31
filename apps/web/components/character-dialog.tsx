"use client";

/**
 * The 3D pop-up on a profile: turn the character by hand, then save them from
 * that angle (suggestion #318). It opens still, so the angle is the visitor's.
 *
 * A native modal dialog: the browser keeps focus inside, closes it on Escape
 * and draws it above everything, wherever on the page it is mounted.
 */
import { useEffect, useId, useRef, useState } from "react";

import { CharacterExportButton } from "@/components/character-export-button";
import type { ProfileCharacterProps } from "@/components/profile-character";
import { ANGLED, BACK, dragged, FRONT, nudged, SIDE, type Angle } from "@/lib/character-angle";
import { loadCharacterScene, poseCharacter } from "@/lib/character-scene";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/players";

const VIEWS: { label: string; angle: Angle }[] = [
  { label: msg("Front"), angle: FRONT },
  { label: msg("Angled"), angle: ANGLED },
  { label: msg("Side"), angle: SIDE },
  { label: msg("Back"), angle: BACK },
];

export function CharacterDialog({
  onClose,
  ...character
}: ProfileCharacterProps & { onClose: () => void }) {
  const t = useT();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  // Refs, not state: a drag redraws the canvas and nothing else.
  const angleRef = useRef<Angle>(ANGLED);
  const drawRef = useRef<(() => void) | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  const { playerId, playerName, fingerprint, hasPet } = character;

  useEffect(() => {
    const root = document.documentElement;
    const { overflow, paddingRight } = root.style;
    const gutter = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (gutter > 0) root.style.paddingRight = `${gutter}px`;
    dialogRef.current?.showModal();
    // So the arrow keys turn the character straight away.
    stageRef.current?.focus({ preventScroll: true });
    return () => {
      root.style.overflow = overflow;
      root.style.paddingRight = paddingRight;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      const base = `/api/models/${playerId}/${fingerprint}`;
      const loaded = await loadCharacterScene(base, hasPet ? `${base}-pet` : null);
      const stage = stageRef.current;
      if (disposed || !stage) {
        loaded?.dispose();
        return;
      }
      if (!loaded) throw new Error("The character model could not be loaded");

      const { THREE, scene } = loaded;
      const { camera, setAspect, setAngle } = poseCharacter(loaded);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = "absolute inset-0";
      stage.appendChild(renderer.domElement);

      const draw = () => {
        setAngle(angleRef.current);
        renderer.render(scene, camera);
      };
      const fit = () => {
        const { clientWidth: w, clientHeight: h } = stage;
        if (!w || !h) return;
        renderer.setSize(w, h);
        setAspect(w / h);
        draw();
      };
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(stage);
      drawRef.current = draw;
      setStatus("ready");

      cleanup = () => {
        drawRef.current = null;
        observer.disconnect();
        renderer.domElement.remove();
        loaded.dispose();
        renderer.dispose();
        // Browsers allow only a handful of live WebGL contexts; hand this one back now.
        renderer.forceContextLoss();
      };
    })().catch(() => {
      if (!disposed) setStatus("failed");
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [playerId, fingerprint, hasPet]);

  // Through the element, which then puts focus back where it was.
  const close = () => dialogRef.current?.close();

  function look(angle: Angle) {
    angleRef.current = angle;
    drawRef.current?.();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(e) => {
        // The backdrop belongs to the dialog element; everything inside is a child.
        if (e.target === e.currentTarget) close();
      }}
      className="bg-osrs-surface-2 border-osrs-bronze/40 shadow-osrs-pop text-osrs-parchment m-auto w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-2xl border backdrop:bg-black/60"
    >
      <div className="flex max-h-[90dvh] flex-col p-4">
        <header className="flex items-center gap-3">
          <h2 id={titleId} className="text-osrs-gold min-w-0 flex-1 truncate text-lg font-bold">
            {playerName || t("Character")}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("Close")}
            className="text-osrs-parchment-dark/60 hover:text-osrs-parchment hover:bg-osrs-bronze/20 -mr-2 shrink-0 rounded-lg p-2 transition-colors"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="size-4" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {status === "failed" ? (
          <p role="alert" className="text-osrs-parchment-dark/60 py-24 text-center text-sm">
            {t("Model unavailable")}
          </p>
        ) : (
          <>
            <div
              ref={stageRef}
              role="application"
              tabIndex={0}
              aria-label={t("Character in 3D. Drag, or use the arrow keys, to turn.")}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                const from = dragRef.current;
                if (!from || !e.isPrimary) return;
                look(dragged(angleRef.current, e.clientX - from.x, e.clientY - from.y));
                dragRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={() => (dragRef.current = null)}
              onPointerCancel={() => (dragRef.current = null)}
              onKeyDown={(e) => {
                const next = nudged(angleRef.current, e.key);
                if (!next) return;
                e.preventDefault();
                look(next);
              }}
              className="relative h-[28rem] min-h-40 shrink cursor-grab touch-none rounded-lg select-none active:cursor-grabbing"
            >
              {status === "loading" && (
                <p className="text-osrs-parchment-dark/60 absolute inset-0 flex items-center justify-center text-sm">
                  {t("Loading…")}
                </p>
              )}
            </div>
            <p className="text-osrs-parchment-dark/60 mt-1 text-center text-xs">{t("Drag to turn")}</p>
            <div className="my-3 flex flex-wrap justify-center gap-1.5">
              {VIEWS.map((view) => (
                <button
                  key={view.label}
                  type="button"
                  onClick={() => look(view.angle)}
                  className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:text-osrs-gold-bright hover:border-osrs-gold/50 rounded border px-3 py-1.5 text-xs transition-colors"
                >
                  {t(view.label)}
                </button>
              ))}
            </div>
            <CharacterExportButton {...character} getAngle={() => angleRef.current} primary />
            <p className="text-osrs-parchment-dark/60 mt-2 text-center text-xs">
              {t("The whole character from this angle, as a PNG with a transparent background.")}
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
