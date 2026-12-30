/** The land as one mesh. Its shape is coarse; what makes it look fine is light from a texture with every height in it. */
import * as THREE from "three/webgpu";
import { Fn, mix, normalize, normalWorldGeometry, positionGeometry, positionWorld, sqrt, abs, sign, texture, transformNormalToView, uniform, vec3 } from "three/tsl";
import { STEEPEST } from "./bake.js";
import { CELL, COUNT, HALF } from "./island.js";

/** The mesh takes every second height: 512 x 512 squares, 25 m each. */
const EVERY = 2;

/** How many times higher than it is everything is drawn. */
export const raised = uniform(1.8);
/** 1: light from the texture, 0: from the corners of the mesh, for comparison. */
export const fine = uniform(1);

const picture = (pixels, colorSpace, anisotropy) =>
  Object.assign(new THREE.DataTexture(pixels, COUNT, COUNT), { colorSpace, anisotropy, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });

export function makeGround({ heights, color, light }, anisotropy) {
  const colors = picture(color, THREE.SRGBColorSpace, anisotropy);
  const lights = picture(light, THREE.NoColorSpace, anisotropy);
  // The middle of the first pixel is the first height, not its edge.
  const at = positionWorld.xz.add(HALF).div(CELL).add(0.5).div(COUNT);

  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  material.positionNode = positionGeometry.mul(vec3(1, raised, 1));
  const baked = texture(lights, at).toVar();
  material.colorNode = texture(colors, at).rgb;
  material.normalNode = Fn(() => {
    const away = baked.xy.mul(255).sub(127.5).div(127.5).toVar();
    const slope = away.mul(abs(away)).mul(STEEPEST).mul(raised);
    const exact = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
    return transformNormalToView(mix(normalWorldGeometry, exact, fine).normalize());
  })();
  // Mountains shade the sun, hollows the sky.
  material.receivedShadowNode = (shadow) => shadow.mul(baked.z);
  material.aoNode = baked.w;

  const wide = (COUNT - 1) / EVERY + 1;
  const [corners, normals, index] = [new Float32Array(3 * wide * wide), new Float32Array(3 * wide * wide), new Uint32Array(6 * (wide - 1) ** 2)];
  const height = (i, j) => Math.max(0, heights[Math.min(COUNT - 1, Math.max(0, j)) * COUNT + Math.min(COUNT - 1, Math.max(0, i))]);
  for (let j = 0, k = 0; j < wide; j++) for (let i = 0; i < wide; i++, k += 3) {
    const [a, b] = [i * EVERY, j * EVERY];
    corners.set([a * CELL - HALF, height(a, b), b * CELL - HALF], k);
    const reach = 2 * EVERY * CELL;
    const long = [(-raised.value * (height(a + EVERY, b) - height(a - EVERY, b))) / reach, 1, (-raised.value * (height(a, b + EVERY) - height(a, b - EVERY))) / reach];
    normals.set(new THREE.Vector3(...long).normalize().toArray(), k);
  }
  for (let j = 0, n = 0; j < wide - 1; j++) for (let i = 0; i < wide - 1; i++, n += 6) {
    const k = j * wide + i;
    index.set([k, k + wide, k + 1, k + 1, k + wide, k + wide + 1], n);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(corners, 3)).setAttribute("normal", new THREE.BufferAttribute(normals, 3)).setIndex(new THREE.BufferAttribute(index, 1));
  const mesh = new THREE.Mesh(shape, material);
  mesh.receiveShadow = true;
  // It is all there is, and `positionNode` makes it higher than three.js knows.
  mesh.frustumCulled = false;

  return {
    mesh,
    /** Light for another height. */
    relight(pixels) {
      lights.image.data.set(pixels);
      lights.needsUpdate = true;
    },
  };
}
