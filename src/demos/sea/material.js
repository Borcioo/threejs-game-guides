import * as THREE from "three/webgpu";
import {
  abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dFdx, dFdy, dot, exp, float, floor, Fn, fract, If, int, length, log, log2, max, min, mix, mod, normalize,
  output, pmremTexture, positionGeometry, positionWorld, property, reflect, select, sin, smoothstep, step, texture, time, transformDirection, uniform, varyingProperty, vec2, vec3, vec4,
} from "three/tsl";
import { MORPH_FROM } from "./tiles.js";
import { CYCLES, FRAMES, LOOP, RANGE, RMS_SLOPE, SIZE } from "./waves.js";
import { WINDS } from "./winds.js";

// ---------------------------------------------------------------- numbers to tune

/**
 * The baked square is laid out in three sizes; winds.js says how large and how steep. Long waves turn toward the shore
 * between the first and the second of the `bends` distances, meters. Short ones feel the bottom later.
 */
const LAYERS = [
  { patchy: true, patches: 12, bends: [600, 40] },
  { patchy: true, patches: -38, bends: [300, 15] },
  { patchy: false }, // fades out before its repeat could be seen
];
/** Waves of a patch can run in so many directions, and so many of those meet in the noise that shapes the patches. */
const WAYS = 24;
const SPREAD = 3.5;
/** Light lost per meter of water. Red goes first, which is all it takes to make shallows turquoise. */
const ABSORB = vec3(0.36, 0.1, 0.07);
const DEEP = vec3(0.008, 0.042, 0.078);
const BOTTOM = vec3(0.4, 0.32, 0.22);
const FOAM = vec3(0.9, 0.9, 0.88);
/** Seconds between two waves on the beach. */
const PERIOD = 8.5;
/** Share of the way from crest to crest where the steep front of the next wave begins. */
const FRONT = 0.82;
/**
 * A breaking crest is thrown ahead by 1.65 of its height. The throw grows between 30% and 80% of the way up the front and is
 * already complete below the top. That leaves a round nose. Thrown farthest at the very top, the crest would end in an edge
 * as thin as paper. It leans over from 66 to 40 m off the beach and lies down again from 20 to 9 m.
 */
const CURL = { throws: 1.65, begins: 0.3, ends: 0.8, from: 66, full: 40, until: 20, over: 9 };
/** A crest is round over this share of the way to the next, or its lip would be thin again. */
const ROUND = 0.07;
/** Only this close to the eye is the mesh fine enough to curl, meters. */
const CURLS_WITHIN = { from: 62, to: 84 };
/** Under a hanging crest one sees water mirrored, not sky. */
const UNDER_LIP = vec3(0.08, 0.3, 0.32);
/** Vertices only move this close to the camera, meters. Beyond it, shading alone tells of the waves. */
const DISPLACED = { from: 350, to: 800 };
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
 * `way` is the direction they run in. Fragments pass `grad`, vertices (which have no derivatives) pass a mip `level`.
 */
function waveLayer(map, index, sea, at, way, { grad, level }) {
  const { patchy, patches } = LAYERS[index];
  const { x: side, y: slope } = sea.layers[index];
  // √side: longer waves run slower. That is the whole dispersion relation.
  const now = fract(time.div(side.sqrt().mul(LOOP))).mul(FRAMES).toVar();
  const [frame, blend] = [floor(now).toVar(), fract(now).toVar()];
  const FLAT = vec4(0.5, 0.5, 0.5, 0);

  /** The square, turned so that its waves run along `to`, read from another `part` of it. Slopes come back in world axes. */
  const waveAt = (to, part) => {
    const { x: s, y: c } = to;
    const toTexture = (v) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c))).div(side).toVar();
    const uv = toTexture(at).add(part).toVar();
    const grads = grad?.map(toTexture);
    const read = (offset) => {
      const sample = texture(map, uv).depth(int(mod(frame.add(offset), FRAMES)));
      return grads ? sample.grad(...grads) : sample.level(level);
    };
    const wave = mix(read(0), read(1), blend).sub(FLAT).toVar();
    return vec4(wave.x.mul(c).add(wave.y.mul(s)), wave.y.mul(c).sub(wave.x.mul(s)), wave.zw);
  };

  let wave;
  if (!patchy) wave = waveAt(way, vec2(0)).toVar();
  else {
    // Patches of no regular shape. Each has one direction, close to the one asked for, and reads its own part of the square.
    // Where two meet, they cross-fade. Turning the square little by little instead would tear it.
    const wanted = atan(way.x, way.y).mul(WAYS / (2 * Math.PI)).toVar();
    const uneven = wanted.add(noise(at.div(side.mul(1.7)).add(patches)).sub(0.5).mul(SPREAD));
    const patch = mix(floor(wanted.add(0.5)), uneven, sea.patching).toVar();
    const id = floor(patch).toVar();
    const patchOf = (n) => {
      const own = mod(n, WAYS).toVar();
      const angle = own.mul((2 * Math.PI) / WAYS).toVar();
      return waveAt(vec2(sin(angle), cos(angle)).toVar(), fract(own.mul(vec2(0.7549, 0.5698))));
    };
    const next = smoothstep(0.3, 0.7, fract(patch)).toVar();
    const sum = vec4(0).toVar();
    If(next.lessThan(1), () => void sum.addAssign(patchOf(id).mul(next.oneMinus())));
    If(next.greaterThan(0), () => void sum.addAssign(patchOf(id.add(1)).mul(next)));
    // Unrelated waves partly cancel when blended: give the energy back.
    const energy = next.mul(next).add(next.oneMinus().mul(next.oneMinus())).sqrt();
    wave = vec4(sum.xyz.div(energy), sum.w).toVar();
  }
  // The same loss, about 5% of the slope, happens half way between two frames. Left alone, the sea pulses.
  const gain = blend.mul(blend.oneMinus()).mul(0.22).add(1);
  const slopes = wave.xy.mul(2 * RANGE.slope / RMS_SLOPE).mul(slope).mul(gain);
  return vec4(slopes, wave.z.mul(2 * RANGE.height / RMS_SLOPE).mul(side).mul(slope), wave.w);
}

/** Where the waves of a layer run at a place, and how high they are there compared with the open sea. */
function wayAt(index, wind, distance, out) {
  const { bends } = LAYERS[index];
  // Where the wind blows out to sea, waves have had no room to grow yet.
  const grown = max(smoothstep(0.75, -0.1, dot(out, wind)), smoothstep(100, 900, distance)).mul(0.5).add(0.5).toVar();
  if (!bends) return { way: wind, share: grown };
  const bent = mix(wind, out.negate(), smoothstep(...bends, distance)).toVar();
  const long = length(bent).toVar();
  // Behind the island the sea runs away from the beach and the surf toward it. Between them lies a belt with hardly any waves.
  return { way: bent.div(max(long, 1e-3)).toVar(), share: grown.mul(smoothstep(0.05, 0.6, long)).toVar() };
}

// ---------------------------------------------------------------- the beach

/** A clock that grows by 1 from wave to wave. The noise keeps a front from being as long as the whole coast. */
const beat = (at) => time.div(PERIOD).add(noise(at.div(85)).mul(1.1)).add(noise(at.div(23)).mul(0.22)).toVar();

/**
 * Waves rolling in. `progress` since the last crest (0..1), `presence`, `height`, `slope` along the way out to sea,
 * `ahead`: how far the water has been thrown toward the beach, and `fold`: how fast that grows. From 1 on, the wave hangs over.
 */
function surfAt(sea, at, distance, depth, exposure, curls) {
  const clock = beat(at).add(noise(at.div(5.3)).sub(0.5).mul(0.05)).toVar();
  // log: the crests crowd together as the water gets shallow.
  const phaseAt = (meters) => log(max(meters, -30).mul(0.022).add(1)).mul(4).add(clock);
  const phase = phaseAt(distance).toVar();
  // A front belongs to the crest behind it, so the number changes before the front, not at the crest.
  const id = floor(phase.add(1 - FRONT)).toVar();
  const presence = smoothstep(0.2, 0.62, noise(at.div(47).add(id.mul(vec2(17.3, 5.1)))).add(sea.surf.w)).mul(exposure).toVar();
  const near = distance.div(sea.surf.z).toVar(); // high waves break farther out
  const grown = smoothstep(115, 32, near).mul(smoothstep(0, 16, distance).mul(0.75).add(0.25)).mul(step(0, distance));
  const uneven = noise(at.div(4.1).add(id.mul(3.3))).mul(0.4).add(0.78);
  const most = min(presence.mul(grown).mul(sea.surf.x), max(depth, 0).mul(0.55)).mul(uneven).toVar(); // no wave is higher than the water carries

  const back = (p) => exp(p.mul(p).div(p.add(ROUND)).mul(-5.5)); // round top, long back
  const front = (p) => clamp(p.sub(FRONT).div(1 - FRONT), 0, 1);
  const up = (p) => max(back(p), smoothstep(0, 1, front(p)).pow(1.2)).mul(most);
  const breaks = smoothstep(CURL.from, CURL.full, near).mul(smoothstep(CURL.over, CURL.until, distance)).mul(curls).toVar();
  const tongues = noise(at.div(3.4).add(id.mul(5.7))).mul(0.6).add(0.7); // no crest falls as one straight line
  const reach = breaks.mul(tongues).mul(CURL.throws).mul(most).toVar();
  const thrown = (p) => max(back(p), smoothstep(CURL.begins, CURL.ends, front(p))).mul(reach);

  const STEP = 0.2;
  const [p, q] = [fract(phase).toVar(), fract(phaseAt(distance.add(STEP))).toVar()];
  const [height, ahead] = [up(p).toVar(), thrown(p).toVar()];
  // White water lies on the crest in lumps, so that its outline is never clean.
  const lumps = noise(at.div(0.62).add(id)).mul(0.6).add(noise(at.div(1.7).add(id)).mul(0.6)).sub(0.25);
  const froth = lumps.mul(smoothstep(0.55, 0.9, height.div(max(most, 1e-3)))).mul(smoothstep(58, 40, near)).mul(curls).mul(most).mul(0.32);
  return {
    main: vec4(p, presence, height.add(froth), up(q).sub(height).div(STEP)),
    curl: vec2(ahead, thrown(q).sub(ahead).div(STEP)),
  };
}

/** How far the last wave has run up the beach, meters of height: quickly up, slowly back. */
function swashAt(sea, at, exposure) {
  const clock = beat(at);
  const p = fract(clock).toVar();
  const own = smoothstep(0.2, 0.62, noise(at.div(31).add(floor(clock).mul(vec2(3.7, 11.9))))).mul(0.6).add(0.4);
  return mix(smoothstep(1, 0.32, p), smoothstep(0, 0.32, p), step(p, 0.32)).mul(own).mul(exposure).mul(sea.surf.y);
}

// ---------------------------------------------------------------- the material

/**
 * @param maps `waves` (array texture), `foam`, `coast` (depth, distance, way out x and z)
 * @param grid `from`, `cell` and `size` of the coast map
 * @param sun direction to the sun, a uniform vec3
 * @param wind direction the wind blows to (x, z), a uniform vec2 shared with everything else the wind moves
 * @param sky PMREM of the sky
 * @param mirror see mirror.js
 */
export function seaMaterial(maps, grid, { sun, wind, sky, mirror }) {
  const material = new THREE.MeshPhysicalNodeMaterial({ transparent: true, ior: 1.333 });
  const sea = {
    layers: LAYERS.map(() => uniform(new THREE.Vector2(1, 0))), // side, slope
    surf: uniform(new THREE.Vector4()), // height, run-up, how much farther out it breaks, how many more waves
    caps: uniform(new THREE.Vector4()),
    curling: uniform(1),
    patching: uniform(1), // 0 lays the waves out as plain tiles, to see the difference
  };
  /** Everything about a wind that is not in the texture. */
  const setWind = ({ layers, surf, caps }) => {
    layers.forEach((layer, i) => sea.layers[i].value.set(...layer));
    sea.surf.value.set(surf.height, surf.runUp, surf.reach, surf.more);
    sea.caps.value.set(caps.from, caps.full, caps.gusts, caps.share);
  };
  setWind(WINDS.breeze);
  const view = uniform(0, "int"); // 0 the sea, 1 distance to the shore, 2 foam, 3 slopes
  const coastUv = (at) => at.sub(grid.from).div(grid.cell).add(0.5).div(grid.size);
  /** Beaches that face the wind get the surf, sheltered ones hardly any. */
  const exposureOf = (out) => smoothstep(-0.5, 0.6, dot(out, wind).negate()).mul(0.85).add(0.15);
  const lifted = varyingProperty("float", "seaLifted");
  const aside = varyingProperty("vec3", "seaAside"); // how far the vertex has moved sideways, x and z, and how much crests may curl here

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
    const level = max(0, log2(tile.z.mul(SIZE).div(sea.layers[0].x)).add(morph).add(0.6)); // as coarse as the mesh
    const { way, share } = wayAt(0, wind, distance, coast.zw);
    const swell = waveLayer(maps.waves, 0, sea, flat, way, { level }).z.mul(smoothstep(0.1, 2.6, depth)).mul(share).toVar();
    const curls = smoothstep(CURLS_WITHIN.to, CURLS_WITHIN.from, eyeTo(flat)).mul(sea.curling).toVar();
    const roller = surfAt(sea, flat, distance, depth, exposure, curls);
    const swash = swashAt(sea, flat, exposure).mul(smoothstep(16, 1, distance));
    lifted.assign(swell);
    const near = smoothstep(DISPLACED.from, DISPLACED.to, eyeTo(flat)).oneMinus();
    const moved = coast.zw.mul(roller.curl.x).negate().toVar(); // toward the beach
    aside.assign(vec3(moved, curls));
    return vec3(flat.x.add(moved.x), swell.add(roller.main.z).add(swash).mul(near), flat.y.add(moved.y));
  })();

  // Where this water would be if it only went up and down. All patterns are read there, or they would not fit the moved mesh.
  const at = positionWorld.xz.sub(aside.xy).toVar();
  const coast = texture(maps.coast, coastUv(at)).toVar();
  const [still, distance, out] = [coast.x, coast.y, coast.zw];
  const exposure = exposureOf(out).toVar();
  const depth = still.add(positionWorld.y).toVar();

  // Taken once, out here: a texture that is read inside an If needs its derivatives handed to it.
  const [ddx, ddy] = [dFdx(at).toVar(), dFdy(at).toVar()];
  const pixel = abs(ddx.x.mul(ddy.y).sub(ddx.y.mul(ddy.x))).sqrt().toVar(); // meters of water under a pixel
  const foamMap = (place, size) => texture(maps.foam, place.div(size)).grad(ddx.div(size), ddy.div(size));

  const curl = property("vec2", "seaCurl");
  const surf = Fn(() => {
    const result = vec4(0).toVar();
    curl.assign(vec2(0));
    If(distance.greaterThan(-40).and(distance.lessThan(230)), () => {
      const { main, curl: thrown } = surfAt(sea, at, distance, still, exposure, aside.z);
      result.assign(main);
      curl.assign(thrown);
    });
    return result;
  })().toVar();

  // Gusts: large patches where the small waves are stronger or weaker. They break up the evenness of open water.
  const gust = noise(at.sub(wind.mul(time.mul(3))).div(260)).mul(0.55).add(noise(at.div(1130).add(9)).mul(0.5)).toVar();
  const windy = gust.mul(0.62).add(0.55).toVar();

  /** xy: slope. z: breaking crests. w: variance of the slopes that are too fine for a pixel. */
  const rough = Fn(() => {
    const sum = vec4(0).toVar();
    sea.layers.forEach(({ x: side, y: steep }, i) => {
      const { way, share } = wayAt(i, wind, distance, out);
      const strength = [smoothstep(0.1, 2.6, still), windy.mul(smoothstep(-0.1, 1.6, still).mul(0.6).add(0.4)), windy.mul(smoothstep(-0.1, 0.5, depth).mul(0.5).add(0.5))][i].mul(share).toVar();
      // Share of the layer that this pixel can still resolve. The rest becomes roughness instead of flicker.
      const seen = clamp(log(side.mul(0.4 / CYCLES.min).div(pixel)).div(Math.log(CYCLES.max / CYCLES.min)), 0, 1).toVar();
      sum.w.addAssign(strength.mul(steep).pow(2).mul(seen.oneMinus()));
      If(seen.greaterThan(0), () => {
        const wave = waveLayer(maps.waves, i, sea, at, way, { grad: [ddx, ddy] });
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
    // Where the throw grows faster than 1 m per meter, the surface has turned over and looks down.
    const n = normalize(vec3(slope.x.negate(), curl.y.oneMinus(), slope.y.negate())).toVar();
    // The far side of a wave is hidden by its crest. Bend normals that look away from the eye back towards it.
    n.addAssign(toEye.mul(max(0, float(0.06).sub(dot(n, toEye)))));
    return normalize(n);
  })().toVar();

  const foam = Fn(() => {
    const p = surf.x;
    const near = distance.div(sea.surf.z).toVar();
    const breaking = smoothstep(46, 24, near).mul(surf.y).mul(step(0, distance)).toVar();
    // White water tumbles down the front in lobes, and the lip frays before the rest of the wave breaks.
    const lobes = noise(at.div(1.3)).mul(0.6).add(noise(at.div(0.43)).mul(0.4)).sub(0.5).mul(0.07);
    const tumbled = p.add(lobes).toVar();
    const front = max(smoothstep(0.9, 0.965, tumbled).mul(step(FRONT, p)), exp(p.mul(-17))).mul(breaking);
    const lip = max(smoothstep(0.905, 0.955, tumbled).mul(step(FRONT, p)), exp(p.mul(-24))).mul(aside.z).mul(surf.y).mul(smoothstep(66, 48, near)).mul(smoothstep(0, 8, distance)).mul(0.95);
    // Heaps of foam where the front meets the flat water before it.
    const heaps = noise(at.div(2.3)).mul(0.6).add(noise(at.div(0.7)).mul(0.4)).toVar();
    const low = p.sub(FRONT).add(heaps.sub(0.5).mul(0.09)).toVar();
    const churn = smoothstep(-0.02, 0.02, low).mul(smoothstep(0.1, 0.045, low)).mul(smoothstep(0.25, 0.6, heaps)).mul(smoothstep(62, 42, near)).mul(surf.y).mul(step(0, distance)).mul(0.85);
    const trail = exp(p.mul(-2.6)).mul(breaking).mul(0.7);
    const wash = smoothstep(9, 0, distance.add(noise(at.div(3.1)).mul(3))).mul(exposure).mul(0.42);
    const rim = smoothstep(0.075, 0.012, depth).mul(exposure.mul(0.55).add(0.25)).mul(smoothstep(-26, -14, distance));
    const caps = smoothstep(sea.caps.x, sea.caps.y, rough.z).mul(smoothstep(sea.caps.z, sea.caps.z.add(0.5), gust)).mul(sea.caps.w);
    const coverage = max(max(max(front, lip), max(churn, trail)), max(max(wash, rim), caps)).toVar();

    // Close up, coverage cuts a pattern out of the net. Far away only its average is left.
    const seen = clamp(pixel.mul(1.64).oneMinus(), 0, 1).toVar();
    const result = coverage.mul(0.7).toVar();
    If(coverage.mul(seen).greaterThan(0.002), () => {
      const lace = foamMap(at.add(slope.mul(0.3)), 5.3).toVar();
      const rank = lace.r.mul(0.78).add(foamMap(at.add(11), 31).r.mul(0.22));
      const thick = clamp(rank.sub(coverage.oneMinus()).div(0.42), 0, 1).toVar();
      const net = thick.mul(float(2).sub(thick)).mul(lace.g.mul(0.5).add(0.62)).mul(smoothstep(0, 0.12, coverage));
      result.assign(mix(result, min(1, net), seen));
    });
    return result;
  })().toVar();

  // Fresnel, and how much light of each color survives the way down and up again.
  const mirrorShare = clamp(dot(normal, toEye), 0, 1).oneMinus().pow(5).mul(0.98).add(0.02).toVar();
  const slant = max(0.25, float(1).sub(toEye.y.mul(toEye.y).oneMinus().div(1.777)).sqrt()); // Snell: the ray gets steeper under water
  const left = exp(max(depth, 0).mul(1.7).div(slant).mul(ABSORB).negate()).toVar();

  // One alpha for three colors: let the real bottom through by the share of red, and paint the rest of green and blue on top.
  const through = left.x.mul(mirrorShare.oneMinus()).mul(foam.oneMinus());
  const glint = clamp(dot(reflect(sight, normal), sun), 0, 1).pow(180).mul(0.9); // keeps the sun visible on see-through water
  material.opacityNode = max(through.oneMinus(), glint).mul(smoothstep(0, 0.03, depth)).mul(step(-34, distance));

  // Reflections: the color found in the last picture, and how much of it is known. A property that `colorNode` fills: the
  // light of the sky is worked out in a context of its own, and what is first computed there is lost outside.
  const clear = mirrorShare.mul(foam.oneMinus()).toVar();
  const image = property("vec4", "seaImage");
  const findImage = Fn(() => {
    const result = vec4(0).toVar();
    If(clear.greaterThan(0.03), () => {
      const way = reflect(sight, normal).toVar();
      way.y.assign(max(0.01, way.y));
      // Nothing below the crests is reflected, or waves would reflect waves.
      const swell = sea.layers[0].x.mul(sea.layers[0].y).mul(RANGE.height / RMS_SLOPE).mul(smoothstep(0.1, 2.6, still));
      const surfs = sea.surf.x.mul(1.2).mul(smoothstep(230, 120, distance)).mul(exposure);
      result.assign(mirror.seen(positionWorld, normalize(way), rough.w.sqrt(), max(swell, surfs).add(0.12)));
    });
    return result;
  });

  material.colorNode = Fn(() => {
    image.assign(findImage());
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

  // Reflections take the place of the sky, and under a hanging crest there is no sky either.
  const underLip = mix(UNDER_LIP, vec3(1), smoothstep(-0.35, 0.05, reflect(sight, normal).y));
  material.envNode = pmremTexture(sky).mul(vec4(underLip.mul(image.w.mul(foam.oneMinus()).oneMinus()), 1));
  // It goes on top of the finished color, as it has its light and haze already. Alpha will scale it, so divide by alpha first.
  const reflected = vec4(mix(output.rgb, image.rgb, image.w.mul(clear).div(max(0.05, material.opacityNode)).min(1)), output.a);

  // Only for the switches of the demo.
  const bands = fract(distance.div(20)).mul(0.6).add(0.4);
  const distanceView = select(distance.greaterThan(0), vec3(0.1, 0.45, 0.8), vec3(0.8, 0.5, 0.2)).mul(bands);
  const picture = select(view.equal(1), distanceView, select(view.equal(2), vec3(foam), vec3(slope.mul(1.6).add(0.5), 0.5)));
  material.outputNode = select(view.equal(0), reflected, vec4(picture, 1));
  return { material, sea, setWind, view };
}
