/** From the scene to the page: drawn with fewer pixels or not, smoothed in one of three ways, and always shown at full size. */
import * as THREE from "three/webgpu";
import { mrt, output, pass, renderOutput, rtt, velocity } from "three/tsl";
import { fsr1 } from "three/addons/tsl/display/FSR1Node.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { sharpen } from "three/addons/tsl/display/SharpenNode.js";
import { taau } from "three/addons/tsl/display/TAAUNode.js";
import { filled, steady, tuning } from "./steady.js";

/** `values`: `scale` in percent, `smoothing` ("none", "fxaa", "msaa", "taau") and `upscaler` ("stretch" or "fsr1", for all but "taau"). */
export function makePicture(renderer, scene, camera, { scale, smoothing, upscaler, isSteady = true }) {
  const share = scale / 100;
  const drawn = pass(scene, camera, { samples: smoothing === "msaa" ? 4 : 0 });
  drawn.setResolutionScale(share);
  const pipeline = new THREE.RenderPipeline(renderer);
  const made = [drawn];
  /** Those that have the size of the page at any resolution. */
  const full = [];
  const large = (node) => {
    full.push(node);
    return node;
  };
  const keep = (node) => {
    made.push(node);
    return node;
  };

  if (smoothing === "taau") {
    // It smooths and enlarges in one step. For that it wants to know how far each pixel has moved.
    drawn.setMRT(mrt({ output, velocity }));
    const moves = drawn.getTextureNode("velocity");
    const [colors, depth] = [drawn.getTextureNode("output"), drawn.getTextureNode("depth")];
    let joined;
    const source = isSteady ? keep(rtt(filled(colors, depth, moves, camera, () => joined), null, null, { resolutionScale: share, type: THREE.HalfFloatType })) : colors;
    joined = keep(taau(source, depth, moves, camera));
    if (isSteady) steady(joined, moves);
    pipeline.outputColorTransform = false;
    // What joining has softened is sharpened a little, in the colors of the screen.
    pipeline.outputNode = isSteady ? large(sharpen(large(rtt(renderOutput(joined), null, null, { type: THREE.UnsignedByteType })), tuning.sharpness)) : renderOutput(joined);
  } else {
    // FXAA and FSR 1 want the colors as the screen gets them. So the output step comes first, and must not come twice.
    pipeline.outputColorTransform = false;
    const sized = { resolutionScale: share, type: THREE.UnsignedByteType };
    let picture = keep(rtt(renderOutput(drawn), null, null, sized));
    if (smoothing === "fxaa") picture = keep(rtt(keep(fxaa(picture)), null, null, sized));
    if (upscaler === "fsr1" && share < 1) picture = keep(fsr1(picture, 0.4));
    pipeline.outputNode = picture;
  }

  return {
    render: () => pipeline.render(),
    /** Only the size changes: no shader has to be made. */
    rescale(percent) {
      for (const node of made) node.setResolutionScale?.(percent / 100);
    },
    dispose() {
      for (const node of [...made, ...full]) node.dispose?.();
      pipeline.dispose();
    },
  };
}

/** What can be changed on a finished picture. All else needs a new one. */
export const needsNew = (before, now) => before.smoothing !== now.smoothing || before.upscaler !== now.upscaler || before.isSteady !== now.isSteady || (now.upscaler === "fsr1" && (before.scale < 100) !== (now.scale < 100));
