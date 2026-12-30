/**
 * Tips of the shader's grass above the ground, see-through between the blades. A second skin over the land, as high as the grass.
 * On the ground alone, a hill would end in a clean cut. Here a look that passes over the hill still meets the blades on top of it.
 */
import * as THREE from "three/webgpu";
import { abs, Break, cameraPosition, cameraProjectionMatrix, ceil, Discard, exp2, float, floor, Fn, fract, If, int, log2, Loop, min, normalize, positionGeometry, screenSize, select, sign, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { BRIGHT, FINE, tallOf, WIDE } from "./ground.js";
import { grassColor, gustAt, height, inVertex, noise, row, tuftAt, upAt } from "./meadow.js";

/** Rows that a look can cross, and meters between them for blades of real size. A look over a hill stays among the tips for some 50 m or more. */
const [STEPS, STRIDE] = [16, 5];
/** Only where one looks this flat over the ground (1 is straight down). Everywhere else the skin costs next to nothing. */
const FLAT = 0.4;
/** The tallest tuft, as a share of the mean. */
const TOP = 1.25;

export function makeEdge(shape, reach) {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const sizeAt = (place) => {
    const pixel = cameraPosition.sub(place).length().mul(2).div(cameraProjectionMatrix.element(1).element(1)).div(screenSize.y);
    return { pixel, size: pixel.div(FINE).max(1) };
  };
  const raised = positionGeometry.add(vec3(0, tallOf(sizeAt(positionGeometry).size).mul(TOP), 0));
  material.positionNode = raised;
  // The land isn't moved or turned, so this is the place in the world.
  const entry = varying(raised);

  material.colorNode = Fn(() => {
    const toEye = normalize(cameraPosition.sub(entry)).toVar();
    const at = entry.xz;
    const up = upAt(at).toVar();
    const flat = up.dot(toEye).toVar();
    const away = at.sub(cameraPosition.xz).length();
    const sure = smoothstep(FLAT, FLAT * 0.7, flat).mul(smoothstep(reach.mul(0.25), reach.mul(0.6), away)).mul(smoothstep(600, 500, at.length())).toVar(); // not where the land itself ends
    If(sure.lessThan(0.01), () => { Discard(); });

    const { pixel, size: any } = sizeAt(entry);
    const size = exp2(floor(log2(any))).toVar();
    const tall = tallOf(size);
    const isX = abs(toEye.x).greaterThan(abs(toEye.z));
    const forth = select(isX, at.x, at.y);
    const ahead = select(isX, toEye.x, toEye.z).negate();
    const gap = size.pow(0.31).mul(STRIDE);
    const way = sign(ahead);
    const first = select(way.greaterThan(0), ceil(forth.div(gap)), floor(forth.div(gap))).toVar();
    const wide = size.mul(WIDE);
    const across = vec2(pixel.div(wide).mul(0.6), 0);
    const along = vec2(0, pixel.div(tall).mul(0.6));

    /** The lowest that the look gets. Well below 0 it ends in the ground, and that has blades of its own there. A little below, tips still cover the last strip of ground, which one sees almost from the side. */
    const low = float(1).toVar();
    /** 1 as long as the look comes nearer to the ground: with no rows left, nobody knows what it would meet. */
    const [falls, before] = [float(1).toVar(), float(9).toVar()];
    /** How far the look goes through grass before the ground, in heights of the grass. */
    const long = float(0).toVar();
    /** Where the blades stand, for their color: far behind the point where the look comes in. */
    const place = vec2(0).toVar();
    const [seen, high, tone] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
    Loop({ start: int(0), end: int(STEPS) }, ({ i }) => {
      const number = first.add(way.mul(float(i)));
      const spot = entry.sub(toEye.mul(number.mul(gap).sub(forth).div(ahead))).toVar();
      const share = spot.y.sub(height(spot.xz)).div(tall).toVar();
      If(share.greaterThan(before), () => {
        falls.assign(0);
        // Out of the grass again on the far side. What stands behind has tips of its own.
        If(share.greaterThan(TOP), () => { Break(); });
      });
      before.assign(share);
      low.assign(min(low, share));
      If(share.greaterThan(0), () => { long.assign(number.mul(gap).sub(forth).div(ahead).div(tall)); });
      // Go on behind the first blade as well: only the way to the end tells if the look passes over the hill.
      If(share.lessThan(-1), () => { Break(); });
      const top = tuftAt(spot.xz, (where) => texture(noise, where).level(0)).mul(0.75).add(0.5);
      If(share.greaterThan(0).and(share.lessThan(top)), () => {
        const own = fract(sin(number.mul(12.9898)).mul(4375.85));
        const lean = gustAt(spot.xz, (where) => texture(noise, where).level(0)).mul(select(isX, 0.38, 0.64)).add(fract(own.mul(7.31)).sub(0.5).mul(0.9)).mul(share.mul(share)).mul(tall);
        const blade = texture(row, vec2(select(isX, spot.z, spot.x).sub(lean).div(wide).add(own), share.div(top))).grad(across, along);
        const part = blade.r.mul(1.25).min(1).mul(seen.oneMinus());
        seen.addAssign(part);
        high.addAssign(part.mul(share));
        tone.addAssign(part.mul(blade.g).mul(2));
        place.addAssign(spot.xz.mul(part));
      });
    });
    const sum = seen.max(0.001);
    const color = grassColor({ at: place.div(sum), look: inVertex, share: high.div(sum).mul(BRIGHT).clamp(0.5, 1), up, toEye }).mul(tone.div(sum).sub(1).mul(1.7).add(1).max(0.3));
    return vec4(color, seen.mul(sure).mul(select(low.lessThan(-1), smoothstep(18, 32, long), smoothstep(-1, -0.5, low).mul(falls.oneMinus()))));
  })();
  const mesh = new THREE.Mesh(shape, material);
  mesh.renderOrder = 1;
  return mesh;
}
