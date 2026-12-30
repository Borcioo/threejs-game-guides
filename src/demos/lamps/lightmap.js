/** Light of lamps that never move, worked out once and kept as a picture of the ground from above. */
import * as THREE from "three/webgpu";

/** Half the side of the lit square, meters, and the pixels along it: one for each 31 cm. */
export const HALF = 80;
const SIZE = 512;
const PIXEL = (2 * HALF) / SIZE;
/** The brightest light that the map can hold. */
export const FULL = 6;

/** As the light of a point falls on level ground `away` from its foot, at this height. The end is that of three.js, so that both look alike. */
const falls = (away, high, reach) => {
  const far = Math.hypot(away, high);
  return (high ** 3 / far ** 3) * Math.max(0, 1 - (far / reach) ** 4) ** 2;
};

/** Whether a house stands between two points on the ground. `boxes`: middle, half sizes and turn. */
function isShaded(x0, z0, x1, z1, boxes) {
  for (const { x, z, wide, deep, cos, sin } of boxes) {
    // In the axes of the house it is a box against a line.
    const [a, b] = [(x0 - x) * cos - (z0 - z) * sin, (x0 - x) * sin + (z0 - z) * cos];
    const [c, d] = [(x1 - x) * cos - (z1 - z) * sin - a, (x1 - x) * sin + (z1 - z) * cos - b];
    let [from, to] = [0, 1];
    for (const [start, way, half] of [[a, c, wide], [b, d, deep]]) {
      if (Math.abs(way) < 1e-6) {
        if (Math.abs(start) > half) to = -1;
        continue;
      }
      const [s, t] = [(-half - start) / way, (half - start) / way];
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    if (from < to) return true;
  }
  return false;
}

/** Lamps: `{ x, z, high, reach, color, power }`. Gives a texture whose colors are roots of the light, or the faint edges would show steps. */
export function makeLightMap(lamps, houses) {
  const sum = new Float32Array(3 * SIZE * SIZE);
  for (const { x, z, high, reach, color, power } of lamps) {
    const near = houses.filter((house) => Math.hypot(house.x - x, house.z - z) < reach + 6);
    const [column, row, pixels] = [(x + HALF) / PIXEL - 0.5, (z + HALF) / PIXEL - 0.5, reach / PIXEL];
    for (let j = Math.max(0, Math.ceil(row - pixels)); j <= Math.min(SIZE - 1, row + pixels); j++) for (let i = Math.max(0, Math.ceil(column - pixels)); i <= Math.min(SIZE - 1, column + pixels); i++) {
      const light = power * falls(Math.hypot(i - column, j - row) * PIXEL, high, reach);
      if (light < 0.002 || isShaded(x, z, (i + 0.5) * PIXEL - HALF, (j + 0.5) * PIXEL - HALF, near)) continue;
      const k = 3 * (j * SIZE + i);
      sum[k] += light * color.r;
      sum[k + 1] += light * color.g;
      sum[k + 2] += light * color.b;
    }
  }
  const data = new Uint8Array(4 * SIZE * SIZE);
  for (let k = 0; k < SIZE * SIZE; k++) for (let n = 0; n < 3; n++) data[4 * k + n] = 255 * Math.sqrt(Math.min(1, sum[3 * k + n] / FULL));
  return Object.assign(new THREE.DataTexture(data, SIZE, SIZE), { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
}
