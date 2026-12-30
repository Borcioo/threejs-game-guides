/** What real blades and the ground far away share: heights, colors, wind and light. If both ask here, they match. */
import * as THREE from "three/webgpu";
import { clamp, cos, float, mix, normalize, pow, sin, smoothstep, texture, time, uniform, vec2, vec3 } from "three/tsl";

/** Mean height of the grass, meters. */
export const TALL = 0.5;
export const wind = uniform(1);
export const sun = normalize(vec3(-0.62, 0.42, -0.66));

// ---- the land, once for the processor and once for the card
export const heightAt = (x, z) => 8 * Math.sin(x / 71 + 0.6) * Math.cos(z / 57) + 2.4 * Math.sin((x + z) / 29) + 26 * (1 - Math.cos(Math.min(Math.hypot(x, z), 700) / 222));
export const height = (at) =>
  sin(at.x.div(71).add(0.6)).mul(cos(at.y.div(57))).mul(8).add(sin(at.x.add(at.y).div(29)).mul(2.4)).add(cos(at.length().min(700).div(222)).oneMinus().mul(26));
export const upAt = (at) => normalize(vec3(height(at.sub(vec2(1, 0))).sub(height(at.add(vec2(1, 0)))), 2, height(at.sub(vec2(0, 1))).sub(height(at.add(vec2(0, 1))))));

/** Two soft noises that repeat without a seam, with smaller sizes, so that they turn into their mean far away by themselves. */
function makeNoise(size = 256) {
  const data = new Uint8Array(4 * size * size);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let channel = 0; channel < 4; channel++) {
    const sum = new Float32Array(size * size);
    for (let [cells, share] = [16, 0.5]; cells <= 128; cells *= 2, share *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      const ease = (t) => t * t * (3 - 2 * t);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const [u, v] = [(x * cells) / size, (y * cells) / size];
        const [a, b, s, t] = [Math.floor(u), Math.floor(v), ease(u % 1), ease(v % 1)];
        const g = (i, j) => grid[(j % cells) * cells + (i % cells)];
        sum[y * size + x] += share * ((g(a, b) * (1 - s) + g(a + 1, b) * s) * (1 - t) + (g(a, b + 1) * (1 - s) + g(a + 1, b + 1) * s) * t);
      }
    }
    let [low, high] = [Infinity, -Infinity];
    for (const value of sum) [low, high] = [Math.min(low, value), Math.max(high, value)];
    sum.forEach((value, i) => (data[4 * i + channel] = (255 * (value - low)) / (high - low)));
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  Object.assign(map, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return map;
}
export const noise = makeNoise();

/** The blade: half its width at a height, both as shares. The mesh of real blades and the picture of a row are made from it. */
export const BLADE = [[0, 1], [0.35, 0.85], [0.7, 0.55], [1, 0]];
/** Half a blade's width in the picture, meters (real ones get that wide some 20 m away), and how far blades lean by themselves, as a share of their height. */
const [HALF, LEAN] = [0.015, 0.28];

/**
 * A row of real blades seen from the side: 2.2 m of it in a picture, with smaller sizes made by hand.
 * r: how much of the texel is covered; g: how bright the blade is there. Rows share it, each shifted by its own amount.
 */
function makeRow(wide = 1024, high = 64, blades = 80, meters = 2.2) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [cover, tone] = [new Float32Array(wide * high), new Float32Array(wide * high)];
  const texel = meters / wide;
  const halfAt = (share) => {
    const k = Math.max(1, BLADE.findIndex(([at]) => at >= share));
    const [[a, from], [b, to]] = [BLADE[k - 1], BLADE[k]];
    return from + ((to - from) * (share - a)) / (b - a);
  };
  for (let i = 0; i < blades; i++) {
    // Turned at random, as real ones are: one sees more or less of the width, and of the lean.
    const [foot, tall, turn, own] = [random() * wide, 0.5 + 0.5 * random(), 2 * Math.PI * random(), 0.72 + 0.56 * random()];
    const [lean, thick] = [(Math.sin(turn) * LEAN * tall * TALL) / texel, (HALF * (0.35 + 0.65 * Math.abs(Math.cos(turn)))) / texel];
    for (let y = 0; y < tall * high; y++) {
      const share = Math.min(1, (y + 0.5) / (tall * high));
      const [middle, half] = [foot + lean * share * share, thick * halfAt(share)];
      for (let x = Math.floor(middle - half - 1); x <= middle + half + 1; x++) {
        const part = Math.min(1, 2 * half, Math.max(0, half - Math.abs(x + 0.5 - middle) + 0.5));
        const k = y * wide + (((x % wide) + wide) % wide);
        tone[k] = tone[k] * (1 - part) + part * own;
        cover[k] = Math.max(cover[k], part);
      }
    }
  }
  const level = (w, h, get) => {
    const data = new Uint8Array(4 * w * h);
    for (let i = 0; i < w * h; i++) data.set([255 * get(i)[0], 127 * get(i)[1], 0, 255], 4 * i);
    return { data, width: w, height: h };
  };
  const levels = [];
  let [w, h, c, t] = [wide, high, cover, tone.map((each, i) => each * cover[i])];
  for (;;) {
    levels.push(level(w, h, (i) => [c[i], c[i] > 0.004 ? t[i] / c[i] : 1]));
    if (w === 1 && h === 1) break;
    const [a, b] = [Math.max(1, w >> 1), Math.max(1, h >> 1)];
    const less = (from) => Float32Array.from({ length: a * b }, (_, i) => {
      const [x, y] = [(i % a) * (w / a), Math.floor(i / a) * (h / b)];
      const [dx, dy] = [w / a - 1, h / b - 1];
      return (from[y * w + x] + from[y * w + x + dx] + from[(y + dy) * w + x] + from[(y + dy) * w + x + dx]) / 4;
    });
    [c, t, w, h] = [less(c), less(t), a, b];
  }
  const map = new THREE.DataTexture(levels[0].data, wide, high, THREE.RGBAFormat);
  Object.assign(map, { mipmaps: levels, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, needsUpdate: true });
  return map;
}
export const row = makeRow();

/** `look` is how to read the noise: a vertex shader has to name the level. */
export const plain = (at) => texture(noise, at);
export const inVertex = (at) => texture(noise, at).level(0);

/** 0 to 1: how tall the tuft at a place is. */
export const tuftAt = (at, look) => look(at.div(14)).g;
/** 0 to 1: gusts that run over the meadow. */
export const gustAt = (at, look) => smoothstep(0.45, 0.8, look(at.div(260).sub(vec2(time.mul(0.022), time.mul(0.013)))).b).mul(wind);
/** 0 to 1: the shadow of clouds. */
const cloudAt = (at, look) => smoothstep(0.42, 0.62, look(at.div(1900).add(vec2(time.mul(0.0012), 0))).a);

/**
 * Color of grass. `share` is how high on a blade: 0 the root in the dark between the others, 1 the tip.
 * `up` is the ground's normal, also for a blade: with its own each blade would flicker, and far away nobody could tell their mean.
 */
export function grassColor({ at, share, up, toEye, look = plain }) {
  const dry = smoothstep(0.3, 0.75, look(at.div(330)).r);
  const tip = mix(vec3(0.2, 0.31, 0.055), vec3(0.47, 0.41, 0.14), dry).mul(look(at.div(37)).b.mul(0.5).add(0.75));
  const root = tip.mul(vec3(0.3, 0.3, 0.25));
  const base = mix(root, tip, share);
  const lit = up.dot(sun).mul(0.45).add(0.5).clamp(0, 1).mul(cloudAt(at, look).mul(0.45).add(0.55));
  // Light falls into the grass from above, so less of it reaches the roots.
  const deep = share.mul(0.55).add(0.45);
  // Against the sun the tips let light through; bent by a gust they show their pale side.
  const through = pow(clamp(toEye.dot(sun).negate(), 0, 1), float(3)).mul(share).mul(0.9);
  const sheen = gustAt(at, look).mul(share).mul(0.45);
  return base.mul(vec3(0.42, 0.55, 0.72).mul(deep).add(vec3(3.1, 2.75, 2.1).mul(lit).mul(deep).mul(through.add(sheen).add(1))));
}
