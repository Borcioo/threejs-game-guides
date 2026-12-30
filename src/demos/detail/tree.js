/** One tree in three versions. All come from the same list of leaves, so they have the same outline, color and size. */
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function lots(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Leaves of each version, of `ALL`. One of eight is drawn eight times as large in area: then the tree stays as dense as it was. */
const ALL = 1536;
const EVERY = [1, 6, 32];
/** Sides of the trunk and its branches. */
const SIDES = [8, 5, 3];

function skeleton(random) {
  const branches = [];
  const grow = (from, way, long, thick, depth) => {
    const to = from.clone().addScaledVector(way, long);
    branches.push({ from, to, thick, thin: 0.68 * thick, depth });
    if (depth === 3) return;
    const count = depth === 0 ? 4 : 3;
    const turn = 6.28 * random();
    for (let i = 0; i < count; i++) {
      const round = turn + (6.28 * i) / count + 0.5 * random();
      const out = new THREE.Vector3(Math.cos(round), 0.35 + 0.35 * random(), Math.sin(round));
      grow(to, way.clone().multiplyScalar(0.55).add(out).normalize(), long * (0.55 + 0.15 * random()), 0.6 * thick, depth + 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(0.06, 1, 0.04).normalize(), 2.1, 0.16, 0);
  return branches;
}

const painted = (shape, colorOf) => {
  const count = shape.getAttribute("position").count;
  const colors = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) colors.set(colorOf(i), 3 * i);
  return shape.setAttribute("color", new THREE.BufferAttribute(colors, 3)).deleteAttribute("uv");
};

/** `version`: 0 is the finest. Height about 6 m. */
export function makeTree(version) {
  const random = lots(4);
  const branches = skeleton(random);
  const parts = [];
  for (const { from, to, thick, thin, depth } of branches) {
    // Twigs that would be thinner than a pixel anyway are left out.
    if (depth > 3 - version) continue;
    const shape = new THREE.CylinderGeometry(thin, thick, from.distanceTo(to), SIDES[version], 1, true);
    shape.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    parts.push(painted(shape.toNonIndexed(), () => [0.2, 0.13, 0.08]));
  }
  const ends = branches.filter(({ depth }) => depth === 3);
  const middle = new THREE.Vector3(0.1, 3.9, 0.1);
  const every = EVERY[version];
  const side = 0.17 * Math.sqrt(every);
  const helper = new THREE.Object3D();
  for (let n = 0; n < ALL; n++) {
    const { from, to } = ends[n % ends.length];
    const at = from.clone().lerp(to, 0.2 + 0.9 * random()).add(new THREE.Vector3(random() - 0.5, 0.7 * (random() - 0.5), random() - 0.5).multiplyScalar(0.75));
    const [a, b, c, tone] = [6.28 * random(), 6.28 * random(), 6.28 * random(), 0.75 + 0.5 * random()];
    if (n % every) continue;
    helper.position.copy(at);
    helper.rotation.set(a, b, c);
    helper.scale.set(side, 1.5 * side, 1);
    helper.updateMatrix();
    const leaf = new THREE.PlaneGeometry(1, 1).applyMatrix4(helper.matrix).toNonIndexed();
    // Light falls on the crown as on a ball, not on each leaf for itself: calmer, and the same in every version.
    const out = at.clone().sub(middle).normalize();
    const normals = leaf.getAttribute("normal");
    for (let i = 0; i < normals.count; i++) normals.setXYZ(i, out.x, out.y, out.z);
    const deep = 0.55 + 0.45 * Math.min(1, at.distanceTo(middle) / 2.2);
    parts.push(painted(leaf, () => [0.2 * tone * deep, 0.29 * tone * deep, 0.075 * tone * deep]));
  }
  return mergeGeometries(parts);
}
