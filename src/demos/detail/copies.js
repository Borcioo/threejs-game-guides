/** Draws a version of a thing many times: whole ones with a plain material, changing ones with one that leaves out pixels. */
import * as THREE from "three/webgpu";
import { instancedBufferAttribute, interleavedGradientNoise, screenCoordinate, select, varying } from "three/tsl";

/** How many can change at the same time. More than that change at once. */
export const CHANGING = 400;

/**
 * Each pixel belongs to one of the two versions, so together they have neither gaps nor double pixels.
 * `state`: 0 to 1 for the version that comes, that share of the pixels; -1 to 0 for the one that goes, which has all others.
 */
function isDrawn(state) {
  const noise = interleavedGradientNoise(screenCoordinate.xy);
  return select(state.greaterThanEqual(0), noise.lessThan(state), noise.greaterThanEqual(state.add(1)));
}
export const comes = (share) => Math.max(share, 1e-3);
export const goes = (share) => share - 1;

export class Copies {
  constructor(shape, material, count) {
    this.triangles = shape.getAttribute("position").count / 3;
    this.whole = new THREE.InstancedMesh(shape, material, count);
    // Another material and not a switch in the same one: leaving out pixels keeps the card from sorting hidden ones out early.
    const states = new THREE.InstancedBufferAttribute(new Float32Array(CHANGING), 1);
    const partly = material.clone();
    partly.maskNode = isDrawn(varying(instancedBufferAttribute(states)));
    this.changing = new THREE.InstancedMesh(shape, partly, CHANGING);
    this.states = states;
    for (const mesh of this.meshes) Object.assign(mesh, { count: 0, castShadow: true, receiveShadow: true, frustumCulled: false });
  }
  get meshes() {
    return [this.whole, this.changing];
  }

  /** Lays out one of both meshes anew: only what is in use is sent. */
  static fill(mesh, matrices) {
    mesh.count = matrices.length;
    if (!matrices.length) return;
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, 16 * matrices.length);
    mesh.instanceMatrix.needsUpdate = true;
  }
  fillWhole(matrices) {
    Copies.fill(this.whole, matrices);
  }
  fillChanging(list) {
    Copies.fill(this.changing, list.map(({ matrix }) => matrix));
    if (!list.length) return;
    list.forEach(({ state }, i) => (this.states.array[i] = state));
    this.states.clearUpdateRanges();
    this.states.addUpdateRange(0, list.length);
    this.states.needsUpdate = true;
  }
}
