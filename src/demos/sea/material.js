import * as THREE from "three/webgpu";
import {
  abs, attribute, cameraPosition, cameraViewMatrix, clamp, dFdx, dFdy, dot, exp, float, floor, Fn, fract, If, int, length, log, log2, max, min, mix, mod,
  normalize, output, positionGeometry, positionWorld, reflect, select, smoothstep, step, texture, time, transformDirection, uniform, varyingProperty, vec2, vec3, vec4,
} from "three/tsl";
import { MORPH_FROM } from "./tiles.js";
import { CYCLES, FRAMES, LOOP, RANGE, RMS_SLOPE, SIZE } from "./waves.js";

// ---------------------------------------------------------------- numbers to tune

/** The baked square in three sizes (meters). Each is turned away from the wind by its own angle (radians). */
const LAYERS = [
  { side: 173, slope: 0.048, turn: 0.12, patchy: true },
  { side: 39, slope: 0.1, turn: -0.38, patchy: true },
  { side: 8.7, slope: 0.13, turn: 0.55, patchy: false }, // fades out before its repeat could be seen
];
/** Light lost per meter of water. Red goes first, which is all it takes to make shallows turquoise. */
const ABSORB = vec3(0.36, 0.1, 0.07);
const DEEP = vec3(0.008, 0.042, 0.078);
const BOTTOM = vec3(0.4, 0.32, 0.22);
const FOAM = vec3(0.9, 0.9, 0.88);
/** Waves on the beach: seconds between them, height before they break and how far up they run, meters. */
const SURF = { period: 8.5, height: 0.62, runUp: 0.3 };
/** Share of the way from crest to crest where the steep front of the next wave begins. */
const FRONT = 0.87;
/** Vertices only move this close to the camera, meters. Beyond it, shading alone tells of the waves. */
const DISPLACED = { from: 350, to: 800 };
/** Direction the wind blows to, x and z. */
export const WIND = { x: 0.28, z: 0.96 };

// ---------------------------------------------------------------- noise

const CELLS = 256;
const cells = new THREE.DataTexture(Uint8Array.from({ length: CELLS * CELLS }, ((s) => () => ((s = (s * 48271) % 2147483647) >> 8) & 255)(11)), CELLS, CELLS, THREE.RedFormat);
Object.assign(cells, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, needsUpdate: true });
/** Soft value noise from 0 to 1 for the price of one texture read: bend the lookup and let the filter blend. */
export const noise = Fn(([p]) => {
  const place = floor(p).add(smoothstep(vec2(0), vec2(1), fract(p))).add(0.5);
  return texture(cells, place.div(CELLS)).level(0).x;
});

// ---------------------------------------------------------------- open water

/**
 * One layer of waves at a place: slope along x and z, height in meters, crest.
 * Fragments pass `grad`, vertices (which have no derivatives) pass a mip `level`.
 */
function waveLayer(map, { side, slope, turn, patchy }, at, patching, { grad, level }) {
  const angle = Math.atan2(WIND.x, WIND.z) + turn;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const toTexture = (v) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))).div(side);
  const uv = toTexture(at).toVar();
  const grads = grad?.map((g) => toTexture(g).toVar());

  // √side: longer waves run slower. That is the whole dispersion relation.
  const now = fract(time.div(LOOP * Math.sqrt(side))).mul(FRAMES).toVar();
  const [frame, blend] = [floor(now).toVar(), fract(now).toVar()];
  const read = (offset, place) => {
    const sample = texture(map, place).depth(int(mod(frame.add(offset), FRAMES)));
    return grads ? sample.grad(...grads) : sample.level(level);
  };
  const waveAt = (place) => mix(read(0, place), read(1, place), blend);
  const FLAT = vec4(0.5, 0.5, 0.5, 0);

  let wave;
  if (!patchy) wave = waveAt(uv);
  else {
    // Patches of no regular shape, each reading another part of the square. Where two meet, they cross-fade.
    const patch = noise(at.div(side * 1.7).add(turn * 100)).mul(7).mul(patching).toVar();
    const id = floor(patch).toVar();
    const shifted = (n) => uv.add(fract(n.mul(vec2(0.7549, 0.5698))));
    const next = smoothstep(0.3, 0.7, fract(patch)).toVar();
    const sum = vec4(0).toVar();
    If(next.lessThan(1), () => void sum.addAssign(waveAt(shifted(id)).sub(FLAT).mul(next.oneMinus())));
    If(next.greaterThan(0), () => void sum.addAssign(waveAt(shifted(id.add(1))).sub(FLAT).mul(next)));
    // Unrelated waves partly cancel when blended: give the energy back.
    const energy = next.mul(next).add(next.oneMinus().mul(next.oneMinus())).sqrt();
    wave = vec4(sum.xyz.div(energy), sum.w).add(FLAT);
  }
  wave = wave.toVar();
  // The same loss, about 5% of the slope, happens half way between two frames. Left alone, the sea pulses.
  const gain = blend.mul(blend.oneMinus()).mul(0.22).add(1);
  const slopes = wave.xy.mul(2).sub(1).mul((RANGE.slope * slope) / RMS_SLOPE).mul(gain).toVar();
  const height = wave.z.mul(2).sub(1).mul((RANGE.height * side * slope) / RMS_SLOPE);
  return vec4(slopes.x.mul(c).add(slopes.y.mul(s)), slopes.y.mul(c).sub(slopes.x.mul(s)), height, wave.w);
}

// ---------------------------------------------------------------- the beach

/** A clock that grows by 1 from wave to wave. The noise keeps a front from being as long as the whole coast. */
const beat = (at) => time.div(SURF.period).add(noise(at.div(85)).mul(1.1)).add(noise(at.div(23)).mul(0.22)).toVar();

/** Waves rolling in: progress since the last crest (0..1), presence, height, slope along the way out. */
function surfAt(at, distance, depth, exposure) {
  const clock = beat(at);
  // log: the crests crowd together as the water gets shallow.
  const phaseAt = (meters) => log(max(meters, -30).mul(0.022).add(1)).mul(4).add(clock);
  const phase = phaseAt(distance).toVar();
  // A front belongs to the crest behind it, so the number changes before the front, not at the crest.
  const id = floor(phase.add(1 - FRONT)).toVar();
  const presence = smoothstep(0.2, 0.62, noise(at.div(47).add(id.mul(vec2(17.3, 5.1))))).mul(exposure).toVar();
  const grown = smoothstep(115, 32, distance).mul(smoothstep(0, 16, distance).mul(0.75).add(0.25)).mul(step(0, distance));
  const most = min(presence.mul(grown).mul(SURF.height), max(depth, 0).mul(0.55)).toVar(); // no wave is higher than the water carries
  const profile = (p) => max(exp(p.mul(-5.5)), smoothstep(FRONT, 1, p)); // long back, steep front
  const height = profile(fract(phase)).mul(most).toVar();
  const slope = profile(fract(phaseAt(distance.add(0.6)))).mul(most).sub(height).div(0.6);
  return vec4(fract(phase), presence, height, slope);
}

/** How far the last wave has run up the beach, meters of height: quickly up, slowly back. */
function swashAt(at, exposure) {
  const clock = beat(at);
  const p = fract(clock).toVar();
  const own = smoothstep(0.2, 0.62, noise(at.div(31).add(floor(clock).mul(vec2(3.7, 11.9))))).mul(0.6).add(0.4);
  return mix(smoothstep(1, 0.32, p), smoothstep(0, 0.32, p), step(p, 0.32)).mul(own).mul(exposure).mul(SURF.runUp);
}

// ---------------------------------------------------------------- the material

/**
 * @param maps `waves` (array texture), `foam`, `coast` (depth, distance, way out x and z)
 * @param grid `from`, `cell` and `size` of the coast map
 * @param sun direction to the sun, a uniform vec3
 */
export function seaMaterial(maps, grid, sun) {
  const material = new THREE.MeshPhysicalNodeMaterial({ transparent: true, ior: 1.333 });
  const patching = uniform(1); // 0 lays the waves out as plain tiles, to see the difference
  const view = uniform(0, "int"); // 0 the sea, 1 distance to the shore, 2 foam, 3 slopes
  const coastUv = (at) => at.sub(grid.from).div(grid.cell).add(0.5).div(grid.size);
  /** Beaches that face the wind get the surf, sheltered ones hardly any. */
  const exposureOf = (out) => smoothstep(-0.5, 0.6, dot(out, vec2(-WIND.x, -WIND.z))).mul(0.85).add(0.15);
  const lifted = varyingProperty("float", "seaLifted");

  material.positionNode = Fn(() => {
    const tile = attribute("tile", "vec4"); // x, z, side of a cell, range
    const corner = positionGeometry.xz;
    const flat = tile.xy.add(corner.mul(tile.z)).toVar();
    const eyeTo = (p) => length(vec3(p.x, 0, p.y).sub(cameraPosition));
    // Before a tile hands over to a coarser one, every second corner slides onto its neighbour. No cracks, no popping.
    const morph = smoothstep(tile.w.mul(MORPH_FROM), tile.w.mul(0.98), eyeTo(flat)).toVar();
    flat.subAssign(mod(corner, 2).mul(tile.z).mul(morph));

    const coast = texture(maps.coast, coastUv(flat)).level(0).toVar();
    const [depth, distance, exposure] = [coast.x, coast.y, exposureOf(coast.zw).toVar()];
    const level = max(0, log2(tile.z.mul(SIZE / LAYERS[0].side)).add(morph).add(0.6)); // as coarse as the mesh
    const swell = waveLayer(maps.waves, LAYERS[0], flat, patching, { level }).z.mul(smoothstep(0.3, 5, depth)).toVar();
    const roller = surfAt(flat, distance, depth, exposure).z;
    const swash = swashAt(flat, exposure).mul(smoothstep(16, 1, distance));
    lifted.assign(swell);
    const near = smoothstep(DISPLACED.from, DISPLACED.to, eyeTo(flat)).oneMinus();
    return vec3(flat.x, swell.add(roller).add(swash).mul(near), flat.y);
  })();

  const at = positionWorld.xz.toVar();
  const coast = texture(maps.coast, coastUv(at)).toVar();
  const [still, distance, out] = [coast.x, coast.y, coast.zw];
  const exposure = exposureOf(out).toVar();
  const depth = still.add(positionWorld.y).toVar();

  // Taken once, out here: a texture that is read inside an If needs its derivatives handed to it.
  const [ddx, ddy] = [dFdx(at).toVar(), dFdy(at).toVar()];
  const pixel = abs(ddx.x.mul(ddy.y).sub(ddx.y.mul(ddy.x))).sqrt().toVar(); // meters of water under a pixel
  const foamMap = (place, size) => texture(maps.foam, place.div(size)).grad(ddx.div(size), ddy.div(size));

  const surf = Fn(() => {
    const result = vec4(0).toVar();
    If(distance.greaterThan(-40).and(distance.lessThan(120)), () => void result.assign(surfAt(at, distance, still, exposure)));
    return result;
  })().toVar();

  // Gusts: large patches where the small waves are stronger or weaker. They break up the evenness of open water.
  const gust = noise(at.sub(vec2(WIND.x, WIND.z).mul(time.mul(3))).div(260)).mul(0.55).add(noise(at.div(1130).add(9)).mul(0.5)).toVar();
  const windy = gust.mul(0.62).add(0.55).toVar();

  /** xy: slope. z: breaking crests. w: variance of the slopes that are too fine for a pixel. */
  const rough = Fn(() => {
    const sum = vec4(0).toVar();
    LAYERS.forEach((layer, i) => {
      const strength = [smoothstep(0.2, 5, still), windy.mul(smoothstep(-0.1, 1.6, still).mul(0.6).add(0.4)), windy.mul(smoothstep(-0.1, 0.5, depth).mul(0.5).add(0.5))][i].toVar();
      // Share of the layer that this pixel can still resolve. The rest becomes roughness instead of flicker.
      const seen = clamp(log(float((0.4 * layer.side) / CYCLES.min).div(pixel)).div(Math.log(CYCLES.max / CYCLES.min)), 0, 1).toVar();
      sum.w.addAssign(strength.mul(layer.slope).pow(2).mul(seen.oneMinus()));
      If(seen.greaterThan(0), () => {
        const wave = waveLayer(maps.waves, layer, at, patching, { grad: [ddx, ddy] });
        const fade = strength.mul(smoothstep(0, 0.3, seen)).toVar(); // or a line shows on the water where the layer ends
        sum.addAssign(vec4(wave.xy.mul(fade), wave.w.mul(fade).mul([0.62, 0.38, 0][i]), 0));
      });
    });
    return sum;
  })().toVar();
  const slope = rough.xy.add(out.mul(surf.w)).toVar();

  const sight = normalize(positionWorld.sub(cameraPosition)).toVar();
  const toEye = sight.negate();
  const normal = Fn(() => {
    const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
    // The far side of a wave is hidden by its crest. Bend normals that look away from the eye back towards it.
    n.addAssign(toEye.mul(max(0, float(0.06).sub(dot(n, toEye)))));
    return normalize(n);
  })().toVar();

  const foam = Fn(() => {
    const p = surf.x;
    const breaking = smoothstep(46, 24, distance).mul(surf.y).mul(step(0, distance)).toVar();
    const front = max(smoothstep(0.9, 0.985, p), exp(p.mul(-17))).mul(breaking);
    const trail = exp(p.mul(-2.6)).mul(breaking).mul(0.7);
    const wash = smoothstep(9, 0, distance.add(noise(at.div(3.1)).mul(3))).mul(exposure).mul(0.42);
    const rim = smoothstep(0.075, 0.012, depth).mul(exposure.mul(0.55).add(0.25)).mul(smoothstep(-26, -14, distance));
    const caps = smoothstep(0.36, 0.8, rough.z).mul(smoothstep(0.5, 1, gust)).mul(0.75);
    const coverage = max(max(front, trail), max(max(wash, rim), caps)).toVar();

    // Close up, coverage cuts a pattern out of the net. Far away only its average is left.
    const seen = clamp(pixel.mul(1.64).oneMinus(), 0, 1).toVar();
    const result = coverage.mul(0.7).toVar();
    If(coverage.mul(seen).greaterThan(0.002), () => {
      const lace = foamMap(at.add(slope.mul(0.5)), 5.3).toVar();
      const rank = lace.r.mul(0.78).add(foamMap(at.add(11), 31).r.mul(0.22));
      const thick = clamp(rank.sub(coverage.oneMinus()).div(0.42), 0, 1).toVar();
      const net = thick.mul(float(2).sub(thick)).mul(lace.g.mul(0.5).add(0.62)).mul(smoothstep(0, 0.12, coverage));
      result.assign(mix(result, min(1, net), seen));
    });
    return result;
  })().toVar();

  // Fresnel, and how much light of each color survives the way down and up again.
  const mirror = clamp(dot(normal, toEye), 0, 1).oneMinus().pow(5).mul(0.98).add(0.02).toVar();
  const slant = max(0.25, float(1).sub(toEye.y.mul(toEye.y).oneMinus().div(1.777)).sqrt()); // Snell: the ray gets steeper under water
  const left = exp(max(depth, 0).mul(1.7).div(slant).mul(ABSORB).negate()).toVar();

  // One alpha for three colors: let the real bottom through by the share of red, and paint the rest of green and blue on top.
  const through = left.x.mul(mirror.oneMinus()).mul(foam.oneMinus());
  const glint = clamp(dot(reflect(sight, normal), sun), 0, 1).pow(180).mul(0.9); // keeps the sun visible on see-through water
  material.opacityNode = max(through.oneMinus(), glint).mul(smoothstep(0, 0.03, depth)).mul(step(-34, distance));

  material.colorNode = Fn(() => {
    // Lines of light on the bottom: two copies drift through each other.
    const light = float(0).toVar();
    const lit = smoothstep(0.15, 1, depth).mul(smoothstep(9, 3, depth)).mul(smoothstep(0.5, 0.05, pixel)).toVar();
    If(lit.greaterThan(0), () => {
      const bend = slope.mul(max(depth, 0));
      const one = foamMap(at.add(bend).add(time.mul(0.06)), 5.1).b;
      const two = foamMap(at.sub(bend).sub(time.mul(0.06)).add(2.7), 6.7).b;
      light.assign(one.mul(two).sqrt().mul(lit));
    });
    const bottom = BOTTOM.mul(light.mul(1.5).add(0.92));
    const stirred = smoothstep(48, 6, distance).mul(exposure).mul(noise(at.div(19)).mul(0.6).add(0.4)); // sand in the breakers
    const water = mix(DEEP, vec3(0.16, 0.14, 0.095), stirred.mul(0.22)).mul(left.oneMinus()).toVar();
    // Sunlight shines through a crest that stands between the eye and the sun.
    const against = clamp(dot(sight.xz, sun.xz), 0, 1);
    const crest = clamp(lifted.mul(0.9).add(surf.z.mul(1.6)), 0, 1).mul(length(slope).mul(2.2).min(1));
    water.addAssign(vec3(0.01, 0.11, 0.095).mul(crest).mul(against.mul(against).mul(0.9).add(0.3)));
    const color = water.add(bottom.mul(max(vec3(0), left.sub(left.x)))).div(max(0.05, left.x.oneMinus()));
    return mix(color, FOAM, foam);
  })();
  material.normalNode = transformDirection(normal, cameraViewMatrix);
  material.roughnessNode = mix(rough.w.mul(0.6).add(0.0006).sqrt().sqrt(), 0.95, foam);

  // Only for the switches of the demo.
  const bands = fract(distance.div(20)).mul(0.6).add(0.4);
  const distanceView = select(distance.greaterThan(0), vec3(0.1, 0.45, 0.8), vec3(0.8, 0.5, 0.2)).mul(bands);
  const picture = select(view.equal(1), distanceView, select(view.equal(2), vec3(foam), vec3(slope.mul(1.6).add(0.5), 0.5)));
  material.outputNode = select(view.equal(0), output, vec4(picture, 1));
  return { material, patching, view };
}
