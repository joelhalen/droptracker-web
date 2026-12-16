/**
 * The hero's 3D scene: one boss on a summoning circle, playing its real game
 * animations, with the items it is hunted for orbiting it.
 *
 * Plain three.js behind a small imperative handle, so React only decides WHICH
 * boss is on stage. Everything per-frame stays out of React.
 *
 * A boss can have several forms (The Nightmare and Phosani's Nightmare, Callisto
 * and Artio): the stage holds them all and phases between them. Orbiting items
 * can be hovered (or tapped): the ring stops, the item comes forward, and the
 * caller is told where it is so it can show a card beside it.
 */
import type * as ThreeNs from "three";
import { ASSET_BASE } from "./content";
import { buildDtmModel, inventoryPose, loadDtm, type DtmModel } from "./dtm";

type Three = typeof ThreeNs;

/** What the stage needs to know about a boss. */
export type StageSpec = {
  /** Identifies the act; showing the same key twice is a no-op. */
  key: string;
  /** Model files under the asset base, without extension (`bosses/zulrah`, `npc/2042`); the first is shown on arrival. */
  forms: string[];
  /** Item model files (`items/twisted-bow`, `item/20997`); the first MAX_ORBIT orbit the boss. */
  loot: string[];
  accent: string;
};

export type BossStage = {
  /** Bring a boss on stage (the current one leaves first). */
  show(spec: StageSpec): void;
  /** Phase to another form of the current boss, and hold it a while. */
  setForm(index: number): void;
  /** Bring an orbiting item forward (hovered from outside the canvas), or null. */
  highlight(index: number | null): void;
  /** Where an orbiting item is on the canvas, in CSS pixels. */
  lootPosition(index: number): { x: number; y: number } | null;
  /** Horizontal position of the boss in the canvas, 0..1 (0.5 = centred). */
  setFocus(x: number): void;
  resize(width: number, height: number): void;
  setRunning(running: boolean): void;
  /**
   * Turn motion off (or back on) in place. The scene is never rebuilt for it:
   * a second WebGL context on the same canvas fails on many phones, and that
   * is what blanked the homepage boss when animations were turned off
   * (suggestion #270).
   */
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
};

/** World units the boss is scaled to fill. Everything else is sized from this. */
const BOSS_SPAN = 2.2;
const SWAP_SECONDS = 0.55;
const ACT_EVERY: [number, number] = [5, 9];
/** How many items circle the boss; the rest are only in the info panel. */
export const MAX_ORBIT = 8;
/** Seconds a form holds before the boss phases to its next one. */
const FORM_SECONDS = 7;
const FORM_FADE_SECONDS = 1.1;
/** After the visitor picks a form, leave it alone for this long. */
const FORM_HOLD_AFTER_PICK = 30;

/** Pet models (follower NPCs) live under these folders; everything else is an item. */
const isCreature = (file: string) => file.startsWith("pets/") || file.startsWith("itempet/");

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function glowTexture(THREE: Three) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The summoning circle: drawn once in white, tinted per boss by the material. */
function circleTexture(THREE: Three) {
  const size = 1024;
  const c = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = "#fff";
  ctx.fillStyle = "#fff";
  ctx.lineCap = "round";

  const ring = (r: number, w: number, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(486, 5);
  ring(462, 1.5, 0.7);
  ring(372, 3, 0.9);
  ring(250, 1.5, 0.55);

  // Tick marks between the two outer rings.
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const long = i % 6 === 0;
    ctx.lineWidth = long ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (long ? 440 : 452), c + Math.sin(a) * (long ? 440 : 452));
    ctx.lineTo(c + Math.cos(a) * 462, c + Math.sin(a) * 462);
    ctx.stroke();
  }

  // Twelve angular glyphs in the band, each a few strokes off a seeded pattern.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(c + Math.cos(a) * 416, c + Math.sin(a) * 416);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    const pts = [
      [-12, -18],
      [12, -18],
      [0, 0],
      [-12, 18],
      [12, 18],
      [0, -18],
      [0, 18],
    ];
    let prev = pts[Math.floor(rand() * pts.length)]!;
    ctx.moveTo(prev[0]!, prev[1]!);
    for (let s = 0; s < 4; s++) {
      let next = pts[Math.floor(rand() * pts.length)]!;
      if (next === prev) next = pts[(pts.indexOf(prev) + 3) % pts.length]!;
      ctx.lineTo(next[0]!, next[1]!);
      prev = next;
    }
    ctx.stroke();
    ctx.restore();
  }

  // Two overlapped triangles inside the middle ring.
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2.5;
  for (const offset of [0, Math.PI]) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = offset + (i / 3) * Math.PI * 2 - Math.PI / 2;
      const x = c + Math.cos(a) * 372;
      const y = c + Math.sin(a) * 372;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function floorTexture(THREE: Three) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(0.55, "rgba(0,0,0,0.5)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

type Loot = {
  model: DtmModel;
  pivot: ThreeNs.Group;
  phase: number;
  glow: ThreeNs.Sprite;
  /** Eased 0..1: how far this item is pulled forward by a hover. */
  lift: number;
  /** Where it was last drawn, in canvas CSS pixels (for hit testing). */
  screen: { x: number; y: number; depth: number; visible: boolean };
};

type Body = { model: DtmModel; scale: number; height: number; footprint: number };

type Act = {
  spec: StageSpec;
  root: ThreeNs.Group;
  bodies: Body[];
  /** Index of the form on show, and the one being faded to (or -1). */
  form: number;
  nextForm: number;
  formFade: number;
  formHold: number;
  loot: Loot[];
  orbit: number;
  height: number;
  nextAct: number;
};

export function createBossStage(
  THREE: Three,
  canvas: HTMLCanvasElement,
  opts: {
    reducedMotion: boolean;
    onReady?: (spec: StageSpec) => void;
    onError?: () => void;
    /** A different form of the boss has taken the stage. */
    onForm?: (index: number) => void;
    /** The pointer is over an orbiting item (or has left it). Position in canvas CSS pixels. */
    onHover?: (hit: { index: number; x: number; y: number } | null) => void;
    /** An orbiting item was clicked. */
    onPick?: (index: number) => void;
  },
): BossStage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  // A model's origin is the game's ground level, and some bosses extend below
  // it (Zulrah's coils run down into the water). Standing a model on its lowest
  // vertex would float those, so bosses stand on their origin and anything
  // under the floor is cut away, as the water or the ground does in game.
  const groundClip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  // Lighting: a dim warm fill so the baked vertex colours stay true, a strong
  // key from the upper left, and a coloured rim from behind in the boss's
  // accent so the silhouette separates from the dark.
  const hemi = new THREE.HemisphereLight(0xfff1dc, 0x1a120c, 0.95);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffe9c8, 1.9);
  key.position.set(-3.2, 5.5, 4.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -3;
  key.shadow.camera.right = 3;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -2;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 16;
  key.shadow.bias = -0.0015;
  key.shadow.radius = 5;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 3.2);
  rim.position.set(3.4, 2.6, -4.5);
  scene.add(rim);
  const under = new THREE.PointLight(0xffffff, 2, 6, 1.6);
  under.position.set(0, 0.35, 0.6);
  scene.add(under);

  // Ground: a soft dark pool, a shadow catcher, and the circle.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshBasicMaterial({ map: floorTexture(THREE), transparent: true, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  scene.add(floor);

  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ opacity: 0.55 }));
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  const circleMat = new THREE.MeshBasicMaterial({
    map: circleTexture(THREE),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.75,
  });
  const circle = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), circleMat);
  circle.rotation.x = -Math.PI / 2;
  circle.position.y = 0.004;
  scene.add(circle);

  const glowTex = glowTexture(THREE);
  const pool = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.32 }),
  );
  pool.scale.set(5.2, 2.2, 1);
  pool.position.set(0, 0.25, -0.4);
  scene.add(pool);

  // Embers.
  // Read live, not from opts: setReducedMotion() flips it in place.
  let reduced = opts.reducedMotion;
  // Always allocated; hidden (and left still) while motion is off.
  const EMBERS = 90;
  const emberPos = new Float32Array(EMBERS * 3);
  const emberSeed = new Float32Array(EMBERS * 4);
  for (let i = 0; i < EMBERS; i++) {
    emberSeed[i * 4] = Math.random() * Math.PI * 2;
    emberSeed[i * 4 + 1] = 0.3 + Math.sqrt(Math.random()) * 2.1;
    emberSeed[i * 4 + 2] = Math.random();
    emberSeed[i * 4 + 3] = 0.12 + Math.random() * 0.2;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    map: glowTex,
    size: 0.05,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.8,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  embers.visible = !reduced;
  scene.add(embers);

  const turntable = new THREE.Group();
  scene.add(turntable);

  let current: Act | null = null;
  let leaving: Act | null = null;
  let swap = 1; // 0..1 progress of the entrance
  let wanted: string | null = null;
  let token = 0;
  let disposed = false;
  let running = true;
  let raf = 0;
  let last = performance.now();
  let clock = 0;
  /** The loot ring's own clock: it stops while an item is hovered. */
  let orbitClock = 0;
  let focus = 0.5;
  let width = 1;
  let height = 1;

  // Pointer: drag to turn, otherwise a slow sway plus a little parallax.
  let dragging = false;
  let dragMoved = 0;
  let dragX = 0;
  let userYaw = 0;
  let yawVelocity = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let targetPX = 0;
  let targetPY = 0;
  /** Pointer position in canvas CSS pixels, or null when it is elsewhere. */
  let pointer: { x: number; y: number } | null = null;
  let hovered = -1;
  /** An item asked for from outside (the info panel's icon grid). */
  let highlighted = -1;

  const HIT_RADIUS = 40;

  /**
   * Which orbiting item is under the pointer. Items on the far side of the ring
   * pass behind the ones in front, so distance on screen alone picks the wrong
   * one whenever two overlap: among everything within reach of the pointer, the
   * one NEAREST THE CAMERA wins, as it is the one actually drawn on top. An item
   * already hovered keeps the hover while the pointer stays on it, so it cannot
   * flicker to a neighbour.
   */
  function hitTest(): number {
    if (!current || !pointer || dragging) return -1;
    const loot = current.loot;
    const reach = (i: number) => Math.hypot(loot[i]!.screen.x - pointer!.x, loot[i]!.screen.y - pointer!.y);
    if (hovered >= 0 && loot[hovered]?.screen.visible && reach(hovered) < HIT_RADIUS * 1.25) return hovered;
    let best = -1;
    let bestDepth = Infinity;
    loot.forEach((l, i) => {
      if (!l.screen.visible || reach(i) >= HIT_RADIUS) return;
      if (l.screen.depth < bestDepth) {
        bestDepth = l.screen.depth;
        best = i;
      }
    });
    return best;
  }

  function setHovered(next: number) {
    if (next === hovered) return;
    hovered = next;
    canvas.style.cursor = next >= 0 ? "pointer" : dragging ? "grabbing" : "grab";
    if (next >= 0 && current) {
      const s = current.loot[next]!.screen;
      opts.onHover?.({ index: next, x: s.x, y: s.y });
    } else {
      opts.onHover?.(null);
    }
  }

  const onDown = (e: PointerEvent) => {
    dragging = true;
    dragMoved = 0;
    dragX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
    if (hovered < 0) canvas.style.cursor = "grabbing";
  };
  const onMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    pointer = inside ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : null;
    targetPX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    targetPY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    if (!dragging) return;
    const dx = e.clientX - dragX;
    dragX = e.clientX;
    dragMoved += Math.abs(dx);
    // A press that has not really moved is a click on the item, not a turn.
    if (dragMoved < 4) return;
    setHovered(-1);
    yawVelocity = dx * 0.008;
    userYaw += yawVelocity;
  };
  const onUp = (e: PointerEvent) => {
    const wasClick = dragging && dragMoved < 4;
    dragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    canvas.style.cursor = hovered >= 0 ? "pointer" : "grab";
    if (wasClick) {
      // Touch has no hover: a tap tests the spot it landed on.
      const rect = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const hit = hitTest();
      if (hit >= 0) {
        if (e.pointerType === "mouse") opts.onPick?.(hit);
        else setHovered(hit === hovered ? -1 : hit);
      } else if (e.pointerType !== "mouse") {
        setHovered(-1);
      }
    }
  };
  const onLeave = () => {
    pointer = null;
  };
  canvas.style.cursor = "grab";
  canvas.style.touchAction = "pan-y";
  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);

  function applyCamera() {
    camera.aspect = width / height;
    // Shift the picture so the boss stands at `focus` across the canvas while
    // the perspective stays centred on it (no keystone from an off-axis target).
    const shift = (0.5 - focus) * width;
    camera.setViewOffset(width, height, shift, 0, width, height);
    // Keep the whole act in frame: fit the height, and on narrow canvases the width.
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const fitH = 3.5 / 2 / tan;
    const usable = Math.min(focus, 1 - focus) * 2 * (width / height);
    const fitW = 3.5 / 2 / (tan * Math.max(usable, 0.2));
    const dist = Math.max(fitH, Math.min(fitW, fitH * 1.6));
    camera.userData.dist = dist;
    camera.updateProjectionMatrix();
  }

  function disposeAct(act: Act) {
    turntable.remove(act.root);
    act.bodies.forEach((b) => b.model.dispose());
    for (const l of act.loot) {
      l.model.dispose();
      l.glow.material.dispose();
    }
  }

  async function buildAct(spec: StageSpec): Promise<Act> {
    const shown = spec.loot.slice(0, MAX_ORBIT);
    const [bodyData, lootData] = await Promise.all([
      Promise.all(spec.forms.map((file) => loadDtm(`${ASSET_BASE}/${file}.dtm`))),
      Promise.all(shown.map((file) => loadDtm(`${ASSET_BASE}/${file}.dtm`).catch(() => null))),
    ]);
    const root = new THREE.Group();

    const bodies: Body[] = bodyData.map((data, i) => {
      const model = buildDtmModel(THREE, data, { shadows: true, clippingPlanes: groundClip, assetBase: ASSET_BASE });
      // Fit inside a box BOSS_SPAN tall (measured from the ground) and a little wider.
      const tall = Math.max(model.top, 1);
      const scale = Math.min(BOSS_SPAN / tall, (BOSS_SPAN * 1.08) / (Math.max(model.size.x, model.size.z) || 1));
      model.object.scale.setScalar(scale);
      model.object.position.set(-model.center.x * scale, 0, -model.center.z * scale);
      model.object.visible = i === 0;
      root.add(model.object);
      return { model, scale, height: model.top * scale, footprint: (Math.max(model.size.x, model.size.z) * scale) / 2 };
    });

    const first = bodies[0]!;
    const orbit = Math.min(Math.max(first.footprint + 0.3, 1.2), 1.55);

    const loot: Loot[] = [];
    const accent = new THREE.Color(spec.accent);
    lootData.forEach((data, i) => {
      // Keep the index aligned with `spec.loot` even when a model is missing.
      const pivot = new THREE.Group();
      let m: DtmModel;
      if (data) {
        m = buildDtmModel(THREE, data, { assetBase: ASSET_BASE });
        // A pet is a creature: it stands as it does in game and plays its idle,
        // a little larger than an item so it reads as a character.
        const creature = isCreature(shown[i]!);
        // Small and far from the camera here: a gentler priority separation.
        m.setLayerStep(0.004);
        const s = (creature ? 0.56 : 0.42) / (Math.max(m.size.x, m.size.y, m.size.z) || 1);
        m.object.scale.setScalar(s);
        m.object.position.set(-m.center.x * s, -m.center.y * s, -m.center.z * s);
        pivot.add(creature ? m.object : inventoryPose(THREE, m.object, data.header));
      } else {
        m = { object: new THREE.Group(), update() {}, dispose() {}, setLayerStep() {} } as unknown as DtmModel;
        pivot.visible = false;
      }
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: accent,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.5,
        }),
      );
      glow.scale.setScalar(0.85);
      pivot.add(glow);
      root.add(pivot);
      loot.push({
        model: m,
        pivot,
        phase: (i / Math.max(1, lootData.length)) * Math.PI * 2,
        glow,
        lift: 0,
        screen: { x: 0, y: 0, depth: 1, visible: false },
      });
    });

    return {
      spec,
      root,
      bodies,
      form: 0,
      nextForm: -1,
      formFade: 0,
      formHold: clock + FORM_SECONDS,
      loot,
      orbit,
      height: Math.min(Math.max(first.height * 0.55, 0.75), 1.45),
      nextAct: clock + 2.5 + Math.random() * 2,
    };
  }

  function tint(spec: StageSpec) {
    const accent = new THREE.Color(spec.accent);
    rim.color.copy(accent);
    under.color.copy(accent);
    circleMat.color.copy(accent);
    emberMat.color.copy(accent).lerp(new THREE.Color(0xffffff), 0.25);
    (pool.material as ThreeNs.SpriteMaterial).color.copy(accent);
  }

  async function show(spec: StageSpec) {
    if (wanted === spec.key) return;
    wanted = spec.key;
    const mine = ++token;
    let act: Act;
    try {
      act = await buildAct(spec);
    } catch {
      if (mine === token) opts.onError?.();
      return;
    }
    if (disposed || mine !== token) {
      act.bodies.forEach((b) => b.model.dispose());
      act.loot.forEach((l) => l.model.dispose());
      return;
    }
    if (leaving) disposeAct(leaving);
    leaving = current;
    current = act;
    hovered = -1;
    highlighted = -1;
    opts.onHover?.(null);
    act.root.scale.setScalar(0.0001);
    turntable.add(act.root);
    swap = leaving ? 0 : 0.5;
    if (reduced) {
      // No entrance: swap the acts outright.
      if (leaving) disposeAct(leaving);
      leaving = null;
      act.root.scale.setScalar(1);
      swap = 1;
    }
    userYaw = 0;
    tint(spec);
    opts.onReady?.(spec);
    opts.onForm?.(0);
    if (!running) renderOnce();
  }

  function startForm(act: Act, index: number) {
    if (index === act.form || index < 0 || index >= act.bodies.length || act.nextForm !== -1) return;
    if (reduced) {
      act.bodies[act.form]!.model.object.visible = false;
      act.bodies[index]!.model.object.visible = true;
      act.form = index;
      opts.onForm?.(index);
      return;
    }
    act.nextForm = index;
    act.formFade = 0;
    act.bodies[index]!.model.object.visible = true;
    act.bodies[index]!.model.setOpacity(0);
    opts.onForm?.(index);
  }

  const projected = new THREE.Vector3();

  function frame(dt: number) {
    if (!reduced) {
      clock += dt;
      // The ring slows to a stop under the pointer so the item can be read.
      if (hovered < 0) orbitClock += dt;
    }

    // Entrance / exit: the old act sinks into the circle, the new one rises.
    if (swap < 1) {
      swap = Math.min(1, swap + dt / (SWAP_SECONDS * 2));
      if (leaving) {
        const out = 1 - ease(Math.min(1, swap * 2));
        leaving.root.scale.setScalar(Math.max(out, 0.0001));
        leaving.root.position.y = -(1 - out) * 0.4;
        if (swap >= 0.5) {
          disposeAct(leaving);
          leaving = null;
        }
      }
      if (current) {
        const into = ease(Math.max(0, swap * 2 - 1));
        current.root.scale.setScalar(Math.max(into, 0.0001));
        current.root.position.y = -(1 - into) * 0.4;
      }
    }
    let flash = swap < 1 ? Math.sin(swap * Math.PI) : 0;

    if (current) {
      const act = current;

      // Forms: the boss phases between the variants it is fought as.
      if (act.bodies.length > 1 && !reduced) {
        if (act.nextForm === -1 && clock >= act.formHold && swap >= 1) {
          startForm(act, (act.form + 1) % act.bodies.length);
        }
        if (act.nextForm !== -1) {
          act.formFade = Math.min(1, act.formFade + dt / FORM_FADE_SECONDS);
          const t = ease(act.formFade);
          act.bodies[act.form]!.model.setOpacity(1 - t);
          act.bodies[act.nextForm]!.model.setOpacity(t);
          flash = Math.max(flash, Math.sin(act.formFade * Math.PI) * 0.7);
          if (act.formFade >= 1) {
            act.bodies[act.form]!.model.object.visible = false;
            act.bodies[act.nextForm]!.model.setOpacity(1);
            act.form = act.nextForm;
            act.nextForm = -1;
            act.formHold = clock + FORM_SECONDS;
          }
        }
      }

      act.bodies.forEach((b, i) => {
        if (!b.model.object.visible) return;
        if (!reduced) b.model.update(dt);
        if (i === act.form && !reduced && b.model.hasClip("act") && clock >= act.nextAct) {
          b.model.playOnce("act");
          act.nextAct = clock + ACT_EVERY[0] + Math.random() * (ACT_EVERY[1] - ACT_EVERY[0]);
        }
      });

      const active = hovered >= 0 ? hovered : highlighted;
      act.loot.forEach((l, i) => {
        if (!reduced) l.model.update(dt);
        l.lift += ((i === active ? 1 : 0) - l.lift) * Math.min(1, dt * 9);
        const a = l.phase + orbitClock * 0.42;
        const r = act.orbit + l.lift * 0.12;
        l.pivot.position.set(
          Math.cos(a) * r,
          act.height + Math.sin(orbitClock * 1.2 + l.phase) * 0.09,
          Math.sin(a) * r,
        );
        // Hold the inventory-icon pose towards the camera, with a slight sway,
        // whatever the turntable is doing.
        l.pivot.rotation.y = -turntable.rotation.y + Math.sin(clock * 0.9 + l.phase) * 0.4 * (1 - l.lift);
        l.pivot.scale.setScalar(1 + l.lift * 0.45);
        const dim = active >= 0 && i !== active ? 0.45 : 1;
        (l.glow.material as ThreeNs.SpriteMaterial).opacity = (0.34 + 0.12 * Math.sin(clock * 2 + l.phase) + l.lift * 0.4) * dim;
      });
    }

    circleMat.opacity = 0.6 + 0.15 * Math.sin(clock * 1.3) + flash * 0.9;
    circle.rotation.z = clock * 0.08;
    circle.scale.setScalar(1 + flash * 0.08);
    under.intensity = 2 + flash * 10 + Math.sin(clock * 2.1) * 0.4;

    // Turn: inertia after a drag, then ease back to a slow sway.
    if (!dragging) {
      userYaw += yawVelocity;
      yawVelocity *= 0.92;
      userYaw *= 0.992;
    }
    const sway = reduced ? 0 : Math.sin(clock * 0.22) * 0.38;
    turntable.rotation.y = sway + userYaw;

    parallaxX += (targetPX - parallaxX) * 0.04;
    parallaxY += (targetPY - parallaxY) * 0.04;
    const dist = (camera.userData.dist as number) ?? 8;
    const yaw = parallaxX * -0.07;
    camera.position.set(Math.sin(yaw) * dist, 1.0 + parallaxY * -0.12, Math.cos(yaw) * dist);
    camera.lookAt(0, 0.86, 0);

    for (let i = 0; i < (reduced ? 0 : EMBERS); i++) {
      const a = emberSeed[i * 4]! + clock * 0.05;
      const r = emberSeed[i * 4 + 1]!;
      const t = (emberSeed[i * 4 + 2]! + clock * emberSeed[i * 4 + 3]! * 0.35) % 1;
      emberPos[i * 3] = Math.cos(a) * r + Math.sin(clock * 0.9 + i) * 0.05;
      emberPos[i * 3 + 1] = t * 3.4;
      emberPos[i * 3 + 2] = Math.sin(a) * r;
    }
    if (!reduced) emberGeo.attributes.position!.needsUpdate = true;

    renderer.render(scene, camera);

    // Where each item landed on screen, for the next pointer test.
    if (current && swap >= 1) {
      camera.updateMatrixWorld();
      for (const l of current.loot) {
        l.pivot.getWorldPosition(projected).project(camera);
        l.screen.x = (projected.x * 0.5 + 0.5) * width;
        l.screen.y = (-projected.y * 0.5 + 0.5) * height;
        // NDC depth: smaller is nearer the camera.
        l.screen.depth = projected.z;
        l.screen.visible = l.pivot.visible && projected.z < 1;
      }
      // Mouse hover follows the pointer; a touch selection stays until tapped away.
      if (pointer && !dragging) setHovered(hitTest());
    }
  }

  function renderOnce() {
    frame(0);
  }

  function loop(now: number) {
    if (disposed || !running) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frame(dt);
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    show: (spec) => void show(spec),
    setForm(index) {
      if (!current) return;
      current.formHold = clock + FORM_HOLD_AFTER_PICK;
      startForm(current, index);
    },
    highlight(index) {
      highlighted = index === null ? -1 : index;
    },
    lootPosition(index) {
      const l = current?.loot[index];
      return l && l.screen.visible ? { x: l.screen.x, y: l.screen.y } : null;
    },
    setFocus(x) {
      focus = x;
      applyCamera();
      if (!running) renderOnce();
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setSize(width, height, false);
      applyCamera();
      if (!running) renderOnce();
    },
    setReducedMotion(next) {
      if (next === reduced) return;
      reduced = next;
      embers.visible = !reduced;
      if (reduced) {
        // Settle anything mid-way, as show() and startForm() do when motion is off.
        if (leaving) disposeAct(leaving);
        leaving = null;
        if (current) {
          current.root.scale.setScalar(1);
          current.root.position.y = 0;
          if (current.nextForm !== -1) {
            current.bodies[current.form]!.model.object.visible = false;
            current.bodies[current.nextForm]!.model.setOpacity(1);
            current.form = current.nextForm;
            current.nextForm = -1;
          }
        }
        swap = 1;
      }
      if (!running) renderOnce();
    },
    setRunning(next) {
      if (next === running) return;
      running = next;
      if (running) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      } else {
        cancelAnimationFrame(raf);
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      if (current) disposeAct(current);
      if (leaving) disposeAct(leaving);
      renderer.dispose();
    },
  };
}
