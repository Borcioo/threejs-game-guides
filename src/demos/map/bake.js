/** Works the light out once, so that a picture only has to look it up. Runs in a worker. */
import { CELL, clamp, COUNT, HALF, mix, noise, smooth } from "./island.js";

/** Where the sun stands: to the west, half high, as on most maps. */
export const TO_SUN = [-0.62, 0.52, -0.38];
/** Slopes up to this steep are kept, height for each meter along. */
export const STEEPEST = 3;

/**
 * What lies in the shadow of a mountain. Goes over the grid once, away from the sun, and takes along how high the shadow still reaches:
 * no ray has to be followed. Gives 0 in the shadow to 1 in the sun.
 */
export function shadows(heights, raised) {
  const [x, y, z] = TO_SUN;
  const lit = new Float32Array(heights.length).fill(1);
  const reaches = new Float32Array(heights.length).fill(-Infinity);
  // Rows are gone through in the direction in which the light moves most. It comes from the west, so from the first column on.
  const aside = z / Math.abs(x);
  const drop = (y / Math.abs(x)) * CELL;
  for (let i = 1; i < COUNT; i++) for (let j = 0; j < COUNT; j++) {
    const from = clamp(j + aside, 0, COUNT - 1.001);
    const [low, share] = [Math.floor(from), from % 1];
    const [a, b] = [low * COUNT + i - 1, (low + 1) * COUNT + i - 1];
    const top = mix(Math.max(reaches[a], raised * heights[a]), Math.max(reaches[b], raised * heights[b]), share) - drop;
    const k = j * COUNT + i;
    reaches[k] = top;
    lit[k] = 1 - smooth(0, 26, top - raised * Math.max(0, heights[k]));
  }
  return lit;
}

/** Means over a square of `reach` cells to each side. Its cost does not grow with `reach`. */
function blurred(values, reach) {
  const once = (from, step, across) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < COUNT; line++) {
      const at = (n) => line * across + clamp(n, 0, COUNT - 1) * step;
      let sum = 0;
      for (let n = -reach; n <= reach; n++) sum += from[at(n)];
      for (let n = 0; n < COUNT; n++) {
        to[at(n)] = sum / (2 * reach + 1);
        sum += from[at(n + reach + 1)] - from[at(n - reach)];
      }
    }
    return to;
  };
  return once(once(values, 1, COUNT), COUNT, 1);
}

/** Slope along x and z, sun and sky, one byte each. Slopes are those of the true heights, so they fit however high the land is drawn. */
export function bakeLight(heights, raised) {
  // Softened by a cell, or the edge of a shadow shows the grid.
  const lit = blurred(shadows(heights, raised), 1);
  const [near, wide] = [blurred(heights, 6), blurred(heights, 30)];
  const light = new Uint8Array(4 * heights.length);
  // Flat ground gets most of the 256 steps.
  const packed = (slope) => 127.5 + 127.5 * Math.sign(slope) * Math.sqrt(Math.min(1, Math.abs(slope) / STEEPEST));
  const at = (i, j) => Math.max(0, heights[clamp(j, 0, COUNT - 1) * COUNT + clamp(i, 0, COUNT - 1)]);
  for (let j = 0, k = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++, k++) {
    // Lower than what is around it: less of the sky reaches it.
    const hollow = raised * (0.6 * Math.max(0, near[k] - heights[k]) / (6 * CELL) + 0.9 * Math.max(0, wide[k] - heights[k]) / (30 * CELL));
    light.set([packed((at(i + 1, j) - at(i - 1, j)) / (2 * CELL)), packed((at(i, j + 1) - at(i, j - 1)) / (2 * CELL)), 255 * lit[k], 255 * (heights[k] < 0 ? 1 : 1 - clamp(hollow, 0, 0.75))], 4 * k);
  }
  return light;
}

const COLORS = { deep: [22, 74, 102], shallow: [92, 173, 172], beach: [226, 204, 160], plain: [206, 168, 112], green: [131, 136, 76], rock: [139, 102, 78], summit: [196, 178, 160] };
/** The colors of the land, sRGB. */
export function paint(heights) {
  const color = new Uint8Array(4 * heights.length);
  for (let j = 0, k = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++, k++) {
    const [x, z, h] = [i * CELL - HALF, j * CELL - HALF, heights[k]];
    let own;
    const blend = (to, share) => (own = own.map((value, n) => mix(value, to[n], share)));
    if (h < 0) {
      own = COLORS.shallow;
      blend(COLORS.deep, smooth(0, -45, h));
    } else {
      const slope = Math.hypot(heights[k + (i < COUNT - 1 ? 1 : 0)] - heights[k - (i ? 1 : 0)], heights[k + (j < COUNT - 1 ? COUNT : 0)] - heights[k - (j ? COUNT : 0)]) / (2 * CELL);
      own = COLORS.beach;
      blend(COLORS.plain, smooth(4, 40, h));
      blend(COLORS.green, 0.75 * smooth(0.42, 0.66, noise(x / 700 + 5, z / 700)) * smooth(10, 45, h) * smooth(330, 200, h));
      blend(COLORS.rock, smooth(0.32, 0.62, slope));
      blend(COLORS.summit, smooth(380, 620, h) * smooth(0.95, 0.5, slope));
      const grain = 0.88 + 0.14 * noise(x / 150 + 0.4 * noise(x / 40, z / 40), z / 150) + 0.1 * noise(x / 31, z / 31);
      own = own.map((value) => Math.min(255, value * grain));
    }
    color.set([...own, 255], 4 * k);
  }
  return color;
}
