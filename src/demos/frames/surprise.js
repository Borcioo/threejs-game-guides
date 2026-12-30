/** Something new appears in the middle of the game. Its shader has to be made, and that takes longer than a frame. */
import * as THREE from "three/webgpu";
import { cos, float, mix, normalWorld, positionWorld, sin, vec3 } from "three/tsl";

let made = 0;
/** A thing whose shader nobody has seen before. The numbers in it are written into its code, so no cache can know it. */
export function surprise() {
  const own = 1 + ++made / 1000 + performance.now() / 1e7;
  const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.35, metalness: 0.1, clearcoat: 0.6 });
  let pattern = float(0);
  for (let i = 1; i < 24; i++) pattern = pattern.add(sin(positionWorld.y.mul(own * i).add(cos(positionWorld.x.mul(own + i)))).div(i));
  material.colorNode = mix(vec3(0.05, 0.3, 0.36), vec3(0.95, 0.75, 0.3), pattern.mul(0.4).add(0.5).clamp(0, 1)).mul(normalWorld.y.mul(0.3).add(0.7));
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), material);
  mesh.name = "surprise";
  return mesh;
}

/** Lets the shader be made in the background. Give it the scene too: lights and fog are part of the shader. */
export const prepare = (renderer, thing, camera, scene) => renderer.compileAsync(thing, camera, scene);
