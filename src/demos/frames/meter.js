/** Where the time of a frame goes: processor, graphics card, bytes sent. Works with both backends of WebGPURenderer. */
import { GPUTimer } from "three/webgpu";

/** Calls `note(bytes)` for everything that three.js copies to the graphics card. Returns a function that takes the hook out again. */
export function watchUploads(renderer, note) {
  const { device, gl } = renderer.backend;
  // `data` is an ArrayBuffer (counted in bytes) or a typed array (counted in elements).
  const bytesOf = (data, from = 0, count = undefined) => (count === undefined ? (data.byteLength ?? 0) - from * (data.BYTES_PER_ELEMENT ?? 1) : count * (data.BYTES_PER_ELEMENT ?? 1));
  const hooks = device
    ? [[device.queue, "writeBuffer", ([, , data, from, count]) => bytesOf(data, from, count)]]
    : [[gl, "bufferSubData", ([, , data, from, count]) => bytesOf(data, from, count || undefined)]];
  const undo = hooks.map(([owner, name, count]) => {
    const own = owner[name];
    owner[name] = function (...given) {
      note(count(given));
      return own.apply(this, given);
    };
    return () => (owner[name] = own);
  });
  return () => undo.forEach((back) => back());
}

const KEPT = 240;

/** Keeps the last frames. Call `frame(now, draw)` once per frame, from `requestAnimationFrame`. */
export class Meter {
  /** `{ gap, cpu, gpu, sent }` in milliseconds and bytes, oldest first. `gpu` is null until the card has answered, and stays null where the browser doesn't tell. */
  frames = [];
  #timer;
  #last = null;
  #waiting = 0;
  #sent = 0;

  constructor(renderer) {
    this.#timer = new GPUTimer(renderer);
    watchUploads(renderer, (bytes) => (this.#sent += bytes));
  }

  frame(now, draw) {
    const entry = { gap: this.#last === null ? null : now - this.#last, cpu: 0, gpu: null, sent: 0 };
    this.#last = now;
    this.#sent = 0;
    const start = performance.now();
    // The answer comes some frames later. Don't pile up questions on a card that can't keep up.
    const asks = this.#waiting < 4;
    if (asks) this.#timer.begin();
    draw();
    if (asks) {
      this.#waiting++;
      this.#timer
        .end()
        .then((time) => (entry.gpu = time?.delta ?? null), () => {})
        .finally(() => this.#waiting--);
    }
    entry.cpu = performance.now() - start;
    entry.sent = this.#sent;
    this.frames.push(entry);
    if (this.frames.length > KEPT) this.frames.shift();
  }

  /** After a pause or a change of the scene, old frames would only mislead. */
  forget() {
    this.frames = [];
    this.#last = null;
  }

  /** What the frames have in common, or null while there are too few. */
  summary() {
    if (this.frames.length < 30) return null;
    const of = (name) => this.frames.map((frame) => frame[name]).filter((value) => value !== null).sort((a, b) => a - b);
    const middle = (values) => values[values.length >> 1] ?? null;
    const [gaps, cpu, gpu, sent] = ["gap", "cpu", "gpu", "sent"].map(of);
    const [gap, own, card] = [gaps, cpu, gpu].map(middle);
    return { gap, cpu: own, gpu: card, sent: middle(sent), longest: gaps.at(-1), limit: limitOf(gap, own, card) };
  }
}

/** Whoever works through most of the frame sets the pace. If nobody does, the screen does. */
export function limitOf(gap, cpu, gpu) {
  const isBusy = (time) => time !== null && time > 0.85 * gap;
  if (isBusy(cpu) && isBusy(gpu)) return "both";
  if (isBusy(cpu)) return "processor";
  if (isBusy(gpu)) return "graphics card";
  // Without times of the card this can't be told apart from a slow card.
  return gpu === null && gap > 18 ? "unknown" : "screen";
}
