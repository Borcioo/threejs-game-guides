/** The ground: bare, painted in one color, or a shader that looks as if grass stood there. */
import * as THREE from "three/webgpu";
import { abs, Break, cameraPosition, cameraProjectionMatrix, ceil, exp2, float, floor, Fn, fract, If, int, log2, Loop, max, mix, normalize, positionWorld, screenSize, select, sign, sin, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { grassColor, gustAt, heightAt, noise, plain, row, TALL, tuftAt, upAt } from "./meadow.js";
import { makeEdge } from "./edge.js";

/** Rows that a look can cross. */
const STEPS = 12;
/**
 * Up to this many meters for a pixel the blades of the shader are as large as real ones; at twice as many, twice as large.
 * With this camera that is at 14 m in 1080p and at 28 m in 4K: a sharper screen gets finer grass.
 */
export const FINE = 0.012;
/** Meters between two rows, and along one picture of 80 blades. */
const GAP = 0.21;
/** Gaps grow as the height does, or one would look between the rows at the ground. */
const gapOf = (size) => size.pow(0.62).mul(GAP);
export const WIDE = 2.2;
/** Brings it to the brightness of real blades at the same place (`blades` up to 260 m against 10 m). */
export const BRIGHT = 1.3;
/** Height of the grass if everything is `size` times as large. Less than that, or hills would grow a forest. */
export const tallOf = (size) => size.pow(0.62).mul(TALL);

export function makeGround(reach, blades) {
  const material = new THREE.MeshBasicNodeMaterial();
  /** 0 bare earth, 1 one green, 2 the shader. */
  const way = uniform(2);
  const depth = uniform(1);

  const at = positionWorld.xz;
  const toEye = normalize(cameraPosition.sub(positionWorld));
  const up = upAt(at);
  const steep = up.dot(toEye).max(0.03);

  /** Meters that a pixel covers here. */
  const pixel = cameraPosition.sub(positionWorld).length().mul(2).div(cameraProjectionMatrix.element(1).element(1)).div(screenSize.y);

  /** How high on the blades the eye ends, on average. Flat over the meadow it sees tips only; from above it looks down to the roots. */
  const mean = float(0.74).sub(steep.div(steep.add(0.42)).mul(0.7));

  /**
   * Rows of blades stand on the ground, as cards that are not there. The look goes through them, nearest first.
   * `size`: how large everything is. Far away a blade would be thinner than a pixel, so blades and gaps grow with the distance.
   * Gives how high on a blade the look ends, how bright that blade is, and how sure it met one.
   */
  /** A flat look would pass over all rows before it is down in the grass. Then only every second row stands there, or every fourth ... This is the power of two. */
  const skipAt = (size) => {
    const side = toEye.xz.div(steep.max(0.02));
    return log2(max(abs(side.x), abs(side.y)).mul(tallOf(size)).div(gapOf(size)).mul(0.75 / STEPS).max(1));
  };
  const met = Fn(([size, skips]) => {
    const flat = toEye.xz.div(steep.max(0.02)); // meters aside for each meter down
    // Rows run along x or z: those that the look crosses more squarely.
    const isX = abs(toEye.x).greaterThan(abs(toEye.z));
    const aside = select(isX, at.y, at.x);
    const [slope, drift] = [select(isX, flat.x, flat.y), select(isX, flat.y, flat.x)];
    const tall = tallOf(size);
    const gap = gapOf(size).mul(skips).toVar();
    // Rows wind a little. Straight ones look like a planted field on a slope that faces the eye.
    const winds = texture(noise, at.div(size.pow(0.62).mul(26))).level(0).b.sub(0.5).mul(gapOf(size)).mul(5);
    const forth = select(isX, at.x, at.y).add(winds);
    // From the ground back to where the look comes in at the tips; first row on that way.
    const inside = forth.add(slope.mul(tall));
    const way = sign(slope).negate();
    const first = select(way.greaterThan(0), ceil(inside.div(gap)), floor(inside.div(gap))).toVar();
    const wide = size.mul(WIDE);
    const across = vec2(pixel.div(wide).mul(0.6), 0);
    // Where the look has got to: down in the dark, or still among the tips when the rows run out.
    const last = float(1).toVar();
    const [seen, high, tone] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
    Loop({ start: int(0), end: int(STEPS) }, ({ i }) => {
      const number = first.add(way.mul(float(i)));
      // How high above the ground the look is at this row, as a share of the grass.
      const share = number.mul(gap).sub(forth).div(slope).div(tall);
      If(share.lessThan(0.02).or(seen.greaterThan(0.97)), () => { Break(); });
      last.assign(share);
      const place = aside.add(drift.mul(share).mul(tall));
      const own = fract(sin(number.mul(12.9898)).mul(4375.85));
      const spot = select(isX, vec2(number.mul(gap), place), vec2(place, number.mul(gap)));
      const top = tuftAt(spot, (where) => texture(noise, where).level(0)).mul(0.75).add(0.5);
      const v = share.div(top);
      If(v.lessThan(1), () => {
        // The wind of real blades, and a lean of its own for each row: blades cross each other instead of standing like combed hair.
        const lean = gustAt(spot, (where) => texture(noise, where).level(0)).mul(select(isX, 0.38, 0.64)).add(fract(own.mul(7.31)).sub(0.5).mul(0.9)).mul(share.mul(share)).mul(tall);
        const blade = texture(row, vec2(place.sub(lean).div(wide).add(own), v)).grad(across, vec2(0, pixel.div(tall).mul(0.6)));
        const part = blade.r.mul(1.25).min(1).mul(seen.oneMinus());
        seen.addAssign(part);
        high.addAssign(part.mul(share));
        tone.addAssign(part.mul(blade.g).mul(2));
      });
    });
    return vec3(high.add(seen.oneMinus().mul(last.sub(1 / STEPS).max(0.12))), tone, seen);
  });

  material.colorNode = Fn(() => {
    const away = positionWorld.xz.sub(cameraPosition.xz).length();
    const earth = vec3(0.2, 0.14, 0.085).mul(plain(at.div(9)).r.mul(0.5).add(0.75)).mul(up.dot(vec3(-0.62, 0.42, -0.66)).mul(0.6).add(0.6)).mul(2.2);
    const color = earth.toVar();
    If(way.greaterThan(1.5), () => {
      const share = mean.toVar();
      const tone = float(1).toVar();
      If(depth.greaterThan(0.5), () => {
        // Two sizes at a time, and one fades into the next: a size that grew all the time would swim.
        const step = log2(pixel.div(FINE).max(1)).toVar();
        const [size, part] = [exp2(floor(step)), smoothstep(0.6, 1, fract(step))];
        // The same for skipped rows. A sudden change would be a cut across the meadow.
        const rare = skipAt(size).toVar();
        const skips = exp2(floor(rare)).toVar();
        const more = smoothstep(0.5, 1, fract(rare)).toVar();
        const found = met(size, skips).toVar();
        If(part.greaterThan(0).or(more.greaterThan(0)), () => {
          const other = met(select(part.greaterThan(more), size.mul(2), size), select(part.greaterThan(more), skips, skips.mul(2)));
          found.assign(mix(found, other, max(part, more)));
        });
        share.assign(found.x.mul(BRIGHT));
        tone.assign(found.y.add(found.z.oneMinus()).sub(1).mul(1.7).add(1).max(0.3));
        const left = smoothstep(1.6, 0.6, pixel);
        share.assign(mix(mean, share, left));
        tone.assign(mix(1, tone, left));
      });
      // Between real blades one looks at the roots.
      const own = mix(1, smoothstep(reach.mul(0.35), reach.mul(0.85), away), blades);
      color.assign(grassColor({ at, share: share.clamp(0, 1).mul(own.mul(0.88).add(0.12)), up, toEye }).mul(tone));
    }).ElseIf(way.greaterThan(0.5), () => {
      color.assign(vec3(0.3, 0.36, 0.1).mul(up.dot(vec3(-0.62, 0.42, -0.66)).mul(0.8).add(0.75)));
    });
    return color;
  })();

  const shape = new THREE.PlaneGeometry(1500, 1500, 420, 420).rotateX(-Math.PI / 2);
  const corner = shape.getAttribute("position");
  for (let i = 0; i < corner.count; i++) corner.setY(i, heightAt(corner.getX(i), corner.getZ(i)));
  shape.computeBoundingSphere();
  return { mesh: new THREE.Mesh(shape, material), edge: makeEdge(shape, reach), way, depth };
}
