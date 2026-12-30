/** The same stones, handed to the renderer in three ways. */
import * as THREE from "three/webgpu";

/** Half the side of the field, and the side of a square of it, meters. */
export const HALF = 240;
const SQUARE = 60;

/** A generator of random numbers that always gives the same ones. */
export function lots(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A ball with flat sides, as where a rock has split. */
export function stoneShape() {
  const shape = new THREE.IcosahedronGeometry(1, 2);
  const at = shape.getAttribute("position");
  const random = lots(7);
  const cuts = Array.from({ length: 11 }, () => ({ side: new THREE.Vector3(random() - 0.5, random() - 0.4, random() - 0.5).normalize(), far: 0.6 + 0.25 * random() }));
  const corner = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    corner.fromBufferAttribute(at, i);
    for (const { side, far } of cuts) corner.addScaledVector(side, -Math.max(0, corner.dot(side) - far));
    at.setXYZ(i, corner.x, 0.75 * corner.y, corner.z);
  }
  shape.computeVertexNormals();
  return shape;
}

/** A matrix and a color for each stone. */
export function places(count, heightAt) {
  const random = lots(3);
  const helper = new THREE.Object3D();
  return Array.from({ length: count }, () => {
    const [x, z] = [(2 * random() - 1) * HALF, (2 * random() - 1) * HALF];
    const size = 0.25 + 1.5 * random() ** 4;
    helper.position.set(x, heightAt(x, z) + 0.2 * size, z);
    helper.rotation.set(0.5 * random(), 6.28 * random(), 0.5 * random());
    helper.scale.set(size * (0.8 + 0.5 * random()), size, size);
    helper.updateMatrix();
    return { matrix: helper.matrix.clone(), color: new THREE.Color().setHSL(0.06 + 0.03 * random(), 0.3, 0.32 + 0.16 * random()) };
  });
}

/** One object per stone: easy to write, and the renderer has to look at every single one. */
export function separate(stones, shape, material) {
  const group = new THREE.Group();
  for (const { matrix } of stones) {
    const mesh = new THREE.Mesh(shape, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    group.add(mesh);
  }
  return group;
}

function copies(stones, shape, material) {
  const mesh = new THREE.InstancedMesh(shape, material, stones.length);
  stones.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** One object for all. Whatever is behind the camera is drawn too, since the object as a whole is in sight. */
export const together = (stones, shape, material) => new THREE.Group().add(copies(stones, shape, material));

/** One object per square of land, so that squares out of sight are left out. */
export function bySquares(stones, shape, material) {
  const squares = new Map();
  for (const stone of stones) {
    const { elements } = stone.matrix;
    const key = `${Math.floor(elements[12] / SQUARE)} ${Math.floor(elements[14] / SQUARE)}`;
    squares.set(key, [...(squares.get(key) ?? []), stone]);
  }
  return new THREE.Group().add(...[...squares.values()].map((some) => copies(some, shape, material)));
}
