/** The sheet of water: one small grid, drawn many times at many sizes in a single instanced draw call. */
export const CELLS = 16; // cells along a tile; has to be even
export const MAX_TILES = 1000;
const SMALLEST = 16; // meters, so 1 m per cell near the eye
const LARGEST = SMALLEST * 2 ** 11;
const REACH = 40_000; // the sea goes at least so far
const SPLIT = 2.2; // a tile is cut into four when the eye is closer than so many of its sides
export const MORPH_FROM = 0.72; // share of its range at which a tile starts turning into the next coarser one

/** Fills `out` with x, z, size of a cell and range of the tile; returns how many there are. */
export function layTiles(eye, isVisible, out) {
  let count = 0;
  const visit = (x, z, side) => {
    if (count === MAX_TILES || !isVisible(x, z, side)) return;
    const outside = (at, from) => Math.max(0, from - at, at - from - side);
    const distance = Math.hypot(outside(eye.x, x), eye.y, outside(eye.z, z));
    if (side === SMALLEST || distance >= SPLIT * side) {
      out.set([x, z, side / CELLS, 2 * SPLIT * side], 4 * count++);
      return;
    }
    const half = side / 2;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(x + i * half, z + j * half, half);
  };
  const around = Math.ceil(REACH / LARGEST);
  const [i, j] = [Math.floor(eye.x / LARGEST), Math.floor(eye.z / LARGEST)];
  for (let a = i - around; a <= i + around; a++) for (let b = j - around; b <= j + around; b++) visit(a * LARGEST, b * LARGEST, LARGEST);
  return count;
}
