/** The world that is shown: heights on a grid, places and a route. In a game all of this exists already. Lengths are meters. */

/** Half the side of the map, and how many heights there are along it. */
export const HALF = 6400;
export const COUNT = 1025;
export const CELL = (2 * HALF) / (COUNT - 1);

export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const mix = (a, b, share) => a + (b - a) * share;
export const smooth = (from, to, v) => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
export function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
function ridges(x, z) {
  let [sum, share, last] = [0, 0.5, 1];
  for (let i = 0; i < 6; i++) {
    const ridge = (1 - Math.abs(2 * noise(x + 17 * i, z - 9 * i) - 1)) ** 2;
    sum += share * ridge * last;
    [last, share] = [ridge, share * 0.52];
    [x, z] = [2.03 * (0.8 * x - 0.6 * z), 2.03 * (0.6 * x + 0.8 * z)];
  }
  return sum;
}
/** Above the sea, which lies at 0. */
function shapeAt(x, z) {
  const bay = 1500 * noise(x / 2600 + 7.3, z / 2600 + 1.9) + 500 * noise(x / 800, z / 800 + 9);
  const inland = 5900 - Math.hypot(0.95 * x, 1.18 * z) - bay;
  if (inland < 0) return Math.max(-90, 0.14 * inland);
  const beach = 0.02 * inland + 26 * smooth(0, 500, inland);
  const hills = smooth(100, 1500, inland) * (60 * noise(x / 900 + 3, z / 900) + 16 * noise(x / 260, z / 260 + 5));
  const range = smooth(2300, 300, Math.abs(z + 1150 + 0.35 * x)) * smooth(300, 2100, inland);
  const cone = Math.max(0, 1 - Math.hypot(x - 2350, z - 1500) / 1350);
  const crater = 520 * cone ** 1.7 - 330 * smooth(0.8, 1, cone);
  // Crests across the wind, each bent in its own way.
  const wave = (((x + 0.35 * z) / 360 + 0.9 * noise(x / 420, z / 420)) % 1 + 1) % 1;
  const dunes = smooth(1250, 500, Math.hypot(x + 250, 0.9 * (z - 2350))) * 15 * (wave < 0.72 ? smooth(0, 0.72, wave) : smooth(1, 0.72, wave)) * (0.5 + noise(x / 330 + 2, z / 330));
  return beach + hills + range * 760 * ridges(x / 2300 + 4.4, z / 2300 + 2.1) + crater + dunes;
}
export function makeHeights() {
  const heights = new Float32Array(COUNT * COUNT);
  for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) heights[j * COUNT + i] = shapeAt(i * CELL - HALF, j * CELL - HALF);
  return heights;
}

/** The height at any place, between those of the grid. */
export const reader = (heights) => (x, z) => {
  const [u, v] = [clamp((x + HALF) / CELL, 0, COUNT - 1.001), clamp((z + HALF) / CELL, 0, COUNT - 1.001)];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const k = j * COUNT + i;
  return mix(mix(heights[k], heights[k + 1], u - i), mix(heights[k + COUNT], heights[k + COUNT + 1], u - i), v - j);
};

/** `away`: from how far one looks at it, meters. */
export const PLACES = [
  { id: "harbor", name: "Harbor", at: [-3250, 1450], away: 3000, yaw: -0.5 },
  { id: "pass", name: "High pass", at: [-500, -900], away: 3600, yaw: 0.35 },
  { id: "crater", name: "Crater", at: [2350, 1500], away: 3900, yaw: 0.55 },
  { id: "camp", name: "North camp", at: [900, -2900], away: 3800, yaw: -0.3, pitch: 1 },
  { id: "dunes", name: "Dune field", at: [-300, 2300], away: 3000, yaw: 0.1 },
];
/** Points that the route goes through. */
export const ROUTE = [[-3200, 1400], [-2500, 700], [-1900, 100], [-1250, -350], [-600, -850], [-150, -1500], [250, -2250], [900, -2850], [1700, -2300], [2050, -1500], [1750, -500], [1500, 400], [1000, 1300], [300, 1900], [-400, 2300], [-1300, 2100], [-2200, 1800]];
