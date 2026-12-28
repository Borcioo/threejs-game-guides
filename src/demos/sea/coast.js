/**
 * What the water has to know about the land, for a square grid of places:
 * depth of the still water, signed distance to the shoreline (positive at sea), and the direction out to sea.
 */
export function bakeCoast(heightAt, { from, cell, size, level = 0, deepest = 24 }) {
  const count = size * size;
  const place = (i) => from + cell * i;
  const height = new Float32Array(count);
  for (let j = 0, k = 0; j < size; j++) for (let i = 0; i < size; i++, k++) height[k] = heightAt(place(i), place(j)) - level;

  // 1. Next to the shoreline: slide down the slope of the ground to the point where it meets the water.
  const nearest = new Float32Array(2 * count).fill(NaN);
  const distance = new Float32Array(count).fill(Infinity);
  const offer = (i, j, x, z) => {
    const k = i + j * size;
    const d = Math.hypot(place(i) - x, place(j) - z);
    if (d < distance[k]) (distance[k] = d), (nearest[2 * k] = x), (nearest[2 * k + 1] = z);
  };
  for (let j = 1; j < size - 1; j++) {
    for (let i = 1; i < size - 1; i++) {
      const k = i + j * size;
      const h = height[k];
      if ([k - 1, k + 1, k - size, k + size].every((n) => height[n] > 0 === h > 0)) continue;
      const gx = (height[k + 1] - height[k - 1]) / (2 * cell);
      const gz = (height[k + size] - height[k - size]) / (2 * cell);
      const steep = Math.max(1e-6, gx * gx + gz * gz);
      offer(i, j, place(i) - (h * gx) / steep, place(j) - (h * gz) / steep);
    }
  }
  // 2. Everywhere else: each cell asks its neighbours for their nearest point, sweeping down and up again.
  const ask = (i, j, di, dj) => {
    const [a, b] = [i + di, j + dj];
    if (a < 0 || b < 0 || a >= size || b >= size) return;
    const n = 2 * (a + b * size);
    if (!Number.isNaN(nearest[n])) offer(i, j, nearest[n], nearest[n + 1]);
  };
  const sweep = (j, up) => {
    for (let i = 0; i < size; i++) ask(i, j, -1, up), ask(i, j, 0, up), ask(i, j, 1, up), ask(i, j, -1, 0);
    for (let i = size - 1; i >= 0; i--) ask(i, j, 1, 0);
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < size; j++) sweep(j, -1);
    for (let j = size - 1; j >= 0; j--) sweep(j, 1);
  }
  for (let k = 0; k < count; k++) if (height[k] > 0) distance[k] *= -1;

  // 3. Far out, long waves do not follow every small bay: fade from the exact distance to a blurred one.
  const smooth = blur(blur(distance, size, 8), size, 5);
  for (let k = 0; k < count; k++) {
    const share = Math.min(1, Math.max(0, (distance[k] - 25) / 85));
    distance[k] += (smooth[k] - distance[k]) * share;
  }

  const out = new Float32Array(4 * count);
  for (let j = 0, k = 0; j < size; j++) {
    for (let i = 0; i < size; i++, k++) {
      const at = (a, b) => distance[Math.min(size - 1, Math.max(0, i + a)) + Math.min(size - 1, Math.max(0, j + b)) * size];
      const [dx, dz] = [at(1, 0) - at(-1, 0), at(0, 1) - at(0, -1)];
      const length = Math.hypot(dx, dz) || 1;
      out.set([Math.min(deepest, Math.max(-4, -height[k])), distance[k], dx / length, dz / length], 4 * k);
    }
  }
  return out;
}

/** Box blur, along rows and then along columns. */
function blur(values, size, reach) {
  const pass = (from, step, next) => {
    const into = new Float32Array(from.length);
    for (let line = 0; line < size; line++) {
      const at = (k) => from[line * next + step * Math.min(size - 1, Math.max(0, k))];
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += at(k);
      for (let k = 0; k < size; k++) {
        into[line * next + step * k] = sum / (2 * reach + 1);
        sum += at(k + reach + 1) - at(k - reach);
      }
    }
    return into;
  };
  return pass(pass(values, 1, size), size, 1);
}
