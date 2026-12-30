/**
 * TAAU of three.js joins 40 frames, and moves the old picture along by reading it between its pixels. Standing still that is perfect. While one drives,
 * each of the 40 reads blurs a little more, until gravel is mush. Three changes keep it sharp in motion.
 */
import { float, Fn, floor, ivec2, mix, perspectiveDepthToViewZ, reference, screenCoordinate, screenUV, select, smoothstep, textureSize, uniform, vec2, vec4 } from "three/tsl";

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
  /** 1: what has just come into view is filled with a soft mix of its surroundings. */
  fill: uniform(1),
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

/**
 * What was hidden a moment ago has no past, so it gets a single sample: dark specks beside every post that passes. This softens those spots, and only those,
 * before the frames are joined. `node`: gives the node of TAAU, which knows how deep everything was in the last frame.
 */
export const filled = (color, depth, velocity, camera, node) => Fn(() => {
  const [near, far] = [reference("near", "float", camera), reference("far", "float", camera)];
  const away = (value) => perspectiveDepthToViewZ(value, near, far).negate();
  const at = ivec2(screenCoordinate.xy).toVar();
  const uv = screenUV.sub(velocity.load(at).xy.mul(vec2(0.5, -0.5))).toVar();
  const [now, before] = [away(depth.load(at).r).toVar(), away(node()._reprojection.previousDepthNode.sample(uv).r).toVar()];
  const isNew = now.sub(before).greaterThan(now.mul(0.03));
  const soft = vec4(0).toVar();
  const last = ivec2(textureSize(color, 0)).sub(1);
  for (const [x, y, weight] of [[0, 0, 4], [1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]]) {
    const beside = at.add(ivec2(x, y)).clamp(ivec2(0), last).toVar();
    // Not from the post that has just moved away, or its color runs out.
    const share = away(depth.load(beside).r).greaterThan(now.mul(0.97)).select(weight, 0).toVar();
    soft.addAssign(vec4(color.load(beside).rgb.min(8), 1).mul(share));
  }
  return mix(color.load(at), vec4(soft.rgb.div(soft.a.max(1)), 1), isNew.select(1, 0).mul(tuning.fill));
})();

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
