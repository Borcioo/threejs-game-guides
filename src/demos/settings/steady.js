/**
 * TAAU of three.js joins 40 frames, and moves the old picture along by reading it between its pixels. Standing still that is perfect. While one drives,
 * each of the 40 reads blurs a little more, until gravel is mush. Three changes keep it sharp in motion.
 */
import { float, Fn, floor, mix, screenUV, select, smoothstep, textureSize, uniform, vec2, vec4 } from "three/tsl";

/** What can be tuned while it runs. A game would have these as fixed numbers. */
export const tuning = {
  /** Weight of the newest frame where nothing moves, and where something does. 0.05 joins about 20 frames, 0.3 about 5. */
  still: uniform(0.05),
  moving: uniform(0.3),
  /** 1: the last picture is read along a curve, 0: straight between its pixels, as three.js does it. */
  curve: uniform(1),
  /** For three.js 0 is the strongest and 2 the weakest. */
  sharpness: uniform(0.6),
  /** 1: where something moves, a shown pixel looks as far around as the drawn pixels are apart. */
  wide: uniform(1),
};

/** Reads the last picture along a curve through 4 x 4 pixels (Catmull-Rom) instead of a straight line through 2 x 2: that hardly blurs. Five reads do it. */
function readsAlongCurve(history) {
  const { sample } = history;
  const read = (x, y) => sample.call(history, vec2(x, y));
  const curve = Fn(([uv]) => {
    const size = vec2(textureSize(history, 0)).toVar();
    const spot = uv.mul(size).toVar();
    const middle = floor(spot.sub(0.5)).add(0.5).toVar();
    const f = spot.sub(middle).toVar();
    const first = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)).toVar();
    const second = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1).toVar();
    const last = f.mul(f).mul(f.mul(0.5).sub(0.5)).toVar();
    // The two in the middle are read at once, at the point between them that weighs them right.
    const both = vec2(1).sub(first).sub(last).toVar();
    const before = middle.sub(1).div(size).toVar();
    const between = middle.add(both.sub(second).div(both)).div(size).toVar();
    const after = middle.add(2).div(size).toVar();
    const [sum, weights] = [vec4(0).toVar(), float(0).toVar()];
    for (const [x, y, weight] of [
      [between.x, between.y, both.x.mul(both.y)],
      [between.x, before.y, both.x.mul(first.y)],
      [before.x, between.y, first.x.mul(both.y)],
      [after.x, between.y, last.x.mul(both.y)],
      [between.x, after.y, both.x.mul(last.y)],
    ]) {
      sum.addAssign(read(x, y).mul(weight));
      weights.addAssign(weight);
    }
    // The curve can swing below 0 beside something bright.
    return sum.div(weights).max(0);
  });
  history.sample = (uv) => select(tuning.curve.greaterThan(0.5), curve(uv), sample.call(history, uv));
}

/** Changes a node made by `taau()`, before its first frame. `velocity`: the texture that it got as well. */
export function steady(node, velocity) {
  // Not public in r188: look here first after an update of three.js.
  readsAlongCurve(node._historyTextureNode);
  // Where a spot moves by half a drawn pixel or more, few frames are joined. The node only multiplies with this, so it may differ from pixel to pixel.
  const moved = velocity.sample(screenUV).xy.mul(vec2(textureSize(velocity, 0))).mul(0.5).length();
  const moves = smoothstep(0.05, 0.5, moved);
  node.currentFrameWeight = mix(tuning.still, tuning.moving, moves);
  // For a shown pixel, the node takes drawn ones close by only: with many frames there is always one. With 5 there isn't, and a fine grid shows up on the
  // ground. It asks the last picture for its size to find out how close, so for what moves we answer with the smaller size of the drawn one.
  const [shown, drawn] = [vec2(textureSize(node._historyTextureNode, 0)), vec2(textureSize(velocity, 0))];
  node._historyTextureNode.size = () => mix(shown, drawn, moves.mul(tuning.wide));
  return node;
}
