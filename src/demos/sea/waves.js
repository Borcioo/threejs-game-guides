/**
 * One square of wind waves that repeats in space and in time, baked once into a stack of small pictures.
 *
 * Deep-water waves of every length obey the same law, omega² = g · k. So the same square can be laid at any size:
 * `s` times larger, it simply has to play √s times slower. One texture serves all the wave layers of the sea.
 */
export const SIZE = 128; // texels along a side
export const FRAMES = 64; // pictures until the loop begins again
export const CYCLES = { min: 4, max: 36 }; // waves that fit into the square, longest and shortest
export const LOOP = 1.4; // seconds the loop takes for a square of 1 m; a square of s meters takes LOOP · √s
export const RANGE = { slope: 0.9, height: 0.02 }; // what the ends of a byte stand for; height is a share of the side
export const RMS_SLOPE = 0.24; // root mean square slope of the baked square

/** Seeded random numbers, so that everybody gets the same sea. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Picks the waves: direction, height and phase. They travel towards +y of the texture.
 * `falls`: how fast waves get lower as they get shorter. `aligned`: how closely they keep to the wind.
 */
function spectrum(seed, { falls, aligned }) {
  const next = random(seed);
  const waves = [];
  let energy = 0;
  for (let x = -CYCLES.max; x <= CYCLES.max; x++) {
    for (let y = -CYCLES.max; y <= CYCLES.max; y++) {
      const n = Math.hypot(x, y);
      const [a, b] = [next(), next()];
      if (n < CYCLES.min || n > CYCLES.max) continue;
      const along = y / n; // 1 = with the wind, -1 = against it
      const spread = along > 0 ? along ** aligned + (0.12 / aligned) * (1 - along) : 0.07 / aligned;
      const height = (Math.sqrt(-Math.log(1 - a)) * spread) / n ** falls;
      // Whole turns per loop: this rounding is what makes the end of the loop meet its beginning.
      const turns = Math.round(LOOP * Math.sqrt((9.81 * n) / (2 * Math.PI)));
      waves.push({ x, y, n, height, turns, phase: 2 * Math.PI * b });
      energy += (height * 2 * Math.PI * n) ** 2 / 2;
    }
  }
  const scale = RMS_SLOPE / Math.sqrt(energy);
  for (const wave of waves) wave.height *= scale;
  return waves;
}

/** Inverse FFT of a SIZE x SIZE grid, in place: rows, then columns. */
function ifft2(re, im) {
  const cos = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
  const sin = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / SIZE));
  const line = (start, step) => {
    for (let i = 1, j = 0; i < SIZE; i++) {
      let bit = SIZE >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const [a, b] = [start + i * step, start + j * step];
        [re[a], re[b]] = [re[b], re[a]];
        [im[a], im[b]] = [im[b], im[a]];
      }
    }
    for (let half = 1; half < SIZE; half *= 2) {
      const skip = SIZE / (2 * half);
      for (let block = 0; block < SIZE; block += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = start + (block + k) * step;
          const b = a + half * step;
          const [c, s] = [cos[k * skip], sin[k * skip]];
          const x = re[b] * c - im[b] * s;
          const y = re[b] * s + im[b] * c;
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
  };
  for (let k = 0; k < SIZE; k++) line(k * SIZE, 1);
  for (let k = 0; k < SIZE; k++) line(k, SIZE);
}

/** Bytes, frame after frame, for the `character` of one wind (see winds.js). R, G: slope along x and y. B: height. A: how close the crest is to breaking. */
export function bakeWaves(character, seed = 7) {
  const waves = spectrum(seed, character);
  const { sharp } = character; // 0 = round waves, 1 = as sharp as deep water makes them
  const count = SIZE * SIZE;
  const wrap = SIZE - 1;
  const out = new Uint8Array(4 * count * FRAMES);
  const field = () => ({ re: new Float32Array(count), im: new Float32Array(count) });
  const [height, pushX, pushY] = [field(), field(), field()];
  const [surface, squeeze] = [new Float32Array(count), new Float32Array(count)];
  const byte = (v) => Math.min(255, Math.max(0, Math.round(v)));

  /** Bilinear read that wraps around. */
  const read = (f, u, v) => {
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [u - i, v - j];
    const [x0, x1, y0, y1] = [i & wrap, (i + 1) & wrap, (j & wrap) * SIZE, ((j + 1) & wrap) * SIZE];
    return (f[y0 + x0] * (1 - a) + f[y0 + x1] * a) * (1 - b) + (f[y1 + x0] * (1 - a) + f[y1 + x1] * a) * b;
  };

  for (let frame = 0; frame < FRAMES; frame++) {
    for (const f of [height, pushX, pushY]) f.re.fill(0), f.im.fill(0);
    for (const { x, y, n, height: h, turns, phase } of waves) {
      const angle = phase - (2 * Math.PI * turns * frame) / FRAMES;
      const [c, s] = [h * Math.cos(angle), h * Math.sin(angle)];
      const k = (x & wrap) + (y & wrap) * SIZE;
      height.re[k] += c;
      height.im[k] += s;
      // Water moves in circles, which draws it together at the crests. Multiplying by i turns the cosine into that push.
      pushX.re[k] -= (s * x * sharp) / n;
      pushX.im[k] += (c * x * sharp) / n;
      pushY.re[k] -= (s * y * sharp) / n;
      pushY.im[k] += (c * y * sharp) / n;
    }
    for (const f of [height, pushX, pushY]) ifft2(f.re, f.im);

    for (let j = 0, k = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++, k++) {
        // The water that is at this texel now came from somewhere else. A few steps find out from where.
        let [u, v] = [i, j];
        for (let step = 0; step < 4; step++) {
          const [dx, dy] = [read(pushX.re, u, v), read(pushY.re, u, v)];
          u = i - SIZE * dx;
          v = j - SIZE * dy;
        }
        surface[k] = read(height.re, u, v);
        // Jacobian of the push: below 1 the surface is squeezed together, near 0 the crest folds over.
        const d = (f, du, dv) => (SIZE / 2) * (read(f, u + du, v + dv) - read(f, u - du, v - dv));
        squeeze[k] = (1 + d(pushX.re, 1, 0)) * (1 + d(pushY.re, 0, 1)) - d(pushX.re, 0, 1) * d(pushY.re, 1, 0);
      }
    }
    for (let j = 0, k = 0, to = 4 * count * frame; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++, k++, to += 4) {
        const at = (a, b) => surface[((i + a) & wrap) + ((j + b) & wrap) * SIZE];
        out[to] = byte(127.5 * (1 + ((at(1, 0) - at(-1, 0)) * SIZE) / 2 / RANGE.slope));
        out[to + 1] = byte(127.5 * (1 + ((at(0, 1) - at(0, -1)) * SIZE) / 2 / RANGE.slope));
        out[to + 2] = byte(127.5 * (1 + surface[k] / RANGE.height));
        out[to + 3] = byte(357 * (0.95 - squeeze[k]));
      }
    }
  }
  return out;
}
