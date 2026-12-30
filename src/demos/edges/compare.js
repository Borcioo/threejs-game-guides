/** Two ways to smooth edges beside each other, and what each does wrong against a picture with many more samples. */
import * as THREE from "three/webgpu";
import { abs, luminance, max, mix, screenUV, select, step, texture, uniform, vec3, vec4 } from "three/tsl";

/** A picture of this frame and of the one before, for whatever draws into it. */
class Two {
  now = new THREE.RenderTarget(1, 1, { depthBuffer: false, type: THREE.UnsignedByteType });
  before = this.now.clone();
  nodes = { now: texture(this.now.texture), before: texture(this.before.texture) };
  /** Draws the next frame. */
  draw(renderer, width, height, render) {
    [this.now, this.before] = [this.before, this.now];
    if (this.now.width !== width || this.now.height !== height) this.now.setSize(width, height);
    this.nodes.now.value = this.now.texture;
    this.nodes.before.value = this.before.texture;
    renderer.setRenderTarget(this.now);
    render();
    renderer.setRenderTarget(null);
  }
}

export class Compare {
  left = new Two();
  right = new Two();
  /** Drawn with 2 x 2 pixels for each of the page and 4 samples in each: 16 looks. */
  truth = new Two();
  split = uniform(0.5);
  /** 0: the pictures, 1: how far they are from the truth, 2: how much they flicker. */
  view = uniform(0, "int");
  #pipeline;

  constructor(renderer) {
    this.renderer = renderer;
    const side = (now) => select(screenUV.x.lessThan(this.split), this.left.nodes[now].sample(screenUV), this.right.nodes[now].sample(screenUV)).rgb;
    const [now, before] = [side("now"), side("before")];
    const [true_, trueBefore] = [this.truth.nodes.now.sample(screenUV).rgb, this.truth.nodes.before.sample(screenUV).rgb];
    const error = luminance(abs(now.sub(true_)));
    // What changes from frame to frame in the true picture is movement. What changes beyond that is flicker.
    const flicker = luminance(abs(now.sub(before).sub(true_.sub(trueBefore))));
    const heat = (value) => mix(vec3(0.03, 0.05, 0.08), vec3(1, 0.72, 0.2), value.mul(5).clamp(0, 1)).add(vec3(1).mul(value.mul(5).sub(1).clamp(0, 1).mul(0.6)));
    const shown = select(this.view.equal(0), now, heat(select(this.view.equal(1), error, flicker)));
    const line = step(abs(screenUV.x.sub(this.split)), 0.0012);
    this.#pipeline = new THREE.RenderPipeline(renderer, vec4(max(shown, line.mul(0.95)), 1));
    // The pictures have the colors of the screen already.
    this.#pipeline.outputColorTransform = false;
  }

  show() {
    this.#pipeline.render();
  }
}

/** Brightness of each pixel of a picture, 0 to 255. */
export async function brightness(renderer, target) {
  const { width, height } = target;
  const data = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
  // WebGPU may fill up each row to a multiple of 256 bytes.
  const row = data.length === 4 * width * height ? 4 * width : Math.ceil((4 * width) / 256) * 256;
  const grey = new Float32Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * row + 4 * x;
    grey[y * width + x] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  }
  return grey;
}
/** Root of the mean square: large mistakes count more than many tiny ones. */
export const apart = (difference, count) => {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += difference(i) ** 2;
  return Math.sqrt(sum / count);
};
