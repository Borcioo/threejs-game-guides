/** The land, with a cheap and a dear way to color it. */
import * as THREE from "three/webgpu";
import { float, fract, If, Loop, dot, floor, Fn, mix, positionWorld, uniform, vec2, vec3 } from "three/tsl";
import { HALF } from "./stones.js";

export const heightAt = (x, z) => 2.2 * Math.sin(x / 37) * Math.cos(z / 29) + 0.9 * Math.sin((x + 1.7 * z) / 17);

const random = Fn(([at]) => {
  const p = fract(vec3(at.x, at.y, at.x).mul(0.1031)).toVar();
  p.addAssign(dot(p, p.yzx.add(33.33)));
  return fract(p.x.add(p.y).mul(p.z));
});
const noise = Fn(([at]) => {
  const cell = floor(at).toVar();
  const f = fract(at).smoothstep(0, 1).toVar();
  return mix(mix(random(cell), random(cell.add(vec2(1, 0))), f.x), mix(random(cell.add(vec2(0, 1))), random(cell.add(vec2(1, 1))), f.x), f.y);
});

/** How many layers of noise each pixel of the ground works out. */
export const layers = uniform(4, "int");

export function ground() {
  const shape = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, 160, 160).rotateX(-Math.PI / 2);
  const at = shape.getAttribute("position");
  for (let i = 0; i < at.count; i++) at.setY(i, heightAt(at.getX(i), at.getZ(i)));
  shape.computeVertexNormals();
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  material.colorNode = Fn(() => {
    const [sum, share, total] = [float(0).toVar(), float(1).toVar(), float(0).toVar()];
    const place = positionWorld.xz.mul(0.09).toVar();
    Loop(layers, ({ i }) => {
      sum.addAssign(noise(place).mul(share));
      total.addAssign(share);
      place.assign(vec2(place.x.mul(0.8).sub(place.y.mul(0.6)), place.x.mul(0.6).add(place.y.mul(0.8))).mul(1.9).add(3.1));
      // Past the sixth layer nothing gets finer: only the work grows, which is the point here.
      If(i.greaterThan(5), () => {
        place.mulAssign(0.5);
        share.assign(0.02);
      }).Else(() => {
        share.mulAssign(0.6);
      });
    });
    return mix(vec3(0.36, 0.22, 0.11), vec3(0.75, 0.53, 0.31), sum.div(total).smoothstep(0.25, 0.75));
  })();
  return new THREE.Mesh(shape, material);
}
