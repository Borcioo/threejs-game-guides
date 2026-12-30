/** The land, and a dear way to color it: several grounds that mix, each with a relief of its own. */
import * as THREE from "three/webgpu";
import { clamp, cross, dot, float, floor, Fn, fract, int, Loop, mix, normalize, positionWorld, smoothstep, uniform, vec2, vec3 } from "three/tsl";

/** Side of a piece, meters, and pieces along the land. */
export const [SIDE, PIECES] = [80, 14];

export const heightAt = (x, z) => {
  const far = Math.max(0, Math.hypot(x, z) - 90);
  return 7 * Math.sin(x / 61 + 1) * Math.cos(z / 53) + 2.5 * Math.sin((x + z) / 23) + Math.min(70, far * 0.13) * (0.75 + 0.5 * Math.sin(x / 83) * Math.sin(z / 71 + 2)) * 0.8;
};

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
/** How many octaves each noise has. More is only more work: from the seventh on they are too fine to be seen. */
export const octaves = uniform(6, "int");
const rough = Fn(([start]) => {
  const at = vec2(start).toVar();
  const [sum, share] = [float(0).toVar(), float(0.5).toVar()];
  Loop({ start: int(0), end: octaves }, () => {
    sum.addAssign(noise(at).mul(share));
    share.mulAssign(0.52);
    at.assign(vec2(at.x.mul(0.8).sub(at.y.mul(0.6)), at.x.mul(0.6).add(at.y.mul(0.8))).mul(2.03).add(7.7));
  });
  return sum;
});

/** Height of the small things on the ground, meters, and which ground lies there. */
const relief = Fn(([at]) => {
  const stony = smoothstep(0.42, 0.62, rough(at.mul(0.021)));
  const stones = smoothstep(0.35, 0.95, rough(at.mul(0.42))).mul(0.9);
  const sand = rough(at.mul(0.13).add(40)).mul(0.5);
  return vec2(mix(sand, stones, stony), stony);
});

/** `{ color, normal }` of a place. Everything here depends on the place alone. Whatever depends on the eye, the light or the time must not come in. */
export function groundAt(at, wide) {
  const here = relief(at).toVar();
  const step = 0.22;
  const [east, south] = [relief(at.add(vec2(step, 0))).x.sub(here.x), relief(at.add(vec2(0, step))).x.sub(here.x)];
  const along = normalize(cross(wide, vec3(0, 0, 1)));
  const normal = normalize(wide.sub(along.mul(east.div(step))).sub(normalize(cross(along, wide)).mul(south.div(step))));
  const steep = smoothstep(0.93, 0.8, wide.y.add(rough(at.mul(0.09)).sub(0.5).mul(0.16)));
  const tone = rough(at.mul(0.9)).toVar();
  const sand = mix(vec3(0.62, 0.42, 0.22), vec3(0.74, 0.55, 0.33), tone);
  const stones = mix(vec3(0.42, 0.29, 0.18), vec3(0.6, 0.48, 0.35), smoothstep(0.1, 0.9, here.x.mul(0.7).add(tone.mul(0.5))));
  const rock = mix(vec3(0.38, 0.2, 0.12), vec3(0.58, 0.35, 0.22), rough(vec2(positionWorld.y.mul(0.5), at.x.mul(0.05))));
  const color = clamp(mix(mix(sand, stones, here.y), rock, steep), 0, 1);
  return { color, normal };
}

/** One mesh shape for each piece, in the world's meters. */
export function pieceShape(i, j) {
  const [x, z] = [(i - PIECES / 2) * SIDE, (j - PIECES / 2) * SIDE];
  const steps = 40;
  const shape = new THREE.PlaneGeometry(SIDE, SIDE, steps, steps).rotateX(-Math.PI / 2).translate(x + SIDE / 2, 0, z + SIDE / 2);
  const [at, normal] = [shape.getAttribute("position"), shape.getAttribute("normal")];
  const own = new THREE.Vector3();
  for (let n = 0; n < at.count; n++) {
    const [a, b] = [at.getX(n), at.getZ(n)];
    at.setY(n, heightAt(a, b));
    own.set(heightAt(a - 1, b) - heightAt(a + 1, b), 2, heightAt(a, b - 1) - heightAt(a, b + 1)).normalize();
    normal.setXYZ(n, own.x, own.y, own.z);
  }
  shape.computeBoundingBox();
  shape.computeBoundingSphere();
  return shape;
}
