/** The bare land, and small tools that the river and the road share. All lengths are meters. */

/** Half the side of the land, the side of its cells, and how many corners it has along a side. */
export const HALF = 800;
export const CELL = 2.5;
export const COUNT = (2 * HALF) / CELL + 1;
/** The sea lies at 0. A river ends this far out in it. */
export const MOUTH = 640;

export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const mix = (a, b, share) => a + (b - a) * share;
/** From 0 to 1 as `v` goes from `from` to `to`, which may be the smaller one. */
export const smooth = (from, to, v) => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
export const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** One random number from 0 to 1 for a pair of whole numbers. */
export function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
function ridges(x, z) {
  let [sum, share, last] = [0, 0.5, 1];
  for (let i = 0; i < 5; i++) {
    const ridge = (1 - Math.abs(2 * valueNoise(x + 17 * i, z - 9 * i) - 1)) ** 2;
    sum += share * ridge * last;
    [last, share] = [ridge, share * 0.5];
    [x, z] = [2.03 * (0.8 * x - 0.6 * z), 2.03 * (0.6 * x + 0.8 * z)];
  }
  return sum;
}

/** Heights at all corners, x by x for each z: mountains at the back, a plain between hills, the sea in front. */
export function bareLand(seed) {
  const heights = new Float32Array(COUNT * COUNT);
  const [ox, oz] = [hash(seed, 1) * 90, hash(seed, 2) * 90];
  for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) {
    const [x, z] = [i * CELL - HALF, j * CELL - HALF];
    const coast = MOUTH - 70 + 90 * (valueNoise(x / 260 + ox, 3.3) - 0.5) + 24 * (valueNoise(x / 60 + ox, 8.1) - 0.5);
    const inland = coast - z;
    const plain = inland < 0 ? 0.07 * inland : 1.6 * smooth(0, 40, inland) + 0.009 * inland;
    const low = smooth(30, 260, inland) * (6 * valueNoise(x / 210 + ox, z / 210 + oz) + 2 * valueNoise(x / 70 + oz, z / 70 + ox) - 3);
    const shape = ridges(x / 560 + ox, z / 560 + oz);
    const mountains = smooth(-230, -760, z + 150 * (valueNoise(x / 300 + oz, 1.7) - 0.5)) * (50 + 190 * shape);
    const side = Math.abs(x + 0.25 * z + 60) + 160 * (valueNoise(x / 190 + oz, z / 190) - 0.5);
    const hills = smooth(80, 330, inland) * smooth(230, 620, side) * (12 + 90 * shape);
    // No hollow behind the coast lies below the sea.
    heights[j * COUNT + i] = inland < 40 ? plain + low + hills : Math.max(1.8, plain + low + hills + mountains);
  }
  return heights;
}

/** Reads a value between the corners of the grid. */
export const reader = (values) => (x, z) => {
  const [u, v] = [clamp((x + HALF) / CELL, 0, COUNT - 1.001), clamp((z + HALF) / CELL, 0, COUNT - 1.001)];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const k = j * COUNT + i;
  return mix(mix(values[k], values[k + 1], u - i), mix(values[k + COUNT], values[k + COUNT + 1], u - i), v - j);
};

/** Meters along a line at each of its points. */
export function lengths(line) {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + far(line[i - 1], line[i]));
  return along;
}
/** The same line with its points evenly apart. Whatever else a point holds is mixed as well. */
export function evenly(line, step) {
  const along = lengths(line);
  const count = Math.max(1, Math.round(along.at(-1) / step));
  let k = 1;
  return Array.from({ length: count + 1 }, (_, i) => {
    const at = (along.at(-1) * i) / count;
    while (k < line.length - 1 && along[k] < at) k++;
    const share = (at - along[k - 1]) / (along[k] - along[k - 1] || 1);
    return line[k].map((value, n) => mix(line[k - 1][n], value, share));
  });
}
/** Means over `reach` points to both sides, fewer near the ends. */
export function evened(values, reach) {
  const sums = [0];
  for (const value of values) sums.push(sums.at(-1) + value);
  return values.map((_, i) => {
    const near = Math.min(i, values.length - 1 - i, Math.round(reach));
    return (sums[i + near + 1] - sums[i - near]) / (2 * near + 1);
  });
}
/** 1 / radius of the bend at each point, positive to the one side and negative to the other. */
export function bendsOf(line, reach = 1) {
  return line.map((b, i) => {
    const near = Math.min(reach, i, line.length - 1 - i);
    if (near === 0) return 0;
    const [a, c] = [line[i - near], line[i + near]];
    const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    return (2 * Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / (Math.hypot(ux, uz) + Math.hypot(vx, vz) || 1);
  });
}

/** A heap that gives back the item with the least cost. */
export class Queue {
  costs = [];
  items = [];
  get size() {
    return this.items.length;
  }
  put(cost, item) {
    let i = this.items.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.costs[up] <= cost) break;
      [this.costs[i], this.items[i]] = [this.costs[up], this.items[up]];
      i = up;
    }
    [this.costs[i], this.items[i]] = [cost, item];
  }
  take() {
    const first = this.items[0];
    const [cost, item] = [this.costs.pop(), this.items.pop()];
    const count = this.items.length;
    if (count === 0) return first;
    let i = 0;
    for (;;) {
      let down = 2 * i + 1;
      if (down >= count) break;
      if (down + 1 < count && this.costs[down + 1] < this.costs[down]) down++;
      if (this.costs[down] >= cost) break;
      [this.costs[i], this.items[i]] = [this.costs[down], this.items[down]];
      i = down;
    }
    [this.costs[i], this.items[i]] = [cost, item];
    return first;
  }
}
