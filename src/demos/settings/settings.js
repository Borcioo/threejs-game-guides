/** Every setting stands for itself. A level is nothing but a set of values, so a player can start from one and change a single thing. */
export const LEVELS = {
  ultra: { scale: 100, smoothing: "msaa", shadows: 4096, grass: 100 },
  high: { scale: 100, smoothing: "msaa", shadows: 2048, grass: 70 },
  medium: { scale: 100, smoothing: "fxaa", shadows: 2048, grass: 50 },
  low: { scale: 67, smoothing: "taau", shadows: 1024, grass: 40 },
  lowest: { scale: 50, smoothing: "taau", shadows: 0, grass: 20 },
};

/** The level whose values are all chosen, or "own" for a mix. Never kept as a value of its own: then it could contradict the others. */
export const levelOf = (values) => Object.keys(LEVELS).find((name) => Object.entries(LEVELS[name]).every(([key, value]) => values[key] === value)) ?? "own";

/** The highest level that leaves the card some rest. `costs`: milliseconds by level; `room`: milliseconds that a frame may take. */
export const suggest = (costs, room) => Object.keys(LEVELS).find((name) => costs[name] !== null && costs[name] < 0.7 * room) ?? "lowest";

/**
 * Lowers the resolution while the graphics card is too slow, and raises it again. Ask it once per measured block of frames, not once per frame.
 * `busy`: share of the frame that the card works. If the processor is what is slow, the card has time to spare, and nothing gets blurred for nothing.
 */
export class Adapt {
  share = 1;
  #calm = 0;
  next(busy) {
    if (busy > 0.92) {
      this.share = Math.max(0.5, this.share * 0.88);
      this.#calm = 0;
    } else if (busy < 0.62) {
      // Slower up than down, or it would swing between two values forever.
      if (++this.#calm >= 4) [this.share, this.#calm] = [Math.min(1, this.share * 1.07), 0];
    } else this.#calm = 0;
    return this.share;
  }
}
