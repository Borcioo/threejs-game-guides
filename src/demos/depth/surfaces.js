/**
 * Bakes the demo's surfaces from nothing: a height for each pixel, and from it everything else.
 * Two pictures each: color with the height in alpha, and normal x, y, roughness, ambient occlusion.
 */
export const SIZE = 1024;

/** `tile` is how many meters the picture covers, `relief` how many lie between black and white in the height. */
export const SURFACES = {
  stones: { tile: 3, relief: 0.17 },
  mud: { tile: 2.6, relief: 0.09 },
  rock: { tile: 4, relief: 0.34 },
};

// ---------------------------------------------------------------- noise that wraps

const wrap = (i, n) => ((i % n) + n) % n;
/** A number from 0 to 1 for a cell. */
function hash(i, j, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
const clamp = (v, from = 0, to = 1) => Math.min(to, Math.max(from, v));
const smooth = (from, to, v) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
/** Value noise with `n` cells along the picture. */
function noise(u, v, n, seed) {
  const [x, y] = [u * n, v * n];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  const [i0, j0, i1, j1] = [wrap(i, n), wrap(j, n), wrap(i + 1, n), wrap(j + 1, n)];
  return mix(mix(hash(i0, j0, seed), hash(i1, j0, seed), a), mix(hash(i0, j1, seed), hash(i1, j1, seed), a), b);
}
function layered(u, v, n, seed, octaves = 4) {
  let [sum, share, all] = [0, 1, 0];
  for (let k = 0; k < octaves; k++) {
    sum += share * noise(u, v, n << k, seed + k);
    all += share;
    share /= 2;
  }
  return sum / all;
}

// ---------------------------------------------------------------- the three surfaces: height, color, roughness of a place

const SAND = [201, 165, 118];
const STONES = [[152, 124, 98], [174, 148, 118], [128, 116, 106], [150, 110, 86], [138, 130, 120]];

/** Makes `make(some)` once for each of `n` x `n` cells, and hands out the one of a cell: `some(k)` are its random numbers. */
function cellsOf(n, seed, make) {
  const cells = Array.from({ length: n * n }, (_, c) => make((k) => hash(c % n, Math.floor(c / n), seed + 31 * k)));
  return (i, j) => cells[wrap(j, n) * n + wrap(i, n)];
}

/** One size of stones, `n` along the picture. Gives a function that returns the height over the sand, and which stone it is. */
function stonesOf(n, seed, share, tall) {
  const stones = cellsOf(n, seed, (some) => ({
    isThere: some(0) <= share,
    x: 0.3 + 0.4 * some(1),
    y: 0.3 + 0.4 * some(2),
    cos: Math.cos(some(3) * Math.PI),
    sin: Math.sin(some(3) * Math.PI),
    long: mix(0.42, 0.6, some(4)),
    wide: mix(0.32, 0.46, some(5)),
    // A face that slopes its own way.
    slope: [0.5 * (some(6) - 0.5), 0.5 * (some(7) - 0.5)],
    tall: tall * mix(0.6, 1, some(8)),
    id: some(9),
  }));
  return (u, v) => {
    const [x, y] = [u * n, v * n];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const uneven = 0.16 * (noise(u, v, n * 3, seed + 7) - 0.5);
    let [height, id] = [0, -1];
    for (let q = -1; q <= 1; q++) {
      for (let p = -1; p <= 1; p++) {
        const stone = stones(i + p, j + q);
        if (!stone.isThere) continue;
        const [dx, dy] = [i + p + stone.x - x, j + q + stone.y - y];
        const [a, b] = [dx * stone.cos + dy * stone.sin, dy * stone.cos - dx * stone.sin];
        const [e, f] = [Math.abs(a) / stone.long, Math.abs(b) / stone.wide];
        if (e > 1.1 || f > 1.1) continue;
        // Between an ellipse and a box: broken stone, not eggs.
        const from = (e ** 2.6 + f ** 2.6) ** (1 / 2.6) + uneven;
        if (from >= 1) continue;
        const own = stone.tall * (1 + a * stone.slope[0] + b * stone.slope[1]) * (1 - Math.max(0, from) ** 4) ** 0.6;
        if (own > height) [height, id] = [own, stone.id];
      }
    }
    return { height, id };
  };
}
const STONE_SIZES = [stonesOf(6, 11, 0.8, 0.86), stonesOf(13, 23, 0.75, 0.42), stonesOf(34, 37, 0.6, 0.17)];

/** Plates between cracks. Gives a function that returns how far the nearest crack is, in cells, and which plate it is. */
function platesOf(n, seed) {
  const middles = cellsOf(n, seed, (some) => ({ x: 0.12 + 0.76 * some(0), y: 0.12 + 0.76 * some(1), id: some(2) }));
  return (u, v) => {
    const [x, y] = [u * n + 0.35 * (noise(u, v, n * 2, seed + 5) - 0.5), v * n + 0.35 * (noise(u, v, n * 2, seed + 6) - 0.5)];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let [least, mx, my, id] = [Infinity, 0, 0, 0];
    for (let q = -1; q <= 1; q++) {
      for (let p = -1; p <= 1; p++) {
        const middle = middles(i + p, j + q);
        const [dx, dy] = [i + p + middle.x - x, j + q + middle.y - y];
        if (dx * dx + dy * dy < least) [least, mx, my, id] = [dx * dx + dy * dy, dx, dy, middle.id];
      }
    }
    // The crack runs halfway between two middles.
    let edge = Infinity;
    for (let q = -2; q <= 2; q++) {
      for (let p = -2; p <= 2; p++) {
        const middle = middles(i + p, j + q);
        const [dx, dy] = [i + p + middle.x - x, j + q + middle.y - y];
        const [ex, ey] = [dx - mx, dy - my];
        const long = Math.sqrt(ex * ex + ey * ey);
        if (long > 1e-6) edge = Math.min(edge, ((mx + dx) * ex + (my + dy) * ey) / (2 * long));
      }
    }
    return { edge, id };
  };
}
const [PLATES, FINE_CRACKS] = [platesOf(7, 51), platesOf(19, 61)];

const PLACES = {
  stones(u, v) {
    const sand = 0.05 + 0.13 * layered(u, v, 5, 1);
    const sizes = STONE_SIZES.map((stones) => stones(u, v));
    const most = sizes.reduce((a, b) => (b.height > a.height ? b : a));
    const grain = layered(u, v, 48, 41, 3) - 0.5;
    // Stones stick in the sand, so sand covers their feet.
    const height = Math.max(sand, most.height + 0.045 * grain);
    const out = smooth(0, 0.03, most.height - sand);
    const stone = STONES[Math.floor(clamp(most.id, 0, 0.999) * STONES.length)];
    const light = 1 + 0.5 * grain * out + 0.24 * (noise(u, v, 256, 43) - 0.5) + 0.14 * ((most.id * 7) % 1) * out;
    return { height, color: SAND.map((c, k) => mix(c, stone[k], out) * light), rough: mix(0.97, 0.8, out) };
  },

  mud(u, v) {
    const [plate, fine] = [PLATES(u, v), FINE_CRACKS(u, v)];
    const grain = layered(u, v, 24, 71, 4) - 0.5;
    const up = smooth(0.015, 0.14, plate.edge);
    // Drying plates curl: their rims stand higher than their middles.
    const curl = 0.24 * (1 - smooth(0.05, 0.42, plate.edge));
    const small = 0.13 * (1 - smooth(0, 0.07, fine.edge));
    const height = up * (0.66 + curl + 0.08 * plate.id - small + 0.09 * grain) + 0.04 * (1 + grain);
    const light = 1 + 0.09 * (plate.id - 0.5) + 0.25 * grain + 0.1 * (noise(u, v, 256, 73) - 0.5);
    return { height, color: [204, 179, 143].map((c, k) => mix([142, 112, 82][k], c, up) * light), rough: 0.95 };
  },

  rock(u, v) {
    // Layers of rock, each broken into blocks that stand out by different amounts.
    const down = v + 0.028 * (layered(u, v, 3, 81, 3) - 0.5) + 0.006 * (noise(u, v, 24, 85) - 0.5);
    const height01 = wrap(down * 1000, 1000) / 1000;
    let row = 0;
    while (row < ROWS.length - 2 && ROWS[row + 1] <= height01) row++;
    const [bottom, top] = [ROWS[row], ROWS[row + 1]];
    const n = 2 + Math.floor(4 * hash(row, 0, 87));
    const along = (u + hash(row, 1, 87) + 0.02 * (noise(u, v, 12, 89) - 0.5)) * n;
    const block = Math.floor(along);
    const joint = (k) => k + 0.6 * (hash(wrap(k, n), row, 91) - 0.5);
    const own = along < joint(block) ? block - 1 : along >= joint(block + 1) ? block + 1 : block;
    const side = Math.min(along - joint(own), joint(own + 1) - along) / n;
    const edge = Math.min(side * 1.4, height01 - bottom, top - height01);
    const id = hash(wrap(own, n), row, 93);
    const grain = layered(u, v, 10, 95, 5) - 0.5;
    const streaks = noise(u, down, 128, 97) - 0.5;
    const height = smooth(-0.002, 0.02, edge) ** 0.7 * (0.34 + 0.42 * id + 0.2 * hash(row, 2, 87)) + 0.24 * grain + 0.13;
    const warm = hash(row, 3, 87);
    const light = 0.86 + 0.24 * hash(row, 4, 87) + 0.12 * (id - 0.5) + 0.5 * grain + 0.1 * streaks + 0.12 * (noise(u, v, 256, 99) - 0.5);
    return { height, color: [mix(186, 172, warm), mix(134, 104, warm), mix(92, 70, warm)].map((c) => c * light), rough: 0.88 };
  },
};
/** Where the layers of rock begin, as shares of the picture. */
const ROWS = (() => {
  const thick = Array.from({ length: 13 }, (_, k) => 0.35 + 1.5 * hash(k, 5, 101) ** 2);
  const all = thick.reduce((a, b) => a + b);
  const from = [0];
  for (const t of thick) from.push(from.at(-1) + t / all);
  return from;
})();

// ---------------------------------------------------------------- from heights to pictures

/** Mean over a square around each pixel, across the edges of the picture. */
function blurred(from, reach) {
  let now = from;
  for (const [step, line] of [[1, SIZE], [SIZE, 1]]) {
    const next = new Float32Array(now.length);
    for (let k = 0; k < SIZE; k++) {
      const at = (i) => k * line + wrap(i, SIZE) * step;
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += now[at(i)];
      for (let i = 0; i < SIZE; i++) {
        next[at(i)] = sum / (2 * reach + 1);
        sum += now[at(i + reach + 1)] - now[at(i - reach)];
      }
    }
    now = next;
  }
  return now;
}

export function bakeSurface(name) {
  const { tile, relief } = SURFACES[name];
  const count = SIZE * SIZE;
  const [raw, colors, details] = [new Float32Array(count), new Uint8Array(4 * count), new Uint8Array(4 * count)];
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const [k, { height, color, rough }] = [j * SIZE + i, PLACES[name]((i + 0.5) / SIZE, (j + 0.5) / SIZE)];
      raw[k] = height;
      colors.set(color.map((c) => clamp(c, 0, 255)), 4 * k);
      details[4 * k + 2] = 255 * rough;
    }
  }
  // A step of one pixel is a cliff that no march can hit well, so soften the heights a little. Then use the whole range of a byte.
  const heights = blurred(raw, 1);
  let [least, most] = [Infinity, -Infinity];
  for (const h of heights) [least, most] = [Math.min(least, h), Math.max(most, h)];
  for (let k = 0; k < count; k++) heights[k] = (heights[k] - least) / (most - least);

  const [close, wide] = [blurred(heights, 7), blurred(heights, 28)];
  const slope = (relief * SIZE) / (2 * tile);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const k = j * SIZE + i;
      const x = slope * (heights[j * SIZE + wrap(i - 1, SIZE)] - heights[j * SIZE + wrap(i + 1, SIZE)]);
      const y = slope * (heights[wrap(j - 1, SIZE) * SIZE + i] - heights[wrap(j + 1, SIZE) * SIZE + i]);
      const long = Math.hypot(x, y, 1);
      details[4 * k] = 127.5 * (x / long + 1);
      details[4 * k + 1] = 127.5 * (y / long + 1);
      // What lies lower than its surroundings sees less of the sky.
      const hidden = 1.5 * Math.max(0, close[k] - heights[k]) + 0.9 * Math.max(0, wide[k] - heights[k]);
      details[4 * k + 3] = 255 / (1 + 2.2 * hidden);
      colors[4 * k + 3] = 255 * heights[k];
    }
  }
  return { name, colors, details };
}
