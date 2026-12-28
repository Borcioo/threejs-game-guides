import { abs, dot, floor, Fn, fract, mix, vec2, vec3 } from "three/tsl";

/** One random number from 0 to 1 per whole place. */
export const random = Fn(([at]) => {
  const p = fract(vec3(at.x, at.y, at.x).mul(0.1031)).toVar();
  p.addAssign(dot(p, p.yzx.add(33.33)));
  return fract(p.x.add(p.y).mul(p.z));
});

/** Soft value noise from 0 to 1. */
export const noise = Fn(([at]) => {
  const cell = floor(at).toVar();
  const part = fract(at).toVar();
  const f = part.mul(part).mul(part.mul(-2).add(3)).toVar();
  return mix(mix(random(cell), random(cell.add(vec2(1, 0))), f.x), mix(random(cell.add(vec2(0, 1))), random(cell.add(vec2(1, 1))), f.x), f.y);
});

/** Round shapes with creases between them, 1 in a crease. Turn each size by another angle, so that their cells never line up. */
export const creases = (at, scale, angle) => {
  const [c, s] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
  return abs(noise(vec2(at.x.mul(c).sub(at.y.mul(s)), at.x.mul(s).add(at.y.mul(c)))).mul(2).sub(1)).oneMinus();
};
