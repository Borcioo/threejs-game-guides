/** The land, and a dear way to color it: several grounds that mix, each with a relief of its own. */
import * as THREE from "three/webgpu";
import { clamp, cross, dot, float, floor, Fn, fract, int, Loop, mix, normalize, positionWorld, sin, smoothstep, uniform, vec2, vec3 } from "three/tsl";

/** Side of a piece, meters, and pieces along the land. */
export const [SIDE, PIECES] = [80, 14];

export const heightAt = (x, z) => {
  const far = Math.max(0, Math.hypot(x, z) - 90);
  return 7 * Math.sin(x / 61 + 1) * Math.cos(z / 53) + 2.5 * Math.sin((x + z) / 23) + Math.min(70, far * 0.13) * (0.75 + 0.5 * Math.sin(x / 83) * Math.sin(z / 71 + 2)) * 0.8;
};

/** Mounds a few meters wide, twice: once for the shape, once for the shader. Both have to agree. */
export const bumpAt = (x, z) => 0.36 * Math.sin(1.25 * x + 2.1 * Math.sin(0.23 * z)) * Math.sin(1.1 * z + 1.8 * Math.sin(0.19 * x)) * (0.5 + 0.5 * Math.sin(x / 13 + 1.4 * Math.sin(z / 19)) * Math.sin(z / 17));
const bump = (at) => sin(at.x.mul(1.25).add(sin(at.y.mul(0.23)).mul(2.1))).mul(sin(at.y.mul(1.1).add(sin(at.x.mul(0.19)).mul(1.8)))).mul(sin(at.x.div(13).add(sin(at.y.div(19)).mul(1.4))).mul(sin(at.y.div(17))).mul(0.5).add(0.5)).mul(0.36);
/** 0 leaves the shade of the mounds out as well. */
export const shaded = uniform(1);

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
  const mound = bump(at).toVar();
  const rise = (aside) => relief(at.add(aside)).x.sub(here.x).add(bump(at.add(aside)).sub(mound).mul(shaded));
  const [east, south] = [rise(vec2(step, 0)), rise(vec2(0, step))];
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

/** Cells along a piece: near ones of 0.6 m that can show a mound, far ones of 5 m that only show the hill. */
export const [FINE, COARSE] = [128, 16];

/**
 * The shape of a piece in the world's meters. The normals are those of the hills in both: mounds are the shader's part.
 * A fine piece also knows, for each corner, how high the coarse triangles lie there (`coarse`).
 */
export function pieceShape(i, j, cells) {
  const [x, z] = [(i - PIECES / 2) * SIDE, (j - PIECES / 2) * SIDE];
  const [step, row] = [SIDE / cells, cells + 1];
  const shape = new THREE.PlaneGeometry(SIDE, SIDE, cells, cells).rotateX(-Math.PI / 2).translate(x + SIDE / 2, 0, z + SIDE / 2);
  const [at, normal] = [shape.getAttribute("position"), shape.getAttribute("normal")];
  // One row more on each side, for the normals at the edge.
  const wide = new Float32Array((row + 2) ** 2);
  for (let b = 0; b < row + 2; b++) for (let a = 0; a < row + 2; a++) wide[b * (row + 2) + a] = heightAt(x + (a - 1) * step, z + (b - 1) * step);
  const high = (a, b) => wide[(b + 1) * (row + 2) + a + 1];
  const own = new THREE.Vector3();
  const isFine = cells === FINE;
  const coarse = new Float32Array(at.count);
  const many = FINE / COARSE;
  for (let b = 0; b < row; b++) for (let a = 0; a < row; a++) {
    const n = b * row + a;
    own.set(high(a - 1, b) - high(a + 1, b), 2 * step, high(a, b - 1) - high(a, b + 1)).normalize();
    normal.setXYZ(n, own.x, own.y, own.z);
    at.setY(n, high(a, b) + (isFine ? bumpAt(at.getX(n), at.getZ(n)) : 0));
    if (!isFine) continue;
    const [p, q] = [Math.min(cells - many, a - (a % many)), Math.min(cells - many, b - (b % many))];
    const [u, v] = [(a - p) / many, (b - q) / many];
    // The two triangles of a cell share the edge from (0, 1) to (1, 0), as three.js cuts a plane.
    const [west, east, south, far] = [high(p, q), high(p + many, q), high(p, q + many), high(p + many, q + many)];
    coarse[n] = u + v <= 1 ? west + u * (east - west) + v * (south - west) : far + (1 - u) * (south - far) + (1 - v) * (east - far);
  }
  if (isFine) shape.setAttribute("coarse", new THREE.BufferAttribute(coarse, 1));
  shape.computeBoundingBox();
  shape.computeBoundingSphere();
  return shape;
}
