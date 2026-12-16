"use client";

/**
 * Draws real 3D models into placeholders anywhere inside it.
 *
 * Any descendant marked `data-item="<slug>"` becomes a viewport: the model at
 * `items/<slug>.dtm` (or `data-file`) is drawn into that element's rectangle,
 * in its inventory-icon pose, swaying; hovering the nearest `[data-hover]`,
 * `li` or `a` ancestor takes it for a full turn. `data-kind="model"` shows an
 * animated creature as it stands instead.
 *
 * One WebGL canvas covers the whole wrapper and every model is drawn into its
 * own placeholder's rectangle (scissored viewports). A canvas per model would
 * mean a WebGL context per model, and browsers cap those at around sixteen.
 *
 * The markup inside is ordinary server-rendered HTML and is complete without
 * this: put the item's icon inside the placeholder and it is hidden once the
 * model has been drawn (`[data-drawn]`).
 */
import { useEffect, useRef, type ReactNode } from "react";
import type * as ThreeNs from "three";
import { useReducedMotion } from "../(home)/live-hooks";
import { ASSET_BASE } from "./content";
import type * as DtmNs from "./dtm";

export function ModelViews({
  children,
  className,
  watch,
}: {
  children: ReactNode;
  className?: string;
  /** Changes when the set of models inside changes; the scene is rebuilt then. */
  watch: string;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  // Read each frame through a ref: rebuilding the renderer when this flips
  // blanked the models on phones (suggestion #270).
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  useEffect(() => {
    const grid = gridRef.current;
    const canvas = canvasRef.current;
    if (!grid || !canvas) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      let THREE: typeof ThreeNs;
      let dtm: typeof DtmNs;
      let renderer: ThreeNs.WebGLRenderer;
      try {
        [THREE, dtm] = await Promise.all([import("three"), import("./dtm")]);
        if (disposed) return;
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      } catch {
        return; // the icons stay
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.setScissorTest(true);

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff4e0, 0x2a2018, 1.5));
      const keyLight = new THREE.DirectionalLight(0xfff0d8, 2.6);
      keyLight.position.set(-2, 3, 4);
      scene.add(keyLight);
      const rim = new THREE.DirectionalLight(0xffb83f, 2.2);
      rim.position.set(3, 1.5, -3);
      scene.add(rim);

      const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
      // `#still` freezes every item in its icon pose (for checking against the sprites).
      const still = window.location.hash.includes("still");

      type Slot = {
        slug: string;
        view: HTMLElement;
        card: HTMLElement;
        spin: ThreeNs.Group;
        model: DtmNs.DtmModel;
        angle: number;
        turn: number;
        phase: number;
        speed: number;
        hover: boolean;
        zoom: number;
      };
      const slots: Slot[] = [];

      const views = Array.from(grid.querySelectorAll<HTMLElement>("[data-item]"));
      await Promise.all(
        views.map(async (view, i) => {
          const slug = view.dataset.item!;
          const creature = view.dataset.kind === "model";
          try {
            const data = await dtm.loadDtm(`${ASSET_BASE}/${view.dataset.file ?? `items/${slug}`}.dtm`);
            if (disposed) return;
            const model = dtm.buildDtmModel(THREE, data, { assetBase: ASSET_BASE });
            const s = 1.15 / (Math.max(model.size.x, model.size.y, model.size.z) || 1);
            model.object.scale.setScalar(s);
            model.object.position.set(-model.center.x * s, -model.center.y * s, -model.center.z * s);
            let tilt: ThreeNs.Object3D;
            if (creature) {
              tilt = new THREE.Group();
              tilt.add(model.object);
            } else {
              tilt = dtm.inventoryPose(THREE, model.object, data.header);
            }
            const spin = new THREE.Group();
            spin.add(tilt);
            spin.visible = false;
            scene.add(spin);
            const card = view.closest<HTMLElement>("[data-hover], li, a") ?? view;
            const slot: Slot = { slug, view, card, spin, model, angle: 0, turn: 0, phase: i * 1.3, speed: 0, hover: false, zoom: 1 };
            card.addEventListener("pointerenter", () => (slot.hover = true));
            card.addEventListener("pointerleave", () => (slot.hover = false));
            slots.push(slot);
          } catch {
            /* this card keeps its icon */
          }
        }),
      );
      if (disposed) return;
      for (const slot of slots) slot.view.dataset.drawn = "1";

      let width = 0;
      let height = 0;
      const fit = () => {
        width = grid.clientWidth;
        height = grid.clientHeight;
        renderer.setSize(width, height, false);
      };
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(grid);

      let running = true;
      let onScreen = true;
      let raf = 0;
      let last = performance.now();

      const draw = (dt: number) => {
        const gridRect = grid.getBoundingClientRect();
        renderer.setScissor(0, 0, width, height);
        renderer.setViewport(0, 0, width, height);
        renderer.clear();
        for (const slot of slots) {
          const r = slot.view.getBoundingClientRect();
          const x = r.left - gridRect.left;
          const y = r.top - gridRect.top;
          if (r.width < 2 || r.height < 2) continue;
          // At rest the item holds its inventory-icon pose and sways a little
          // either side of it; hovering takes it for a full turn.
          if (!reducedRef.current && !still) {
            slot.phase += dt;
            slot.speed += ((slot.hover ? 2.8 : 0) - slot.speed) * Math.min(1, dt * 5);
            slot.turn += slot.speed * dt;
            if (!slot.hover && slot.speed < 0.05) {
              // Ease back to the nearest front-facing angle.
              const rest = Math.round(slot.turn / (Math.PI * 2)) * Math.PI * 2;
              slot.turn += (rest - slot.turn) * Math.min(1, dt * 3);
            }
            slot.angle = slot.turn + Math.sin(slot.phase * 0.8) * 0.38;
          }
          if (!reducedRef.current) slot.model.update(dt);
          slot.zoom += ((slot.hover ? 1.16 : 1) - slot.zoom) * Math.min(1, dt * 8);
          slot.spin.rotation.y = slot.angle;
          slot.spin.scale.setScalar(slot.zoom);
          slot.spin.visible = true;
          camera.aspect = r.width / r.height;
          camera.position.set(0, 0, 3.6);
          camera.lookAt(0, 0, 0);
          camera.updateProjectionMatrix();
          renderer.setViewport(x, height - y - r.height, r.width, r.height);
          renderer.setScissor(x, height - y - r.height, r.width, r.height);
          renderer.render(scene, camera);
          slot.spin.visible = false;
        }
      };

      const loop = (now: number) => {
        if (disposed || !running) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        draw(dt);
        raf = requestAnimationFrame(loop);
      };
      const setRunning = (next: boolean) => {
        if (next === running) return;
        running = next;
        if (running) {
          last = performance.now();
          raf = requestAnimationFrame(loop);
        } else cancelAnimationFrame(raf);
      };
      raf = requestAnimationFrame(loop);

      const io = new IntersectionObserver(
        ([entry]) => {
          onScreen = entry?.isIntersecting ?? true;
          setRunning(onScreen && !document.hidden);
        },
        { rootMargin: "120px" },
      );
      io.observe(grid);
      const onVisibility = () => setRunning(onScreen && !document.hidden);
      document.addEventListener("visibilitychange", onVisibility);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        slots.forEach((s) => s.model.dispose());
        renderer.dispose();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
    // Rebuilt only when the SET of models changes, not on every resync render.
  }, [watch]);

  return (
    <div className={className ? `f5-views ${className}` : "f5-views"} ref={gridRef}>
      {children}
      <canvas ref={canvasRef} className="f5-views-canvas" aria-hidden />
    </div>
  );
}
