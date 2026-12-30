/** Houses, stalls and posts of a small town, and where its lamps hang. */
import * as THREE from "three/webgpu";
import { fract, mix, positionWorld, sin, vec3 } from "three/tsl";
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
const COLORS = [0xffb060, 0xffc890, 0xff9a48, 0xffd9b0, 0x7fd0ff, 0xff7f9a, 0x9dff9a].map((hex) => new THREE.Color(hex));
/** The middle line of the main street. */
export const streetAt = (x) => 6 * Math.sin(x / 19);

export function makeVillage(scene, most) {
  const random = lots(12);
  const houses = [];
  const walls = [];
  const clay = [0xcfa97c, 0xb98a62, 0xd9bb93, 0xa87a58].map((hex) => new THREE.Color(hex));
  const tinted = (shape, color) => {
    const count = shape.getAttribute("position").count;
    return shape.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: 3 * count }, (_, i) => color.toArray()[i % 3]), 3));
  };
  const box = (x, y, z, wide, high, deep, turn, color) => walls.push(tinted(new THREE.BoxGeometry(wide, high, deep).rotateY(turn).translate(x, y + high / 2, z), color));
  for (let row = -3; row <= 3; row++) for (let n = -7; n <= 7; n++) {
    const x = 10.5 * n + 3 * random();
    // Two rows leave the main street free.
    const z = streetAt(x) + (row + (row >= 0 ? 0.75 : 0.25)) * 14 + 2 * random();
    if (Math.abs(x) > 74 || Math.abs(z) > 74 || random() < 0.12) continue;
    const [wide, deep, high, turn] = [5 + 2.5 * random(), 4.5 + 2 * random(), 3.4 + 2.2 * random(), Math.atan(Math.cos(x / 19) * -6 / 19) + 0.15 * (random() - 0.5)];
    houses.push({ x, z, wide: wide / 2, deep: deep / 2, cos: Math.cos(turn), sin: Math.sin(turn) });
    const color = clay[Math.floor(4 * random())];
    box(x, 0, z, wide, high, deep, turn, color);
    const side = (a, b) => [x + a * Math.cos(turn) + b * Math.sin(turn), z - a * Math.sin(turn) + b * Math.cos(turn)];
    for (const [a, b, w, d] of [[0, deep / 2, wide + 0.2, 0.3], [0, -deep / 2, wide + 0.2, 0.3], [wide / 2, 0, 0.3, deep], [-wide / 2, 0, 0.3, deep]]) box(side(a, b)[0], high, side(a, b)[1], w, 0.45, d, turn, color);
    const door = new THREE.Color(0x4a3524);
    for (const b of [deep / 2, -deep / 2]) box(...[side(0.8, b)[0], 0, side(0.8, b)[1]], 1.1, 2.1, 0.12, turn, door);
  }
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 });
  const town = new THREE.Mesh(mergeGeometries(walls), material);
  scene.add(town);

  const sand = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const at = positionWorld.xz;
  const soft = sin(at.x.mul(0.43).add(sin(at.y.mul(0.31)).mul(2))).mul(sin(at.y.mul(0.52).add(sin(at.x.mul(0.27)).mul(2)))).mul(0.5).add(0.5);
  sand.colorNode = mix(vec3(0.52, 0.38, 0.24), vec3(0.64, 0.49, 0.32), soft).mul(fract(sin(at.x.mul(9).floor().mul(12.9).add(at.y.mul(9).floor().mul(78.2))).mul(43758)).mul(0.14).add(0.88));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), sand);
  scene.add(ground);

  // Lamps along the houses first, then anywhere on free ground.
  const isFree = (x, z) => houses.every((house) => Math.hypot(x - house.x, z - house.z) > Math.max(house.wide, house.deep) + 0.9);
  const lamps = [];
  for (let tries = 0; lamps.length < most && tries < 60000; tries++) {
    const x = (2 * random() - 1) * 72;
    const z = lamps.length < 40 ? streetAt(x) + (random() < 0.5 ? -1 : 1) * 3.6 : (2 * random() - 1) * 72;
    const apart = lamps.length < 40 ? 5 : 3.2;
    if (!isFree(x, z) || lamps.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < apart)) continue;
    const high = 2.5 + 0.7 * random();
    lamps.push({ x, z, high, reach: 5 * high, color: COLORS[random() < 0.8 ? Math.floor(4 * random()) : 4 + Math.floor(3 * random())], power: 1.6 });
  }
  const wood = new THREE.MeshStandardNodeMaterial({ color: 0x5b4634, roughness: 1 });
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.06, 1, 6).translate(0, 0.5, 0), wood, lamps.length);
  const helper = new THREE.Object3D();
  lamps.forEach(({ x, z, high }, i) => {
    helper.position.set(x, 0, z);
    helper.scale.set(1, high, 1);
    helper.updateMatrix();
    posts.setMatrixAt(i, helper.matrix);
  });
  posts.frustumCulled = false;
  scene.add(posts);
  return { houses, lamps, posts };
}
