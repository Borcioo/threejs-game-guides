/** Makes the land look like a model on a table: in a photo taken from near, only a narrow band is sharp. */
import { abs, clamp, cos, float, Fn, If, interleavedGradientNoise, Loop, max, pass, perspectiveDepthToViewZ, screenCoordinate, screenSize, screenUV, sin, smoothstep, sqrt, uniform, vec2, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

const TAPS = 40;
/** The largest blur, as a share of the height of the picture. */
const WIDEST = 0.017;

export function makeLens(renderer, scene, camera) {
  /** How far away it is sharp, and how strong the blur is. */
  const [focus, strength] = [uniform(1), uniform(1)];
  const picture = pass(scene, camera);
  const color = picture.getTextureNode();
  const depth = picture.getTextureNode("depth");
  const near = uniform(0).onRenderUpdate(() => camera.near);
  const end = uniform(1).onRenderUpdate(() => camera.far);

  /** Radius of the blur at a place, below 0 for what lies in front of the sharp band. */
  const blurAt = (at) => {
    const share = perspectiveDepthToViewZ(depth.sample(at).r, near, end).negate().div(focus).toVar();
    return clamp(max(0, share.sub(1.1)).sub(max(0, float(0.92).sub(share))).mul(0.11), -WIDEST, WIDEST).mul(strength);
  };
  const shown = Fn(() => {
    const own = blurAt(screenUV).toVar();
    const sum = color.sample(screenUV).rgb.toVar();
    const count = float(1).toVar();
    const turn = interleavedGradientNoise(screenCoordinate.xy).mul(6.283).toVar();
    If(abs(own).mul(screenSize.y).greaterThan(0.6), () => {
      Loop(TAPS, ({ i }) => {
        // Points on a spiral are spread evenly over a disk.
        const far = sqrt(float(i).add(0.5).div(TAPS)).mul(abs(own)).toVar();
        const angle = float(i).mul(2.39996).add(turn);
        const at = screenUV.add(vec2(cos(angle).mul(screenSize.y).div(screenSize.x), sin(angle)).mul(far)).toVar();
        // What is sharp doesn't run into the blur beside it.
        const share = smoothstep(far.sub(0.001), far.add(0.001), abs(blurAt(at))).toVar();
        sum.addAssign(color.sample(at).rgb.mul(share));
        count.addAssign(share);
      });
    });
    const aside = screenUV.sub(0.5).toVar();
    return vec4(sum.div(count).mul(smoothstep(0.12, 0.8, aside.dot(aside).mul(1.4)).mul(strength).mul(0.5).oneMinus()), 1);
  });
  const pipeline = new THREE.RenderPipeline(renderer, shown());
  return { pipeline, focus, strength };
}
