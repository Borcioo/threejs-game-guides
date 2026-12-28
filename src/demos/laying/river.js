/** A river from a few places: down its valley, in bends that grow by themselves, in a bed that it digs. */
import { bendsOf, CELL, clamp, COUNT, evened, evenly, far, HALF, hash, lengths, mix, MOUTH, Queue, reader, smooth, valueNoise } from "./land.js";

/** Width and depth at the spring and at the sea. */
const WIDTH = [6, 17];
const DEPTH = [0.7, 1.7];
/** The water lies so far below the lowest land across the valley. */
const BANK = 0.7;
/** From the first slope of the valley on bends get weaker, and from the second on there are none. */
const STRAIGHT = [0.025, 0.07];
/** A bend stays out of land that stands higher than this above the water. */
const DIGS = 8;

// ---------------------------------------------------------------- 1. the valley

const SEARCH = 10;
const NEXT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2]];

/** The cheapest way from place to place. Going up is dear, and so is land that stands higher than what lies around it. */
function valleyOf(places, heightAt) {
  const side = Math.floor((2 * HALF) / SEARCH) + 1;
  const placeOf = (cell) => [(cell % side) * SEARCH - HALF, Math.floor(cell / side) * SEARCH - HALF];
  const cellOf = ([x, z]) => Math.round((x + HALF) / SEARCH) + Math.round((z + HALF) / SEARCH) * side;
  const heights = Float32Array.from({ length: side * side }, (_, cell) => heightAt(...placeOf(cell)));
  const dear = heights.map((height, cell) => {
    const [i, j] = [cell % side, Math.floor(cell / side)];
    if (i < 4 || j < 4 || i > side - 5 || j > side - 5) return 6;
    const around = (heights[cell - 3] + heights[cell + 3] + heights[cell - 3 * side] + heights[cell + 3 * side]) / 4;
    return clamp(1 + 0.5 * (height - around), 0, 6);
  });
  const line = [places[0]];
  for (let n = 1; n < places.length; n++) {
    const [first, last] = [cellOf(places[n - 1]), cellOf(places[n])];
    const [best, came] = [new Float64Array(side * side).fill(Infinity), new Int32Array(side * side).fill(-1)];
    const queue = new Queue();
    best[first] = 0;
    queue.put(0, first);
    while (queue.size > 0) {
      const cell = queue.take();
      if (cell === last) break;
      for (const [di, dj] of NEXT) {
        const [i, j] = [(cell % side) + di, Math.floor(cell / side) + dj];
        if (i < 0 || j < 0 || i >= side || j >= side) continue;
        const next = i + j * side;
        const cost = best[cell] + SEARCH * Math.hypot(di, dj) * (1 + dear[next]) + 30 * Math.max(0, heights[next] - heights[cell]);
        if (cost >= best[next]) continue;
        [best[next], came[next]] = [cost, cell];
        queue.put(cost, next);
      }
    }
    const cells = [];
    for (let cell = came[last]; cell !== first && cell >= 0; cell = came[cell]) cells.push(placeOf(cell));
    line.push(...cells.reverse(), places[n]);
  }
  // Take the steps of the grid out.
  let even = evenly(line, 5);
  for (let turn = 0; turn < 2; turn++) even = evenly(evened(even.map(([x]) => x), 5).map((x, i) => [x, evened(even.map(([, z]) => z), 5)[i]]), 5);
  return even;
}

// ---------------------------------------------------------------- 2. the water

/** Never uphill, and never above the land on either side. */
function levelsOf(valley, widths, heightAt, reach = 8) {
  let least = Infinity;
  const lowest = valley.map(([x, z], i) => {
    const [a, b] = [valley[Math.max(0, i - 1)], valley[Math.min(valley.length - 1, i + 1)]];
    const long = far(a, b) || 1;
    const [sx, sz] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    for (const share of [-1, -0.5, 0, 0.5, 1]) least = Math.min(least, heightAt(x + sx * share * widths[i], z + sz * share * widths[i]) - BANK);
    return Math.max(0, least);
  });
  // Evened out a little, or each hollow would become a small fall.
  let last = Infinity;
  return evened(lowest, reach).map((level) => (last = Math.min(last, level)));
}

// ---------------------------------------------------------------- 3. the bends

/**
 * Bends grow as real ones do (Howard and Knutson 1984): the water swings on out of each bend and takes land from the bank a little farther
 * down. Points hold x, z and the meters along the valley. Lengths in here are in widths of the river, so bends get longer as it gets wider.
 */
const APART = 0.5;
const STEP = 0.09;
/** How strongly the bends above push, against the 1 with which each bend straightens itself. */
const PUSH = 2.5;
/** The bend that grows fastest is about 8 times as long as the way over which the water forgets the bend above. Real ones have 10 to 14 widths. */
const LENGTH = 12;
const FORGETS = Math.exp((-APART * 8.24) / LENGTH);
/** No radius below this. */
const TIGHTEST = 2.6;

/** What holds a point back holds its neighbors back too, or the line would shake. */
function shared(values) {
  const least = values.map((_, i) => Math.min(...values.slice(Math.max(0, i - 4), i + 5)));
  return evened(least, 4);
}

function grow(valley, { widthAt, opennessAt, roomAt }, winding, seed) {
  const even = (line) => {
    // Evenly in widths, so points lie closer together where the river is narrow.
    const found = [line[0]];
    let left = APART;
    for (let i = 1; i < line.length; i++) {
      const long = far(line[i - 1], line[i]) / widthAt(line[i][2]);
      let at = left;
      for (; at < long; at += APART) found.push(line[i].map((value, n) => mix(line[i - 1][n], value, at / long)));
      left = at - long;
    }
    if (left > 0.6 * APART) found.pop();
    found.push(line.at(-1));
    return found;
  };
  const sideways = (line, i) => {
    const [a, b] = [line[i - 1], line[i + 1]];
    const long = far(a, b) || 1;
    return [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
  };
  const along = lengths(valley);
  let line = even(valley.map(([x, z], i) => [x, z, along[i]]));
  // Small wobbles for the bends to grow from. Another seed, other bends.
  line = line.map((point, i) => {
    if (i === 0 || i === line.length - 1) return point;
    const [sx, sz] = sideways(line, i);
    const off = 0.6 * widthAt(point[2]) * opennessAt(point[2]) * (2 * valueNoise((i * APART * 2.6) / LENGTH + 50 * hash(seed, 1), seed + 0.5) - 1);
    return [point[0] + sx * off, point[1] + sz * off, point[2]];
  });
  const reach = Math.round(LENGTH / APART / 2);
  let room = [];
  for (let turn = 0; turn < 700 && winding > 1.005; turn++) {
    line = even(line);
    if (turn % 10 === 0) line = cutOff(line, widthAt);
    const ends = lengths(line);
    const bends = bendsOf(line).map((bend, i) => bend * widthAt(line[i][2]));
    let isDone = true;
    let above = 0;
    const pushes = bends.map((bend) => (above = above * FORGETS + bend * (1 - FORGETS)));
    const gates = shared(bends.map((bend, i) => {
      // Each stretch stops by itself once it winds enough.
      const [from, to] = [Math.max(0, i - reach), Math.min(line.length - 1, i + reach)];
      const winds = (ends[to] - ends[from]) / (line[to][2] - line[from][2] || 1);
      const wanted = 1 + (winding - 1) * opennessAt(line[i][2]);
      if (winds < wanted - 0.04 * (wanted - 1)) isDone = false;
      return (1 - smooth(0.8, 1.25, (winds - 1) / Math.max(0.004, wanted - 1))) * (1 - smooth(0.7, 1, Math.abs(bend) * TIGHTEST));
    }));
    if (isDone) break;
    const moves = bends.map((bend, i) => bend - PUSH * pushes[i] * gates[i]);
    if (turn % 4 === 0 || room.length !== line.length) {
      room = shared(line.map((point, i) => {
        if (i === 0 || i === line.length - 1) return 1;
        const [sx, sz] = sideways(line, i);
        const ahead = 0.9 * widthAt(point[2]) * Math.sign(moves[i]);
        return roomAt(point[0] + sx * ahead, point[1] + sz * ahead, point[2]);
      }));
    }
    line = line.map((point, i) => {
      if (i === 0 || i === line.length - 1) return point;
      const [sx, sz] = sideways(line, i);
      const off = STEP * widthAt(point[2]) * moves[i] * room[i];
      return [point[0] + sx * off, point[1] + sz * off, point[2]];
    });
  }
  return line;
}
/** Where two bends have come close, the river breaks through and leaves the loop behind. */
function cutOff(line, widthAt) {
  for (let i = 0; i < line.length; i++) {
    for (let k = Math.min(line.length - 1, i + 60); k > i + 7; k--) {
      if (far(line[i], line[k]) < 1.7 * widthAt(line[i][2])) return cutOff([...line.slice(0, i + 1), ...line.slice(k)], widthAt);
    }
  }
  return line;
}

// ---------------------------------------------------------------- 4. the bed

const REACH = 45;

/**
 * Digs the bed into `heights`. Tells for each corner how far it is from the edge of the water (negative: in it), the level of the water there,
 * and the meters along the river.
 */
function dig(heights, rows, seed) {
  const [edge, level, along] = [new Float32Array(heights.length).fill(1e3), new Float32Array(heights.length), new Float32Array(heights.length)];
  const nearest = new Float32Array(heights.length).fill(Infinity);
  const each = (visit) => {
    for (const row of rows) {
      const wide = REACH + row.half;
      const [left, right] = [row.x - wide, row.x + wide].map((x) => clamp(Math.round((x + HALF) / CELL), 0, COUNT - 1));
      const [back, front] = [row.z - wide, row.z + wide].map((z) => clamp(Math.round((z + HALF) / CELL), 0, COUNT - 1));
      for (let j = back; j <= front; j++) for (let i = left; i <= right; i++) {
        const [dx, dz] = [i * CELL - HALF - row.x, j * CELL - HALF - row.z];
        visit(row, j * COUNT + i, dx, dz, dx * dx + dz * dz);
      }
    }
  };
  each((_, k, dx, dz, square) => (nearest[k] = Math.min(nearest[k], square)));
  // The farther off a place is, the more of the river counts for it. With the nearest point alone, the banks inside each bend get a crease.
  const [all, side, waters, halves, depths, outsides, alongs] = Array.from({ length: 7 }, () => new Float32Array(heights.length));
  each((row, k, dx, dz, square) => {
    const away = Math.sqrt(nearest[k]);
    const spread = 2 * (1 + 0.2 * away) * (away + 1.2);
    const more = square - nearest[k];
    if (more > 3 * spread) return;
    const weight = Math.exp((-2 * more) / spread);
    all[k] += weight;
    side[k] += weight * (dz * row.dx - dx * row.dz);
    waters[k] += weight * row.level;
    halves[k] += weight * row.half;
    depths[k] += weight * row.depth;
    outsides[k] += weight * row.outside;
    alongs[k] += weight * row.along;
  });
  for (let k = 0; k < heights.length; k++) {
    if (all[k] === 0) continue;
    const [water, depth, outside, at] = [waters[k] / all[k], depths[k] / all[k], outsides[k] / all[k], alongs[k] / all[k]];
    const way = side[k] < 0 ? -1 : 1;
    // No shore is even.
    const half = (halves[k] / all[k]) * (1 + 0.16 * (2 * valueNoise(at / 21 + seed, way * 7.3) - 1));
    const beside = Math.sqrt(nearest[k]) - half;
    [edge[k], level[k], along[k]] = [beside, water, at];
    const land = heights[k];
    let bed;
    if (beside < 0) {
      // Deepest toward the outside of the bend, from there up to both banks.
      const [share, middle] = [1 + beside / half, 0.55 * outside * way];
      const off = share < middle ? (middle - share) / (1 + middle) : (share - middle) / (1 - middle);
      bed = Math.min(land, water - 0.05 - depth * (1 - off * off));
    } else {
      // A flat bar of gravel inside a bend, a steep bank outside it.
      const out = outside * way;
      const rise = out > 0 ? mix(0.2, 0.6, out) : mix(0.2, 0.06, -out);
      const bar = 1.4 * half * clamp(0.6 - 0.6 * out, 0.25, 1);
      const cut = water - 0.05 + rise * Math.min(beside, bar) + 0.55 * Math.max(0, beside - bar);
      // Where the land is lower than the water, a low bank holds it.
      const bank = water > 0.05 ? water + 0.5 * smooth(0, 4, beside) - 0.25 * Math.max(0, beside - 7) : -Infinity;
      bed = Math.max(Math.min(land, cut), Math.min(bank, cut));
    }
    heights[k] = mix(land, bed, smooth(REACH, REACH - 15, beside));
  }
  return { edge, level, along };
}

/** `through`: from the spring to the sea. `winding`: length of the river for each meter of its valley, where that is flat. */
export function layRiver(heights, through, { winding, seed }) {
  const heightAt = reader(heights);
  const places = [...through.slice(0, -1), [through.at(-1)[0], MOUTH]];
  const valley = valleyOf(places, heightAt);
  const total = lengths(valley).at(-1);
  const step = total / (valley.length - 1);
  // Width goes with the root of the flow, and the flow grows evenly along the way.
  const widths = valley.map((_, i) => mix(WIDTH[0] ** 2, WIDTH[1] ** 2, i / (valley.length - 1)) ** 0.5 + 14 * smooth(total - 130, total, i * step));
  const levels = levelsOf(valley, widths, heightAt);
  const along = (values) => (at) => {
    const u = clamp(at / step, 0, values.length - 1.001);
    return mix(values[Math.floor(u)], values[Math.floor(u) + 1], u % 1);
  };
  const [widthAt, levelAt] = [along(widths), along(levels)];
  const steep = evened(levels.map((_, i) => (levelAt(i * step - 40) - levelAt(i * step + 40)) / 80), 12);
  const opennessAt = along(steep.map((slope, i) => smooth(STRAIGHT[1], STRAIGHT[0], slope) * smooth(0, 90, i * step) * smooth(60, 220, total - i * step)));
  const roomAt = (x, z, at) => {
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 40) return 0;
    return opennessAt(at) * smooth(DIGS, 0.6 * DIGS, heightAt(x, z) - levelAt(at));
  };
  const line = evenly(grow(valley, { widthAt, opennessAt, roomAt }, winding, seed), 2);
  const wide = line.map(([, , at]) => widthAt(at));
  // Once more for the way that it has found: a bend may have come upon lower land.
  const water = levelsOf(line, wide, heightAt, 20);
  // The deepest place lies outside the bend, a little behind its middle.
  const turning = evened(bendsOf(line, 3), 4);
  const rows = line.map(([x, z, at], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const long = far(a, b) || 1;
    const outside = clamp(-2.5 * turning[Math.max(0, i - Math.round(0.35 * wide[i]))] * wide[i], -1, 1);
    return { x, z, along: 2 * i, dx: (b[0] - a[0]) / long, dz: (b[1] - a[1]) / long, half: wide[i] / 2, level: water[i], outside, depth: mix(...DEPTH, at / total) * (1 + 0.6 * Math.abs(outside)) };
  });
  const bed = dig(heights, rows, seed);
  const long = lengths(line).at(-1);
  const tightest = bendsOf(line, 4).reduce((least, bend, i) => Math.min(least, 1 / Math.abs(bend) / wide[i]), Infinity);
  return { ...bed, valley, rows, long, winding: long / total, tightest };
}
