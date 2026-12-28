/** Low clouds that one can look down on and drive through. Worked out in one step for each pixel, not marched through. */
import * as THREE from "three/webgpu";
import { abs, clamp, exp, float, Fn, If, length, max, min, mix, select, smoothstep, uniform, vec3 } from "three/tsl";
import { creases, noise } from "./noise.js";

export const DECK_AT = { foot: 120, top: 235 };
export const DECK = {
  /** 0 is none, 0.5 a morning with gaps, 0.7 a closed cover. */
  amount: uniform(0),
  drift: uniform(new THREE.Vector2()),
  toSun: uniform(new THREE.Vector3(0, 1, 0)),
  lit: uniform(new THREE.Color()),
  shade: uniform(new THREE.Color()),
};
/** Share of the light lost per meter inside. */
const THICK = 0.012;
/** Where they are: two sizes of noise, meters, and from where on it is cloud. */
const COVER = { wide: 2600, small: 850, share: 0.65, from: 0.92, to: 1.1 };
/** Heaps on their top: width in meters, and share of `HEAPED` meters that each size has. */
const HEAPS = [[430, 0.45], [170, 0.3], [70, 0.17], [30, 0.08]];
const HEAPED = 110;
/** They fade out over so many meters above and below their top. */
const FADES = 35;
/** Side of a pixel at a distance of one meter. */
const PIXEL = 0.0012;

/** What is left of a pattern `size` meters wide in a pixel of this length. The rest is its average, or the distance would flicker. */
const resolved = (size, pixel) => smoothstep(0.12, 0.5, pixel.div(size)).oneMinus();

const coverAt = (at, pixel, torn = float(0)) => {
  const layer = (size) => mix(0.5, noise(at.div(size)), resolved(size, pixel));
  return smoothstep(COVER.from, COVER.to, layer(COVER.wide).mul(COVER.share).add(layer(COVER.small).mul(1 - COVER.share)).add(DECK.amount).add(torn));
};
const heapAt = Fn(([at, pixel]) =>
  HEAPS.map(([size, share], i) => mix(0.5, i === 0 ? noise(at.div(size)) : creases(at, 1 / size, i * 0.7).oneMinus(), resolved(size, pixel)).mul(share)).reduce((sum, other) => sum.add(other)),
);

/** What of the low clouds lies on `way`, from the eye to what is drawn: x how lit, y how much they cover, z at which share of the way they begin. */
export const deckAlong = Fn(([eye, way]) => {
  const { foot, top } = DECK_AT;
  const seen = vec3(0).toVar();
  const from = eye.y;
  const to = from.add(way.y).toVar();
  If(DECK.amount.greaterThan(0).and(min(from, to).lessThan(top + HEAPED / 2 + FADES)).and(max(from, to).greaterThan(foot)), () => {
    const isLevel = abs(way.y).lessThan(0.01);
    const fall = select(isLevel, float(0.01), way.y.negate()).toVar();
    const distance = length(way).toVar();
    const start = eye.xz.add(DECK.drift).toVar();
    const reaches = (height) => clamp(from.sub(height).div(fall), 0, 1); // share of the way at which it is at this height

    // Where the sight meets the flat top, and then once more where it meets the heap that stands there.
    const surface = clamp(from, foot, top).toVar();
    const share = reaches(surface).toVar();
    const near = distance.mul(share).toVar();
    const pixel = near.mul(PIXEL).mul(near.div(max(abs(from.sub(surface)), 8)).add(1)).toVar();
    const heap = heapAt(start.add(way.xz.mul(share)), pixel).toVar();
    const isAbove = smoothstep(top - 30, top + 30, from);
    share.assign(reaches(clamp(from, foot, mix(top, heap.sub(0.5).mul(HEAPED).add(top), isAbove))));
    const at = start.add(way.xz.mul(share)).toVar();
    heap.assign(heapAt(at, pixel));
    const cover = coverAt(at, pixel, heap.sub(0.5).mul(0.22)).toVar(); // heaps tear the border

    // Meters of the way that lie inside. The density falls off softly at the top, so its integral has a closed form.
    const high = heap.sub(0.5).mul(HEAPED).add(top - foot).mul(cover).add(foot).toVar();
    const ends = high.add(FADES).toVar();
    const below = (height) => {
      const h = clamp(height, foot, ends);
      return h.sub(max(h.sub(high).add(FADES), 0).pow(2).div(4 * FADES));
    };
    const inside = abs(below(from).sub(below(to))).div(abs(fall));
    const level = select(from.greaterThan(foot), clamp(ends.sub(from).div(2 * FADES), 0, 1), 0);
    const path = distance.mul(select(isLevel, level, min(inside, 1)));
    const covered = exp(path.mul(cover).mul(-THICK)).oneMinus();

    // From above, heaps are lit where they stand higher than what lies towards the sun. From below, thick parts are dark.
    const before = heapAt(at.add(DECK.toSun.xz.mul(70)), pixel);
    const bright = clamp(heap.sub(before).mul(1.25).add(heap.mul(0.35)).add(0.62), 0, 1);
    const belly = clamp(heap.sub(0.5).mul(0.9).sub(cover.mul(0.45)).add(0.7), 0, 1);
    seen.assign(vec3(mix(belly, bright, surface.sub(foot).div(top - foot)), covered, share));
  });
  return seen;
});

/** Share of the sun that gets through them to a place. */
export const sunThroughDeck = Fn(([place]) => {
  const { foot, top } = DECK_AT;
  const through = float(1).toVar();
  If(DECK.amount.greaterThan(0).and(place.y.lessThan(top)), () => {
    const middle = max(float((foot + top) / 2).sub(place.y), 0);
    const at = place.xz.add(DECK.drift).add(DECK.toSun.xz.div(max(DECK.toSun.y, 0.1)).mul(middle));
    through.assign(coverAt(at, float(0)).mul(float(top).sub(max(place.y, foot)).div(top - foot)).mul(0.8).oneMinus());
  });
  return through;
});
