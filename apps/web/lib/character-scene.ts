/**
 * Loads a character (and pet) into a lit three.js scene.
 *
 * Shared by the on-page viewer, the 3D pop-up, the Discord still and the saved
 * PNG, so all of them show the same character. Three.js is imported dynamically: it is a
 * large dependency and must stay out of pages that draw no model.
 */

import { frameAnyAngle, type Angle } from "@/lib/character-angle";

/** Space between the player and their pet, as a fraction of the player's height. */
const PET_GAP = 0.1;

/** Null when the player's model could not be loaded. A missing pet is left out. */
export async function loadCharacterScene(src: string, petSrc?: string | null) {
  const THREE = await import("three");
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");

  const scene = new THREE.Scene();

  // Flat, even lighting. Game models carry their own baked vertex colours,
  // so dramatic lighting only fights them.
  scene.add(new THREE.AmbientLight(0xffffff, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(1, 2, 3);
  scene.add(key);

  const root = new THREE.Group();
  scene.add(root);

  const loader = new GLTFLoader();
  const load = (url: string) =>
    new Promise<InstanceType<typeof THREE.Group> | null>((resolve) => {
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        () => resolve(null),
      );
    });

  const [playerScene, petScene] = await Promise.all([
    load(src),
    petSrc ? load(petSrc) : Promise.resolve(null),
  ]);
  if (!playerScene) return null;

  // No axis flip here: the exporter already converts to glTF's convention
  // (ModelMeshBuilder negates Y and Z when writing vertices). Flipping again
  // renders the character upside down, which is exactly what it did.
  root.add(playerScene);

  if (petScene) {
    // Both models are exported standing on their own origin, so as loaded
    // the pet is inside the player. Stand it just clear of the player's
    // side, measured from the two boxes rather than by a fixed distance:
    // the exporter scales each model's node to tiles (1/128), so a constant
    // is in the wrong unit. A fixed 20 here put every pet twenty tiles
    // away, and framing both shrank the player to a speck.
    const playerBox = new THREE.Box3().setFromObject(playerScene);
    const petBox = new THREE.Box3().setFromObject(petScene);
    const gap = (playerBox.max.y - playerBox.min.y) * PET_GAP;
    const offset = playerBox.max.x - petBox.min.x + gap;
    // Either side of root's origin, which is what the model turns about:
    // the pair revolves together instead of the pet orbiting the player.
    playerScene.position.x = -offset / 2;
    petScene.position.x = offset / 2;
    root.add(petScene);
  }

  const dispose = () => {
    scene.traverse((obj) => {
      const mesh = obj as unknown as {
        geometry?: { dispose: () => void };
        material?: { dispose: () => void } | { dispose: () => void }[];
      };
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
      else mesh.material?.dispose();
    });
  };

  return { THREE, scene, root, dispose };
}

export type CharacterScene = NonNullable<Awaited<ReturnType<typeof loadCharacterScene>>>;

/**
 * Sets a character up to be looked at from any angle. The character turns, not
 * the camera, so the light stays on whichever side is facing the viewer.
 * Shared by the 3D pop-up and the saved PNG: what is saved is what was shown.
 */
export function poseCharacter({ THREE, scene, root }: CharacterScene) {
  // Turned about the spot they stand on, and tipped about their middle.
  const box = new THREE.Box3().setFromObject(root);
  const middle = (box.min.y + box.max.y) / 2;
  const pivot = new THREE.Group();
  scene.add(pivot);
  pivot.add(root);
  root.position.y = -middle;
  pivot.updateMatrixWorld(true);

  let reach = 0;
  const point = new THREE.Vector3();
  root.traverse((obj) => {
    const position = (obj as InstanceType<typeof THREE.Mesh>).geometry?.getAttribute("position");
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld);
      reach = Math.max(reach, point.length());
    }
  });

  const camera = new THREE.PerspectiveCamera();
  return {
    camera,
    setAspect(aspect: number) {
      const { distance, fov } = frameAnyAngle(reach, aspect);
      camera.aspect = aspect;
      camera.fov = fov;
      camera.near = 0.1;
      camera.far = distance * 4;
      camera.position.set(0, 0, distance);
      camera.updateProjectionMatrix();
    },
    setAngle({ yaw, pitch }: Angle) {
      root.rotation.y = yaw;
      pivot.rotation.x = pitch;
    },
  };
}
