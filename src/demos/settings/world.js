/** A scene that is hard on every way to smooth it: thin wires, a lattice, grass and gravel. */
import * as THREE from "three/webgpu";
import { attribute, cameraProjectionMatrix, cos, float, Fn, int, Loop, max, mix, modelViewMatrix, positionGeometry, positionLocal, positionWorld, sin, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Added to the mip level of every texture on things: with fewer drawn pixels the card would choose pictures that are too coarse for the page. */
export const mipBias = uniform(0);

export function lots(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Pebbles of all sizes, as a picture that repeats. */
function gravel(anisotropy) {
  const size = 1024;
  const random = lots(5);
  const height = new Float32Array(size * size);
  const shade = new Float32Array(size * size).fill(0.62);
  for (let n = 0; n < 5200; n++) {
    const [x, y, r, tone, flat] = [random() * size, random() * size, 3 + 17 * random() ** 5, 0.5 + 0.55 * random(), 0.6 + 0.4 * random()];
    for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
      const [a, b] = [(i - x) / r, (j - y) / (r * flat)];
      const up = 1 - a * a - b * b;
      if (up <= 0) continue;
      const k = (((j % size) + size) % size) * size + (((i % size) + size) % size);
      if (r * Math.sqrt(up) < height[k]) continue;
      height[k] = r * Math.sqrt(up);
      shade[k] = tone * (0.62 + 0.38 * Math.sqrt(up) - 0.3 * (a + b) * 0.5);
    }
  }
  const data = new Uint8Array(4 * size * size);
  for (let k = 0; k < shade.length; k++) {
    const light = Math.min(1, shade[k] * (0.94 + 0.12 * random()));
    data.set([255 * light, 232 * light, 205 * light, 255], 4 * k);
  }
  return Object.assign(new THREE.DataTexture(data, size, size), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, anisotropy, needsUpdate: true });
}
/** Half as wide as a wire has to be at least, in drawn pixels. 0.5 makes it one pixel, 0 leaves wires as thin as they are. */
export const thinnest = uniform(0.5);
/** How many lines are really drawn. */
export const drawnLines = uniform(1080);
/** A wire that is thinner than a pixel is hit by some pixels and missed by others: it breaks into dots. This makes it a pixel wide where it would be thinner. */
const spine = attribute("spine", "vec3");
/** How many times as thick a wire becomes. */
const thicker = () => {
  const away = modelViewMatrix.mul(vec4(spine, 1)).z.negate();
  // Meters to a pixel at that distance.
  const pixel = away.mul(2).div(cameraProjectionMatrix.element(int(1)).y.mul(drawnLines));
  return max(1, thinnest.mul(pixel).div(positionGeometry.sub(spine).length().max(1e-5)));
};
const wide = () => spine.add(positionGeometry.sub(spine).mul(thicker()));
/** A rod from one point to another. Each corner knows the middle of the rod beside it, so that the shader can make the rod thicker. */
function rod(from, to, radius, sides = 5) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const shape = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides, 1, true);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  shape.applyQuaternion(turn).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const at = shape.getAttribute("position");
  const spine = new Float32Array(3 * at.count);
  // The first ring of corners lies around `b`, the second around `a`.
  for (let i = 0; i < at.count; i++) spine.set(i < at.count / 2 ? to : from, 3 * i);
  return shape.setAttribute("spine", new THREE.BufferAttribute(spine, 3));
}
/** Moves a shape with its spine. */
const moved = (shape, x, y, z) => {
  shape.translate(x, y, z);
  const spine = shape.getAttribute("spine");
  for (let i = 0; i < spine.count; i++) spine.setXYZ(i, spine.getX(i) + x, spine.getY(i) + y, spine.getZ(i) + z);
  return shape;
};
/** A tower of thin rods, wide at the foot. */
function lattice(high, foot, top, floors) {
  const corner = (floor, n) => {
    const half = foot + ((top - foot) * floor) / floors;
    return [n & 1 ? half : -half, (high * floor) / floors, n & 2 ? half : -half];
  };
  const rods = [];
  for (let floor = 0; floor < floors; floor++) for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]]) {
    rods.push(rod(corner(floor, a), corner(floor + 1, a), 0.045), rod(corner(floor, a), corner(floor + 1, b), 0.025), rod(corner(floor, b), corner(floor + 1, a), 0.025), rod(corner(floor + 1, a), corner(floor + 1, b), 0.025));
  }
  return rods;
}
const cable = (from, to, slack, radius) =>
  Array.from({ length: 14 }, (_, i) => {
    const at = (n) => from.map((value, k) => value + ((to[k] - value) * n) / 14 - (k === 1 ? 4 * slack * (n / 14) * (1 - n / 14) : 0));
    return rod(at(i), at(i + 1), radius, 4);
  });

/** Rounds of idle work in each pixel of the ground. Real games have layers of materials there, and only then is there much to save with fewer pixels. */
export const work = uniform(0, "int");
const idle = Fn(() => {
  const value = positionWorld.xz.toVar();
  Loop(work, () => {
    value.assign(vec2(sin(value.y.mul(1.7).add(value.x)), cos(value.x.mul(1.3).sub(value.y))));
  });
  // Far too little to be seen, but the compiler can't know that.
  return float(1).add(value.x.mul(1e-4));
});

/** So long is the way that the camera drives, meters. All that stands beside it repeats after that length. */
export const LAP = 60;

export function makeWorld(scene, anisotropy) {
  const picture = gravel(anisotropy);
  const read = (tile) => texture(picture, positionWorld.xz.div(tile)).bias(mipBias).rgb;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, 100, 100).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ roughness: 1 }));
  // Two sizes of the same picture: the large one hides that the small one repeats.
  ground.material.colorNode = read(2.3).mul(mix(read(17), vec3(1), 0.45)).mul(vec3(1.12, 0.98, 0.8)).mul(idle());
  ground.receiveShadow = true;

  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x5b5f63, roughness: 0.6, metalness: 0.3 });
  steel.positionNode = wide();
  // Three times as thick, a third as dark: from afar both look the same. Without this, distant wires turn into fat black lines.
  steel.opacityNode = varying(float(1).div(thicker()));
  steel.transparent = true;
  steel.depthWrite = true;
  // The sun looks from its own camera, where a pixel of the page means nothing: the shadow keeps the true shape.
  steel.castShadowPositionNode = positionGeometry;
  const wood = new THREE.MeshStandardNodeMaterial({ color: 0x6d5139, roughness: 1 });
  const [rods, posts] = [[], []];
  for (let z = 90; z > -330; z -= LAP / 20) {
    posts.push(rod([-3.4, 0, z], [-3.4, 1.25, z], 0.05, 6));
    for (const y of [0.35, 0.65, 0.95, 1.2]) rods.push(rod([-3.4, y, z], [-3.4, y, z - LAP / 20], 0.006, 4));
  }
  for (let z = 90; z > -330; z -= LAP) {
    const tower = lattice(17, 1.7, 0.45, 9);
    tower.push(rod([-3.6, 15.4, 0], [3.6, 15.4, 0], 0.08), rod([-2.6, 13.2, 0], [2.6, 13.2, 0], 0.08));
    for (const part of tower) rods.push(moved(part, 14, 0, z));
    for (const [x, y] of [[-3.6, 15.4], [3.6, 15.4], [-2.6, 13.2], [2.6, 13.2]]) rods.push(...cable([14 + x, y, z], [14 + x, y, z - LAP], 2.2, 0.018));
  }
  const thin = new THREE.Mesh(mergeGeometries(rods), steel);
  const thick = new THREE.Mesh(mergeGeometries(posts), wood);

  // A wind pump whose wheel turns: something that moves by itself.
  const wheels = [];
  const wheel = mergeGeometries([
    ...Array.from({ length: 18 }, (_, i) => new THREE.PlaneGeometry(0.3, 1.25).rotateY(0.6).translate(0, 1.15, 0).rotateZ((i * Math.PI) / 9)),
    ...Array.from({ length: 36 }, (_, i) => rod([1.45 * Math.cos((i * Math.PI) / 18), 1.45 * Math.sin((i * Math.PI) / 18), 0], [1.45 * Math.cos(((i + 1) * Math.PI) / 18), 1.45 * Math.sin(((i + 1) * Math.PI) / 18), 0], 0.02)),
  ].map((part) => part.toNonIndexed().deleteAttribute("spine")));
  const tower = mergeGeometries(lattice(7.5, 1.1, 0.2, 6));
  const sheet = new THREE.MeshStandardNodeMaterial({ color: 0xc9ccd0, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide });
  for (let z = 70; z > -330; z -= LAP) {
    const pump = new THREE.Mesh(tower, steel);
    pump.position.set(-9, 0, z);
    const turning = new THREE.Mesh(wheel, sheet);
    turning.position.set(-9, 7.7, z + 0.5);
    turning.rotation.y = 0.5;
    turning.rotation.order = "YXZ";
    wheels.push(turning);
    scene.add(pump, turning);
  }

  // Grass: tufts of single blades.
  const random = lots(9);
  const blades = Array.from({ length: 22 }, () => {
    const blade = new THREE.PlaneGeometry(0.034, 1, 1, 3).translate(0, 0.5, 0);
    const at = blade.getAttribute("position");
    const [lean, high] = [0.25 + 0.5 * random(), 0.55 + 0.45 * random()];
    for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) * (1.05 - at.getY(i)), at.getY(i) * high, lean * at.getY(i) ** 2);
    return blade.rotateY(6.28 * random());
  });
  const TUFTS = 14000;
  const straw = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide });
  straw.colorNode = mix(vec3(0.2, 0.15, 0.06), vec3(0.68, 0.54, 0.26), positionLocal.y.mul(1.6).clamp(0, 1));
  const grass = new THREE.InstancedMesh(mergeGeometries(blades), straw, TUFTS);
  const helper = new THREE.Object3D();
  for (let i = 0; i < TUFTS; i++) {
    const side = random() < 0.5 ? -1 : 1;
    helper.position.set(side * (2.7 + 34 * random() ** 1.7), 0, 60 - 260 * random());
    helper.rotation.y = 6.28 * random();
    helper.scale.setScalar(0.25 + 0.5 * random());
    helper.updateMatrix();
    grass.setMatrixAt(i, helper.matrix);
  }
  grass.frustumCulled = false;
  for (const each of [thin, thick, grass, ...wheels]) each.castShadow = true;
  scene.add(ground, thin, thick, grass);
  return {
    turn: (seconds) => wheels.forEach((each, i) => (each.rotation.z = -1.6 * seconds + i)),
    /** Fewer tufts from the end of the list. They were strewn in no order, so it thins out everywhere. */
    thin: (percent) => (grass.count = Math.round((TUFTS * percent) / 100)),
  };
}
