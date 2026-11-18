/**
 * Loader and animation player for `.dtm` files: Old School RuneScape models
 * exported from the game cache (bosses with their animations, items as a single
 * pose). The exporter lives in the backend repo's tooling notes; the format is
 *
 *   "DTM1" | u32 jsonLen | json | u16 positions[frames * verts * 3] |
 *   u8 colors[verts * 4] | u16/u32 indices[tris * 3] | i16 uvs[verts * 2]
 *
 * Positions are quantised to the header's min/max box. Faces are ordered plain
 * opaque first, then one run per game texture (the fire cape's lava, say), then
 * translucent, so each run is one material group. The uv block is only present
 * when the model uses textures; the images are in `textures/<id>.png`.
 *
 * Animation is plain keyframes of whole-mesh vertex positions (what the game
 * itself plays). This player interpolates between them, so a 50ms-per-frame
 * idle runs at the display's refresh rate rather than the game's.
 *
 * three.js is passed in rather than imported: every caller loads it lazily, and
 * importing it here would pull it into the page's first bundle.
 */
import type * as ThreeNs from "three";

type Three = typeof ThreeNs;

export type DtmClip = { name: string; start: number; count: number; durations: number[] };

export type DtmHeader = {
  name: string;
  slug: string;
  verts: number;
  tris: number;
  opaqueTris: number;
  translucentTris?: number;
  /**
   * Items: the plain opaque faces as runs in the game's draw-priority order,
   * lowest first. The game has no depth buffer and paints later runs over
   * earlier ones, which is how a cape's emblem shows on top of the cloth it
   * lies against.
   */
  layers?: { prio: number; start: number; count: number }[];
  /** Runs of textured faces. `dir`/`speed` scroll the texture, as in game. */
  textures?: { id: number; start: number; count: number; dir: number; speed: number; cutout: boolean }[];
  frames: number;
  clips: DtmClip[];
  min: [number, number, number];
  max: [number, number, number];
  idx32: boolean;
  /** Items only: the inventory icon's pose, in the game's 2048-step angles. */
  xan?: number;
  yan?: number;
  zan?: number;
};

export type DtmData = {
  header: DtmHeader;
  /** One Float32Array of xyz per frame, in game units (128 = one tile), y up. */
  frames: Float32Array[];
  colors: Uint8Array;
  indices: Uint16Array | Uint32Array;
  /** Texture coordinates, when the model has textured faces. */
  uvs: Float32Array | null;
};

const cache = new Map<string, Promise<DtmData>>();

export function parseDtm(buffer: ArrayBuffer): DtmData {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== "DTM1") throw new Error("not a DTM file");
  const jsonLen = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, jsonLen))) as DtmHeader;

  let offset = 8 + jsonLen;
  const perFrame = header.verts * 3;
  const quantised = new Uint16Array(buffer, offset, header.frames * perFrame);
  offset += header.frames * perFrame * 2;
  if (offset % 4) offset += 4 - (offset % 4);

  const colors = new Uint8Array(buffer, offset, header.verts * 4);
  offset += header.verts * 4;

  const indexBytes = header.tris * (header.idx32 ? 12 : 6);
  const indices = header.idx32
    ? new Uint32Array(buffer.slice(offset, offset + indexBytes))
    : new Uint16Array(buffer.slice(offset, offset + indexBytes));
  offset += indexBytes;
  if (offset % 4) offset += 4 - (offset % 4);

  let uvs: Float32Array | null = null;
  if (header.textures?.length) {
    const packed = new Int16Array(buffer.slice(offset, offset + header.verts * 4));
    uvs = new Float32Array(packed.length);
    for (let i = 0; i < packed.length; i++) uvs[i] = packed[i]! / 2048;
  }

  const scale = [0, 1, 2].map((k) => (header.max[k]! - header.min[k]!) / 65535);
  const frames: Float32Array[] = [];
  for (let f = 0; f < header.frames; f++) {
    const out = new Float32Array(perFrame);
    const base = f * perFrame;
    for (let i = 0; i < perFrame; i++) {
      const k = i % 3;
      out[i] = header.min[k]! + quantised[base + i]! * scale[k]!;
    }
    frames.push(out);
  }
  return { header, frames, colors, indices, uvs };
}

/** Fetch and parse once per URL; concurrent callers share the request. */
export function loadDtm(url: string): Promise<DtmData> {
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.arrayBuffer();
      })
      .then(parseDtm);
    hit.catch(() => cache.delete(url));
    cache.set(url, hit);
  }
  return hit;
}

/**
 * Game models are single-sided: the client only draws a face from its front.
 * Drawing both sides is wrong, not just wasteful: many items are an outer skin
 * and an inner lining back to back, and with both sides drawn whichever is
 * nearer hides the other.
 */
const MODEL_SIDE = (THREE: Three) => THREE.FrontSide;

/**
 * How far one priority step pulls a face toward the camera, as a fraction of
 * its distance from the camera (see the layer materials). Right for a model
 * that fills a close-up viewport; a small model far away wants less.
 */
const LAYER_STEP = 0.012;

const srgbToLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

/**
 * Item models are authored lying flat, and the game tilts them up to draw the
 * inventory icon. Wrap `object` in the same pose so the item faces the viewer
 * the way its icon does. Angles are the game's 2048-step units.
 */
export function inventoryPose(THREE: Three, object: ThreeNs.Object3D, header: DtmHeader): ThreeNs.Group {
  const turn = (v: number | undefined) => ((v ?? 0) / 2048) * Math.PI * 2;
  const yaw = new THREE.Group();
  yaw.add(object);
  yaw.rotation.y = POSE_SIGN.yan * turn(header.yan);
  const pitch = new THREE.Group();
  pitch.add(yaw);
  pitch.rotation.x = POSE_SIGN.xan * turn(header.xan);
  pitch.rotation.z = POSE_SIGN.zan * turn(header.zan);
  return pitch;
}

const POSE_SIGN = { xan: 1, yan: -1, zan: 1 };

export type DtmModel = {
  /** Add this to the scene. Its origin is the model's own origin (feet). */
  object: ThreeNs.Group;
  header: DtmHeader;
  /** Size of the first frame's bounding box, in game units. */
  size: ThreeNs.Vector3;
  /** Centre of the first frame's bounding box. */
  center: ThreeNs.Vector3;
  /** Highest point of the first frame above the model's origin (its ground level). */
  top: number;
  hasClip(name: string): boolean;
  /** Play `name` once, then fall back to the looping idle. */
  playOnce(name: string): void;
  /** Advance the animation by `dt` seconds. */
  update(dt: number): void;
  setOpacity(alpha: number): void;
  /** Priority-layer separation, as a fraction of camera distance per step. */
  setLayerStep(step: number): void;
  dispose(): void;
};

/**
 * Build a renderable, animatable model. Flat shaded on purpose: the game's
 * models are low-poly with per-face colour, and faceting is their look; it also
 * means no normals to recompute while the vertices move.
 */
export function buildDtmModel(
  THREE: Three,
  data: DtmData,
  opts: {
    shadows?: boolean;
    clippingPlanes?: ThreeNs.Plane[];
    /** Where `textures/<id>.png` lives. Without it textured faces draw white. */
    assetBase?: string;
  } = {},
): DtmModel {
  const { header, frames, colors, indices, uvs } = data;

  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(frames[0]!);
  const positionAttr = new THREE.BufferAttribute(positions, 3);
  positionAttr.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", positionAttr);

  const rgba = new Float32Array(header.verts * 4);
  for (let i = 0; i < header.verts; i++) {
    rgba[i * 4] = srgbToLinear(colors[i * 4]!);
    rgba[i * 4 + 1] = srgbToLinear(colors[i * 4 + 1]!);
    rgba[i * 4 + 2] = srgbToLinear(colors[i * 4 + 2]!);
    rgba[i * 4 + 3] = colors[i * 4 + 3]! / 255;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  if (uvs) geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));

  // Material groups: 0 plain, 1 translucent, 2.. one per texture run.
  const runs = header.textures ?? [];
  const texturedTris = runs.reduce((n, r) => n + r.count, 0);
  const layers = Array.isArray(header.layers) ? header.layers : [];
  if (layers.length > 1) {
    // Material slots after the texture runs: one per priority layer.
    layers.forEach((layer, i) => geometry.addGroup(layer.start * 3, layer.count * 3, 2 + runs.length + i));
  } else {
    geometry.addGroup(0, header.opaqueTris * 3, 0);
  }
  runs.forEach((run, i) => geometry.addGroup(run.start * 3, run.count * 3, 2 + i));
  const glassStart = header.opaqueTris + texturedTris;
  if (header.tris > glassStart) geometry.addGroup(glassStart * 3, (header.tris - glassStart) * 3, 1);

  // The union of every frame, so culling and shadows never clip a wide pose.
  const min = new THREE.Vector3(...header.min);
  const max = new THREE.Vector3(...header.max);
  geometry.boundingBox = new THREE.Box3(min, max);
  geometry.boundingSphere = new THREE.Sphere(
    min.clone().add(max).multiplyScalar(0.5),
    min.distanceTo(max) / 2,
  );

  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.82,
    metalness: 0.04,
    side: MODEL_SIDE(THREE),
    ...(opts.clippingPlanes ? { clippingPlanes: opts.clippingPlanes } : {}),
  });
  const glass = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.6,
    metalness: 0,
    side: MODEL_SIDE(THREE),
    transparent: true,
    ...(opts.clippingPlanes ? { clippingPlanes: opts.clippingPlanes } : {}),
  });

  // Textured runs. The game scrolls some textures (lava, water) a fixed number
  // of texels per client tick; `scroll` is that in uv units per second.
  const TICKS_PER_SECOND = 50;
  const TEXEL = 1 / 128;
  const loader = new THREE.TextureLoader();
  const skins = runs.map((run) => {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.8,
      metalness: 0,
      side: MODEL_SIDE(THREE),
      alphaTest: run.cutout ? 0.5 : 0,
      ...(opts.clippingPlanes ? { clippingPlanes: opts.clippingPlanes } : {}),
    });
    let map: ThreeNs.Texture | null = null;
    if (opts.assetBase) {
      map = loader.load(`${opts.assetBase}/textures/${run.id}.png`);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.flipY = false;
      material.map = map;
      if (run.speed > 0) {
        // Animated textures are light sources in game (lava, fire): let them glow.
        material.emissive = new THREE.Color(0xffffff);
        material.emissiveMap = map;
        material.emissiveIntensity = 0.18;
      }
    }
    const rate = run.speed * TICKS_PER_SECOND * TEXEL;
    const scroll =
      run.dir === 1 ? [0, -rate] : run.dir === 3 ? [0, rate] : run.dir === 2 ? [-rate, 0] : run.dir === 4 ? [rate, 0] : [0, 0];
    return { material, map, scroll: scroll as [number, number] };
  });

  // Priority layers. The game paints a model's faces in priority order with no
  // depth buffer, so a later layer shows even where it lies UNDER an earlier
  // one (a cape's emblem sits a few units beneath the draped cloth). With a
  // depth buffer the same result needs each layer drawn nearer the camera than
  // the one before: every vertex is pulled along its own line of sight, which
  // changes its depth and nothing else, so the picture does not move.
  const basePrio = layers[0]?.prio ?? 0;
  const lifts: { value: number }[] = [];
  const layered = layers.length > 1
    ? layers.map((_, i) => {
        const material = solid.clone();
        const uniform = { value: 0 };
        lifts[i] = uniform;
        material.onBeforeCompile = (shader) => {
          shader.uniforms.uLayerLift = uniform;
          shader.vertexShader = shader.vertexShader
            .replace("void main() {", "uniform float uLayerLift;\nvoid main() {")
            .replace(
              "#include <project_vertex>",
              "#include <project_vertex>\n\tmvPosition.xyz *= (1.0 - uLayerLift);\n\tgl_Position = projectionMatrix * mvPosition;",
            );
        };
        material.customProgramCacheKey = () => "dtm-layer";
        return material;
      })
    : [];
  const setLayerStep = (step: number) => {
    layers.forEach((layer, i) => {
      if (lifts[i]) lifts[i]!.value = (layer.prio - basePrio) * step;
    });
  };
  setLayerStep(LAYER_STEP);

  const mesh = new THREE.Mesh(geometry, [solid, glass, ...skins.map((k) => k.material), ...layered]);
  mesh.castShadow = opts.shadows ?? false;
  mesh.frustumCulled = false;
  const object = new THREE.Group();
  object.add(mesh);

  const firstBox = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(frames[0]!, 3));
  const size = firstBox.getSize(new THREE.Vector3());
  const center = firstBox.getCenter(new THREE.Vector3());

  const clipByName = new Map(header.clips.map((c) => [c.name, c]));
  const idle = clipByName.get("idle") ?? header.clips[0]!;
  let clip = idle;
  let once = false;
  let time = 0;

  const total = (c: DtmClip) => c.durations.reduce((a, b) => a + b, 0) / 1000;

  function pose(c: DtmClip, t: number, loop: boolean) {
    let acc = 0;
    let i = 0;
    let local = 0;
    for (; i < c.count; i++) {
      const d = c.durations[i]! / 1000;
      if (t < acc + d) {
        local = (t - acc) / d;
        break;
      }
      acc += d;
    }
    if (i >= c.count) {
      i = c.count - 1;
      local = 1;
    }
    const a = frames[c.start + i]!;
    // A one-shot blends its last frame back into the idle's first.
    const b = i + 1 < c.count ? frames[c.start + i + 1]! : loop ? frames[c.start]! : frames[idle.start]!;
    for (let k = 0; k < positions.length; k++) positions[k] = a[k]! + (b[k]! - a[k]!) * local;
    positionAttr.needsUpdate = true;
  }

  return {
    object,
    header,
    size,
    center,
    top: firstBox.max.y,
    hasClip: (name) => clipByName.has(name),
    setLayerStep,
    playOnce(name) {
      const next = clipByName.get(name);
      if (!next || once) return;
      clip = next;
      once = true;
      time = 0;
    },
    update(dt) {
      for (const skin of skins) {
        if (!skin.map) continue;
        skin.map.offset.x = (skin.map.offset.x + skin.scroll[0] * dt) % 1;
        skin.map.offset.y = (skin.map.offset.y + skin.scroll[1] * dt) % 1;
      }
      if (header.frames < 2) return;
      time += dt;
      const length = total(clip);
      if (once && time >= length) {
        clip = idle;
        once = false;
        time = 0;
      } else if (!once && length > 0) {
        time %= length;
      }
      pose(clip, time, !once);
    },
    setOpacity(alpha) {
      const fading = alpha < 0.999;
      if (solid.transparent !== fading) {
        solid.transparent = fading;
        solid.needsUpdate = true;
      }
      solid.opacity = alpha;
      glass.opacity = alpha;
      for (const skin of skins) {
        if (skin.material.transparent !== fading) {
          skin.material.transparent = fading;
          skin.material.needsUpdate = true;
        }
        skin.material.opacity = alpha;
      }
    },
    dispose() {
      geometry.dispose();
      solid.dispose();
      glass.dispose();
      for (const skin of skins) {
        skin.map?.dispose();
        skin.material.dispose();
      }
      layered.forEach((m) => m.dispose());
    },
  };
}
