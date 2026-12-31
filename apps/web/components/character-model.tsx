"use client";

/**
 * Renders a player's exported character model.
 *
 * This one component backs both surfaces deliberately: the interactive viewer
 * on a profile, and the still that /model-image screenshots for Discord. A
 * second renderer would be a second thing to keep in sync, and the whole point
 * of the Discord image is that it shows what the website shows.
 *
 * Three.js is imported dynamically so it never lands in the bundle of a page
 * that does not draw a model — it is a large dependency for a small feature.
 */
import { useEffect, useRef, useState } from "react";

import { ANGLED } from "@/lib/character-angle";
import { frameCharacter } from "@/lib/character-framing";
import { loadCharacterScene } from "@/lib/character-scene";
import { useT } from "@/lib/i18n/areas/players";

export type CharacterModelProps = {
  /** Public URL of the binary glTF to draw. */
  src: string;
  /** Optional pet model, drawn beside the player. */
  petSrc?: string | null;
  width?: number;
  height?: number;
  /**
   * Fill the container's width instead of drawing at a fixed size, keeping
   * `aspect`. Opt-in, because the Discord still depends on exact pixel
   * dimensions — only the on-page viewer wants this.
   */
  responsive?: boolean;
  /** width / height, used only in responsive mode. Portrait by default. */
  aspect?: number;
  /** Slowly rotate. Off for the still, so the same outfit always renders identically. */
  spin?: boolean;
  /** Hold the spin where it is, e.g. while something covers the model. */
  paused?: boolean;
  /**
   * Sets `window.__modelReady` once a frame has actually been drawn. The
   * screenshot service polls that flag; without it the capture races the
   * asynchronous model load and photographs an empty canvas. Also sets
   * `window.__modelSize` to the canvas's `[width, height]`, because the frame
   * grows for a model that needs the room and the capture has to follow it.
   */
  signalReady?: boolean;
};

/**
 * `width`, `height` and `aspect` describe the BASE frame: what a lone
 * character is drawn in. Every character is drawn at the same scale, so a
 * model that does not fit (a scythe, a banner, a pet) gets a bigger canvas
 * rather than a smaller character; see lib/character-framing.ts. At a fixed
 * size the element itself grows. In responsive mode the box keeps the
 * container's width and the canvas hangs over both sides of it, centred, so
 * the character stays where the layout put it; only extra height reflows.
 */

export function CharacterModel({
  src,
  petSrc,
  width = 400,
  height = 600,
  responsive = false,
  aspect = 260 / 390,
  spin = false,
  paused = false,
  signalReady = false,
}: CharacterModelProps) {
  const t = useT();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  // How much bigger than the base frame the canvas is. State for the box the
  // layout reserves, a ref for the sizing below.
  const [grow, setGrow] = useState({ x: 1, y: 1 });
  const growRef = useRef(grow);

  // Live sizes. Refs, not state: a resize must not tear down the scene and
  // re-download the model, which is what re-running the effect would do.
  /** The base frame, in px. */
  const baseRef = useRef({ w: width, h: height });
  /** The canvas: the base frame times `grow`. */
  const sizeRef = useRef({ w: width, h: height });
  const rendererRef = useRef<{ setSize: (w: number, h: number) => void } | null>(null);
  const cameraRef = useRef<{ aspect: number; updateProjectionMatrix: () => void } | null>(null);
  /** Draws one frame. Needed because the loop stops itself when `spin` is off. */
  const redrawRef = useRef<(() => void) | null>(null);

  // Refs for the same reason as the sizes: pausing must not reload the model.
  const pausedRef = useRef(paused);
  const resumeRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) resumeRef.current?.();
  }, [paused]);

  /** Sizes the canvas from the base frame and the growth; a no-op if unchanged. */
  const fitCanvas = useRef(() => {
    const w = Math.max(1, Math.round(baseRef.current.w * growRef.current.x));
    const h = Math.max(1, Math.round(baseRef.current.h * growRef.current.y));
    if (w === sizeRef.current.w && h === sizeRef.current.h) return;
    sizeRef.current = { w, h };
    rendererRef.current?.setSize(w, h);
    if (cameraRef.current) {
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
    }
    // The still and the idle viewer both stop rendering once framed, so a
    // resize has to ask for the one frame that shows the new size.
    redrawRef.current?.();
  }).current;

  useEffect(() => {
    if (!responsive) {
      baseRef.current = { w: width, h: height };
      fitCanvas();
      return;
    }
    const el = mountRef.current;
    if (!el) return;

    const apply = () => {
      const w = Math.round(el.clientWidth);
      if (!w) return;
      baseRef.current = { w, h: w / aspect };
      fitCanvas();
    };

    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [responsive, width, height, aspect, fitCanvas]);

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    (async () => {
      const character = await loadCharacterScene(src, petSrc);
      const mount = mountRef.current;
      if (!mount || disposed) {
        character?.dispose();
        return;
      }
      if (!character) {
        setFailed(true);
        return;
      }
      const { THREE, scene, root } = character;

      // Transparent background: the still is composited onto a Discord embed
      // and the viewer onto a card, neither of which wants a grey box.
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      // Whatever the observer last measured — in responsive mode the container
      // has usually been sized before the model finishes loading.
      const { w: w0, h: h0 } = sizeRef.current;
      renderer.setSize(w0, h0);
      renderer.setClearColor(0x000000, 0);
      rendererRef.current = renderer;
      renderer.domElement.style.flexShrink = "0";
      mount.appendChild(renderer.domElement);

      const camera = new THREE.PerspectiveCamera(35, w0 / h0, 0.1, 5000);
      cameraRef.current = camera;

      const turn = ANGLED.yaw;

      // One scale for every character, and a frame that grows for whatever
      // they hold: the camera stays where a lone player fills the base frame,
      // looking at the middle of a standing body, and the canvas gets wider or
      // taller when the model would not fit. Measured before the turn is
      // applied: the model stands on its own origin, which is the axis it
      // turns about and the ground it stands on.
      const box = new THREE.Box3().setFromObject(root);
      const framing = frameCharacter(
        box,
        baseRef.current.w / baseRef.current.h,
        turn,
        spin,
      );
      root.position.y = -framing.lookAtY;
      root.rotation.y = turn;
      camera.fov = framing.fov;
      camera.position.set(0, 0, framing.distance);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      growRef.current = { x: framing.growX, y: framing.growY };
      setGrow(growRef.current);
      fitCanvas();

      let frame = 0;
      let announced = false;
      let queued = 0;
      const render = () => {
        queued = 0;
        if (disposed) return;
        if (spin) root.rotation.y += 0.005;
        renderer.render(scene, camera);
        frame++;
        // Announce only after a frame has actually been presented; readyState
        // and even a completed load both happen before anything is on screen.
        if (signalReady && !announced && frame > 2) {
          announced = true;
          const page = window as unknown as { __modelReady?: boolean; __modelSize?: number[] };
          page.__modelSize = [sizeRef.current.w, sizeRef.current.h];
          page.__modelReady = true;
        }
        if ((spin && !pausedRef.current) || frame <= 3) queued = requestAnimationFrame(render);
      };
      resumeRef.current = () => {
        if (spin && !queued) render();
      };
      redrawRef.current = () => {
        if (!disposed) renderer.render(scene, camera);
      };
      render();

      cleanup = () => {
        redrawRef.current = null;
        resumeRef.current = null;
        rendererRef.current = null;
        cameraRef.current = null;
        renderer.dispose();
        if (renderer.domElement.parentNode === mount) {
          mount.removeChild(renderer.domElement);
        }
        character.dispose();
      };
    })().catch(() => setFailed(true));

    return () => {
      disposed = true;
      cleanup?.();
    };
    // Deliberately not keyed on width/height: in responsive mode those change
    // on every container resize, and rebuilding here would re-download the
    // model. The observer above resizes the live renderer instead.
  }, [src, petSrc, spin, signalReady, fitCanvas]);

  // In responsive mode the box is width-driven; aspect-ratio reserves the
  // height so the card does not jump when the canvas appears. A grown frame
  // adds height to the box, but its extra width hangs outside it.
  const boxStyle: React.CSSProperties = responsive
    ? { width: "100%", aspectRatio: String(aspect / grow.y) }
    : { width: Math.round(width * grow.x), height: Math.round(height * grow.y) };

  if (failed) {
    return (
      <div
        style={boxStyle}
        className="text-osrs-parchment-dark/50 flex items-center justify-center text-xs"
      >
        {t("Model unavailable")}
      </div>
    );
  }

  // Centred flex, with a canvas that may not shrink: when the canvas is wider
  // than the box (a grown frame) it hangs over both sides equally. A grid
  // would widen its track to the canvas and hang it all off the right.
  return <div ref={mountRef} style={boxStyle} className="flex items-start justify-center" />;
}
