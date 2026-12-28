/** The sheet of water: one small grid, drawn many times at many sizes in a single instanced draw call. */
export const CELLS = 16; // cells along a tile; has to be even
export const MAX_TILES = 1500;
const SMALLEST = 2; // meters, so 12.5 cm per cell: a breaking crest needs that close to the eye
const LARGEST = SMALLEST * 2 ** 14;
const REACH = 40_000; // the sea goes at least so far
export const MORPH_FROM = 0.85; // share of its range at which a tile starts turning into the next coarser one

/**
 * A tile is cut into four when the eye is closer than this. In general that is 2.2 of its sides. Small tiles reach
 * farther, so that crests can curl up to 80 m away, and the next larger ones have to make room for them.
 */
const NEAR = { 4: 9, 8: 26, 16: 72, 32: 112, 64: 185, 128: 324, 256: 594 };
const cutAt = (side) => NEAR[side] ?? 2.2 * side;

/** Fills `out` with x, z, size of a cell and range of the tile, the nearest tiles first; returns how many there are. */
export function layTiles(eye, isVisible, out) {
  const tiles = [];
  const visit = (x, z, side) => {
    if (!isVisible(x, z, side)) return;
    const outside = (at, from) => Math.max(0, from - at, at - from - side);
    const distance = Math.hypot(outside(eye.x, x), eye.y, outside(eye.z, z));
    if (side === SMALLEST || distance >= cutAt(side)) return void tiles.push({ x, z, side, distance });
    const half = side / 2;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(x + i * half, z + j * half, half);
  };
  const around = Math.ceil(REACH / LARGEST);
  const [i, j] = [Math.floor(eye.x / LARGEST), Math.floor(eye.z / LARGEST)];
  for (let a = i - around; a <= i + around; a++) for (let b = j - around; b <= j + around; b++) visit(a * LARGEST, b * LARGEST, LARGEST);
  // The sheet covers itself where crests hang over. Drawn from near to far, the depth test sorts that out.
  tiles.sort((a, b) => a.distance - b.distance).length = Math.min(tiles.length, MAX_TILES);
  tiles.forEach(({ x, z, side }, n) => out.set([x, z, side / CELLS, cutAt(2 * side)], 4 * n));
  return tiles.length;
}
