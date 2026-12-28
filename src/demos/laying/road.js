/** A road from a few places: the cheapest way within a slope and a bend, its heights, the earth it moves, and bridges or fords. */
import { bendsOf, CELL, clamp, COUNT, evened, evenly, far, HALF, lengths, mix, Queue, reader, smooth } from "./land.js";

/** Half the width of the road, and level ground beside it. */
export const ROAD = 3.5;
const BESIDE = 1.8;
/** How steep a cut and a bank are. */
const [CUT, BANK] = [0.9, 0.55];
/** The deck of a bridge above the water, and the water over a ford. */
const CLEAR = 3;
const FORD = 0.4;

// ---------------------------------------------------------------- 1. the way

const SEARCH = 8;
const SIDE = (2 * HALF) / SEARCH + 1;
/** The headings. A road can't turn on the spot, so a state of the search is a cell and a heading. */
const WAYS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
/** What makes a meter dearer: a slope at its limit, each limit above that, land that falls to the side, a turn, water, and its banks. */
const COSTS = { slope: 0.6, over: 25, aside: 2.5, turn: 0.12, water: 8, banks: 2.5 };

const placeOf = (cell) => [(cell % SIDE) * SEARCH - HALF, Math.floor(cell / SIDE) * SEARCH - HALF];
const cellOf = ([x, z]) => Math.round((x + HALF) / SEARCH) + Math.round((z + HALF) / SEARCH) * SIDE;

/** `next`: where the road goes on afterwards. Arriving with the back to it costs extra, or the road would have to loop. */
function search(from, to, next, heading, { heights, dear }, { slope, bend }) {
  const last = cellOf(to);
  // One heading to the next is about 22.5 degrees: so long must a step be at least.
  const stride = Math.max(1, Math.round((bend * 0.42) / SEARCH));
  const [best, came] = [new Float32Array(SIDE * SIDE * 16).fill(Infinity), new Int32Array(SIDE * SIDE * 16).fill(-1)];
  const left = (cell) => Math.hypot((cell % SIDE) - (last % SIDE), Math.floor(cell / SIDE) - Math.floor(last / SIDE)) * SEARCH;
  const queue = new Queue();
  for (let way = 0; way < 16; way++) {
    if (heading !== null && way !== heading) continue;
    best[cellOf(from) * 16 + way] = 0;
    queue.put(left(cellOf(from)), cellOf(from) * 16 + way);
  }
  const onward = next && Math.round(Math.atan2(next[1] - to[1], next[0] - to[0]) / (Math.PI / 8));
  const ARRIVED = 1 << 25;
  while (queue.size > 0) {
    const item = queue.take();
    const state = item & (ARRIVED - 1);
    const [cell, way] = [state >> 4, state & 15];
    if (left(cell) <= stride * SEARCH && item < ARRIVED) {
      const turns = next ? Math.abs(((way - onward + 40) % 16) - 8) : 0;
      queue.put(best[state] + left(cell) + turns * bend, state + ARRIVED);
    } else if (item >= ARRIVED) {
      const path = [to];
      for (let at = came[state]; at >= 0; at = came[at]) path.push(placeOf(at >> 4));
      if (path.length > 1) path[path.length - 1] = from;
      else path.push(from);
      return { path: path.reverse(), heading: way };
    }
    for (const turn of [0, -1, 1]) {
      const after = (way + turn + 16) % 16;
      const [dx, dz] = WAYS[after];
      const [i, j] = [(cell % SIDE) + dx * stride, Math.floor(cell / SIDE) + dz * stride];
      if (i < 3 || j < 3 || i > SIDE - 4 || j > SIDE - 4) continue;
      const part = Math.hypot(dx, dz) * SEARCH;
      let cost = turn === 0 ? 1 : 1 + COSTS.turn;
      // Every cell on the way counts, not only the one at its end.
      for (let k = 1; k <= stride; k++) {
        const over = cell + k * (dx + dz * SIDE);
        const steep = Math.abs(heights[over] - heights[over - dx - dz * SIDE]) / part / slope;
        const aside = Math.abs(heights[over - dz + dx * SIDE] - heights[over + dz - dx * SIDE]) / (2 * part);
        cost += (COSTS.slope * steep ** 2 + COSTS.over * Math.max(0, steep - 1) + COSTS.aside * aside + dear[over]) / stride;
      }
      const at = (i + j * SIDE) * 16 + after;
      const sum = best[state] + cost * part * stride;
      if (!(sum < best[at])) continue;
      [best[at], came[at]] = [sum, state];
      queue.put(sum + left(at >> 4), at);
    }
  }
  return null;
}

/** Rounds the line until no bend is tighter than it may be. */
function rounded(path, bend) {
  let line = evenly(path, 5);
  const first = 20 + 2 * bend;
  for (let turn = 0; turn < 2000; turn++) {
    const radii = bendsOf(line, 2).map((each) => 1 / Math.abs(each));
    // The steps of the grid first, everywhere. Then only where it is still too tight.
    if (turn >= first && radii.every((radius) => radius >= bend)) break;
    line = line.map((spot, i) => {
      if (i === 0 || i === line.length - 1) return spot;
      if (turn >= first && Math.min(radii[i - 1], radii[i], radii[i + 1]) > 1.1 * bend) return spot;
      return spot.map((value, n) => value / 2 + (line[i - 1][n] + line[i + 1][n]) / 4);
    });
    if (turn % 20 === 19) line = evenly(line, 5);
  }
  return line;
}

// ---------------------------------------------------------------- 2. the heights

/** Never steeper than `slope`: half way between the lowest road that needs no cut and the highest that needs no bank. */
function within(heights, along, slope) {
  return heights.map((_, i) => {
    let [over, under] = [Infinity, -Infinity];
    for (let k = 0; k < heights.length; k++) {
      const rise = slope * Math.abs(along[k] - along[i]);
      [over, under] = [Math.min(over, heights[k] + rise), Math.max(under, heights[k] - rise)];
    }
    return (over + under) / 2;
  });
}

// ---------------------------------------------------------------- 3. the earth

const REACH = 45;

/** `fords`: like bridges, the stretches between two points of the road. */
function moveEarth(heights, points, bridges, fords, { edge }) {
  const [away, height, isOpen, isFord] = [new Float32Array(heights.length).fill(Infinity), new Float32Array(heights.length), new Uint8Array(heights.length), new Uint8Array(heights.length)];
  const isIn = (stretches, n) => (stretches.some(({ from, to }) => n > from && n <= to) ? 1 : 0);
  for (let n = 1; n < points.length; n++) {
    const [a, b] = [points[n - 1], points[n]];
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const [open, wet] = [isIn(bridges, n), isIn(fords, n)];
    const range = (k) => [Math.min(a[k], b[k]) - REACH, Math.max(a[k], b[k]) + REACH].map((v) => clamp(Math.round((v + HALF) / CELL), 0, COUNT - 1));
    const [[left, right], [back, front]] = [range(0), range(2)];
    for (let j = back; j <= front; j++) for (let i = left; i <= right; i++) {
      const [x, z] = [i * CELL - HALF, j * CELL - HALF];
      const share = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz), 0, 1);
      const off = Math.hypot(x - a[0] - dx * share, z - a[2] - dz * share);
      const k = j * COUNT + i;
      if (off >= away[k]) continue;
      [away[k], height[k], isOpen[k], isFord[k]] = [off, mix(a[1], b[1], share), open, wet];
    }
  }
  let [dug, heaped] = [0, 0];
  for (let k = 0; k < heights.length; k++) {
    if (away[k] > REACH) continue;
    const beside = Math.max(0, away[k] - ROAD - BESIDE);
    const top = height[k] - 0.15;
    // Nothing is heaped up below a bridge, nor into the river, except for a ford.
    const low = isOpen[k] ? -Infinity : top - beside * BANK;
    const high = isOpen[k] ? top - 1.3 + beside * CUT : top + beside * CUT;
    let change = clamp(heights[k], Math.min(low, high), high) - heights[k];
    if (change > 0 && !isFord[k]) change *= smooth(0, 5, edge[k]);
    if (change > 0) heaped += change * CELL ** 2;
    else dug -= change * CELL ** 2;
    heights[k] += change * smooth(REACH, REACH - 10, away[k]);
  }
  return { away, dug, heaped };
}

/** `slope`: meters up for each meter along. `bend`: radius of the tightest one. `crossing`: "bridge" or "ford". */
export function layRoad(heights, through, water, { slope, bend, crossing }) {
  const [heightAt, edgeAt] = [reader(heights), reader(water.edge)];
  const levelAt = (x, z) => water.level[Math.round((z + HALF) / CELL) * COUNT + Math.round((x + HALF) / CELL)];
  const over = crossing === "bridge" ? CLEAR : -FORD;
  // Over the water the way finder sees the height that the road will have there.
  const land = { heights: new Float32Array(SIDE * SIDE), dear: new Float32Array(SIDE * SIDE) };
  for (let cell = 0; cell < SIDE * SIDE; cell++) {
    const [x, z] = placeOf(cell);
    const [ground, edge] = [heightAt(x, z), edgeAt(x, z)];
    land.heights[cell] = edge < 3 ? Math.max(ground, levelAt(x, z) + over) : ground;
    land.dear[cell] = edge < 3 ? COSTS.water : ground < 0.8 ? Infinity : COSTS.banks * smooth(24, 6, edge);
  }
  const path = [];
  let heading = null;
  for (let n = 1; n < through.length; n++) {
    const found = search(through[n - 1], through[n], through[n + 1], heading, land, { slope: 0.9 * slope, bend });
    if (!found) return { fault: "No road: a place is out of reach, or in the sea" };
    path.push(...found.path.slice(n === 1 ? 0 : 1));
    heading = found.heading;
  }
  const line = rounded(path, bend);
  const along = lengths(line);
  const natural = line.map(([x, z], i) => {
    // Along a slope the road goes into the hill, because a bank would find no foot there.
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [sx, sz] = [-(b[1] - a[1]), b[0] - a[0]].map((v) => ((ROAD + BESIDE) * v) / (far(a, b) || 1));
    const middle = heightAt(x, z);
    return middle - clamp(middle - Math.min(heightAt(x + sx, z + sz), heightAt(x - sx, z - sz)), 0, 3);
  });
  let profile = within(evened(within(natural, along, slope), 5), along, slope);

  // Every stretch of the road that lies in the water is a crossing.
  const crossings = [];
  line.forEach(([x, z], i) => {
    if (edgeAt(x, z) > 0.5) return;
    if (crossings.at(-1)?.last === i - 1) crossings.at(-1).last = i;
    else crossings.push({ first: i, last: i, level: levelAt(x, z) });
  });
  // Beside the water the road stays above it.
  const beside = line.flatMap(([x, z], i) => (edgeAt(x, z) > 0.5 && edgeAt(x, z) < 16 ? [{ at: along[i], least: levelAt(x, z) + 0.6 }] : []));
  profile = profile.map((height, i) => beside.reduce((most, { at, least }) => Math.max(most, least - slope * Math.abs(at - along[i])), height));
  for (const { first, last, level } of crossings) {
    profile = profile.map((height, i) => {
      const rise = slope * Math.max(0, along[first] - along[i], along[i] - along[last]);
      // Lifting to a cone, or holding between two, keeps the slope within its limit.
      return crossing === "bridge" ? Math.max(height, level + CLEAR - rise) : clamp(height, level - FORD - rise, level - FORD + rise);
    });
  }
  const points = line.map(([x, z], i) => [x, profile[i], z]);
  // A bridge reaches from where the land comes up to the road on the one bank to where it does on the other, or to a bank of earth.
  const fords = crossing === "ford" ? crossings.map(({ first, last }) => ({ from: first - 3, to: last + 3 })) : [];
  const bridges = crossing === "ford" ? [] : crossings.map(({ first, last }) => {
    const isBank = (i) => i <= 0 || i >= line.length - 1 || (edgeAt(...line[i]) > 2.5 && (profile[i] - heightAt(...line[i]) < 1.6 || edgeAt(...line[i]) > 12));
    let [from, to] = [first, last];
    while (!isBank(from)) from--;
    while (!isBank(to)) to++;
    return { from: Math.max(0, from), to: Math.min(line.length - 1, to) };
  });
  const highest = profile.reduce((most, height, i) => (bridges.some(({ from, to }) => i >= from && i <= to) ? most : Math.max(most, Math.abs(height - heightAt(...line[i])))), 0);
  const earth = moveEarth(heights, points, bridges, fords, water);
  const steepest = profile.reduce((most, height, i) => (i === 0 ? 0 : Math.max(most, Math.abs(height - profile[i - 1]) / (along[i] - along[i - 1]))), 0);
  const tightest = bendsOf(line, 2).reduce((least, each) => Math.min(least, 1 / Math.abs(each)), Infinity);
  return { ...earth, points, bridges, fords: fords.length, long: along.at(-1), steepest, tightest, highest };
}
