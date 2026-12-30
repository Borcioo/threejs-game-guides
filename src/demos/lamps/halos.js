/** Glow around lamps. All of them are one draw. */
import * as THREE from "three/webgpu";
import { cameraProjectionMatrix, cameraViewMatrix, instancedDynamicBufferAttribute, positionGeometry, uv, varying, vec4 } from "three/tsl";

export class Halos {
  constructor(most) {
    /** Place and width; color. */
    this.places = new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4);
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(4 * most), 4);
    const [place, color] = [this.places, this.colors].map((each) => instancedDynamicBufferAttribute(each));
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    // Spread out in the axes of the eye, so it always faces it. A little nearer than the lamp, or the bulb cuts through it.
    material.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place.xyz, 1)).add(vec4(positionGeometry.xy.mul(place.w), 0.25, 0)));
    const away = uv().sub(0.5).length().mul(2).oneMinus().max(0);
    material.colorNode = varying(color).rgb;
    material.opacityNode = away.pow(3).mul(0.5).add(away.sub(0.8).max(0).mul(3)).min(1);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  /** `lamps`: `{ x, y, z, size, color }`. */
  show(lamps) {
    lamps.forEach(({ x, y, z, size, color }, i) => {
      this.places.array.set([x, y, z, size], 4 * i);
      this.colors.array.set([color.r, color.g, color.b, 1], 4 * i);
    });
    this.mesh.count = lamps.length;
    this.places.needsUpdate = this.colors.needsUpdate = true;
  }
}
