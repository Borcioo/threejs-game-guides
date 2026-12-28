/** Foam seen from above, baked once: a net of bubbles with holes of several sizes. */
export const FOAM_SIZE = 512;

/** Distances to the nearest and second nearest of the points that lie one in each cell of a repeating grid. */
function worley(points, cells, u, v) {
  const [x, y] = [u * cells, v * cells];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  let [first, second] = [9, 9];
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const k = 2 * (((i + di + cells) % cells) + ((j + dj + cells) % cells) * cells);
      const d = Math.hypot(i + di + points[k] - x, j + dj + points[k + 1] - y);
      if (d < first) [first, second] = [d, first];
      else if (d < second) second = d;
    }
  }
  return [first, second];
}

/**
 * R: rank of each texel in the net, spread evenly over 0..1. To cover a share `s` of the water, draw foam where R > 1 - s.
 * G: single bubbles. B: lines of light for the bottom.
 */
export function bakeFoam(seed = 3) {
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const points = (cells) => Float32Array.from({ length: 2 * cells * cells }, next);
  const nets = [[6, 0.3], [15, 0.42], [37, 0.28]].map(([cells, share]) => ({ cells, share, points: points(cells) }));
  const [bubbles, light] = [points(90), points(9)];
  const count = FOAM_SIZE ** 2;
  const net = new Float32Array(count);
  const out = new Uint8Array(4 * count).fill(255);
  for (let j = 0, k = 0; j < FOAM_SIZE; j++) {
    for (let i = 0; i < FOAM_SIZE; i++, k++) {
      const [u, v] = [i / FOAM_SIZE, j / FOAM_SIZE];
      // Bend the lookup, or the holes would have straight sides.
      const wave = (a, b, c) => Math.sin(2 * Math.PI * (a * u + b * v) + c);
      const bu = (u + 0.012 * wave(3, 5, 1) + 0.006 * wave(-9, 7, 2) + 0.003 * wave(17, 13, 4) + 1) % 1;
      const bv = (v + 0.012 * wave(-4, 3, 3) + 0.006 * wave(8, 11, 5) + 0.003 * wave(15, -19, 6) + 1) % 1;
      for (const { cells, share, points } of nets) {
        const [first, second] = worley(points, cells, bu, bv);
        net[k] += share * (1 - Math.min(1, second - first)); // bright along the borders between cells
      }
      const [first, second] = worley(light, 9, bu, bv);
      out[4 * k + 1] = 255 * (1 - Math.min(1, worley(bubbles, 90, u, v)[0]));
      out[4 * k + 2] = 255 * (1 - Math.min(1, second - first)) ** 5;
    }
  }
  // Replace each value by its rank. That is what turns "coverage" into a number you can trust.
  const sorted = Float32Array.from(net).sort();
  const STEPS = 1024;
  const quantiles = Float32Array.from({ length: STEPS }, (_, n) => sorted[Math.floor((n * count) / STEPS)]);
  for (let k = 0; k < count; k++) {
    let [low, high] = [0, STEPS - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (quantiles[middle] <= net[k]) low = middle;
      else high = middle - 1;
    }
    out[4 * k] = (255 * low) / (STEPS - 1);
  }
  return out;
}
