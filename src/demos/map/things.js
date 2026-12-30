/** Trees and houses. At their true size they would be smaller than a pixel, so they are drawn far too large, as on a model railway. */
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hash, HALF, noise, PLACES } from "./island.js";

const LARGER = { trees: 9, houses: 7 };
const painted = (shape, color) => {
  const own = new THREE.Color(color);
  const count = shape.getAttribute("position").count;
  return shape.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: 3 * count }, (_, i) => own.toArray()[i % 3]), 3));
};
/** Both one meter high. */
const tree = () => mergeGeometries([painted(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 5).translate(0, 0.2, 0), 0x6b4a30), painted(new THREE.IcosahedronGeometry(0.34, 1).scale(1, 0.9, 1).translate(0, 0.66, 0), 0x5d7034)].map((part) => (part.index ? part.toNonIndexed() : part)));
const house = () => mergeGeometries([painted(new THREE.BoxGeometry(1.3, 0.62, 0.9).translate(0, 0.31, 0), 0xf0dcc0), painted(new THREE.CylinderGeometry(0.01, 0.78, 0.42, 4).rotateY(Math.PI / 4).scale(1.32, 1, 0.92).translate(0, 0.82, 0), 0xb4553a)].map((part) => part.toNonIndexed()));

export function makeThings(heightAt) {
  const [trees, houses] = [[], []];
  for (let n = 0; n < 26000; n++) {
    const [x, z] = [(2 * hash(n, 1) - 1) * HALF, (2 * hash(n, 2) - 1) * HALF];
    const h = heightAt(x, z);
    const steep = Math.abs(heightAt(x + 25, z) - h) + Math.abs(heightAt(x, z + 25) - h);
    const isWood = noise(x / 700 + 5, z / 700) > 0.56 + 0.12 * hash(n, 3);
    if (isWood && h > 14 && h < 330 && steep < 16) trees.push({ x, z, high: 5 + 5 * hash(n, 4), turn: 6.3 * hash(n, 5) });
  }
  for (const [p, { id, at }] of PLACES.entries()) for (let n = 0; n < (id === "harbor" ? 60 : id === "camp" ? 26 : 0); n++) {
    const [turn, far] = [6.28 * hash(n, 20 + p), 90 + 420 * Math.sqrt(hash(n, 30 + p))];
    const [x, z] = [at[0] + far * Math.cos(turn), at[1] + far * Math.sin(turn)];
    if (heightAt(x, z) > 5) houses.push({ x, z, high: 6 + 3 * hash(n, 40 + p), turn: 0.4 + Math.round(2 * hash(n, 50 + p)) * 1.57 });
  }

  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 });
  const group = new THREE.Group();
  const helper = new THREE.Object3D();
  const lists = [["trees", trees, tree()], ["houses", houses, house()]].map(([kind, all, shape]) => {
    const mesh = new THREE.InstancedMesh(shape, material, all.length);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return { kind, all, mesh };
  });
  return {
    group,
    count: trees.length + houses.length,
    /** Stands everything on land that is drawn `raised` times higher. */
    stand(raised, isLarge) {
      for (const { kind, all, mesh } of lists) {
        all.forEach(({ x, z, high, turn }, i) => {
          helper.position.set(x, raised * heightAt(x, z), z);
          helper.rotation.y = turn;
          helper.scale.setScalar(high * (isLarge ? LARGER[kind] : 1));
          helper.updateMatrix();
          mesh.setMatrixAt(i, helper.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
