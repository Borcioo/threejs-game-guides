/** Everything in its order: the land, the river that digs into it, the road that deals with both, and what grows there. */
import { bareLand, CELL, COUNT, HALF, hash } from "./land.js";
import { layRiver } from "./river.js";
import { layRoad } from "./road.js";

/** Trees and bushes near the water, stones on the slopes. The same seed always gives the same ones. */
function scatter(heights, edge, away, seed) {
  const found = { green: [], stone: [] };
  const SPACE = 9;
  for (let j = 1; j * SPACE < 2 * HALF; j++) for (let i = 1; i * SPACE < 2 * HALF; i++) {
    const n = i + 1000 * j;
    const [x, z] = [(i + 0.8 * hash(n, seed + 1) - 0.4) * SPACE - HALF, (j + 0.8 * hash(n, seed + 2) - 0.4) * SPACE - HALF];
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 6) continue;
    const k = Math.round((z + HALF) / CELL) * COUNT + Math.round((x + HALF) / CELL);
    if (away[k] < 8 || edge[k] < 1.5 || heights[k] < 1.2) continue;
    const steep = Math.hypot(heights[k + 1] - heights[k - 1], heights[k + COUNT] - heights[k - COUNT]) / (2 * CELL);
    const [chance, size] = [hash(n, seed + 3), hash(n, seed + 4)];
    const green = edge[k] < 40 ? 0.75 * (1 - edge[k] / 40) : 0.02;
    if (steep < 0.45 && chance < green) found.green.push(x, heights[k], z, 0.9 + 1.9 * size ** 2);
    else if (chance > 1 - Math.min(0.2, 0.01 + 0.14 * steep)) found.stone.push(x, heights[k], z, 0.5 + 2.2 * size ** 3);
  }
  return { green: Float32Array.from(found.green), stone: Float32Array.from(found.stone) };
}

/** The bare land takes a while and seldom changes. */
let last = { seed: null, heights: null };

/** `wanted`: landSeed, riverSeed, river and road (places), winding, slope, bend, crossing. */
export function generate(wanted) {
  const start = performance.now();
  if (last.seed !== wanted.landSeed) last = { seed: wanted.landSeed, heights: bareLand(wanted.landSeed) };
  const [bare, heights] = [last.heights.slice(), last.heights.slice()];
  const river = layRiver(heights, wanted.river, { winding: wanted.winding, seed: wanted.riverSeed });
  const road = layRoad(heights, wanted.road, river, wanted);
  const { green, stone } = scatter(heights, river.edge, road.away ?? new Float32Array(heights.length).fill(1e3), wanted.landSeed);
  return { bare, heights, river, road, green, stone, took: performance.now() - start };
}
