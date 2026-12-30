/** Effects on a finished frame, in the order in which they have to come. Each can be left out, and then costs nothing. */
import * as THREE from "three/webgpu";
import { exp, float, int, interleavedGradientNoise, luminance, mix, mrt, output, pass, perspectiveDepthToViewZ, reference, renderOutput, rtt, screenCoordinate, screenUV, smoothstep, time, uniform, vec2, vec3, vec4, velocity } from "three/tsl";
import { boxBlur } from "three/addons/tsl/display/boxBlur.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { chromaticAberration } from "three/addons/tsl/display/ChromaticAberrationNode.js";
import { dof } from "three/addons/tsl/display/DepthOfFieldNode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { motionBlur } from "three/addons/tsl/display/MotionBlur.js";
import { radialBlur } from "three/addons/tsl/display/radialBlur.js";
import { sharpen } from "three/addons/tsl/display/SharpenNode.js";
import { sss } from "three/addons/tsl/display/SSSNode.js";

/** All there are, in this order. */
export const EFFECTS = ["hollows", "contact", "rays", "focus", "blur", "glow", "sharp", "fringes", "corners", "grain"];

/** `on`: a set of names. `sun`: the light. `shutter`: seconds that the film is exposed, divided by those of a frame. */
export function makeEffects(renderer, scene, camera, sun, on, shutter) {
  const drawn = pass(scene, camera);
  drawn.setMRT(mrt(on.has("blur") ? { output, velocity } : { output }));
  const depth = drawn.getTextureNode("depth");
  const made = [drawn];
  const keep = (node) => {
    made.push(node);
    return node;
  };
  /** A step that others want to read at several places. */
  const step = (node, options = {}) => keep(rtt(node, null, null, { type: THREE.HalfFloatType, ...options }));
  let picture = drawn.getTextureNode("output");

  // 1. What belongs to the light comes first, before anything is blurred.
  if (on.has("hollows")) {
    const hollows = keep(ao(depth, null, camera));
    hollows.resolutionScale = 0.5;
    hollows.radius.value = 0.6;
    hollows.thickness.value = 0.6;
    hollows.scale.value = 1.3;
    // Half as large as the page, so it is noisy: a small blur hides that.
    const soft = step(boxBlur(hollows.getTextureNode(), { size: int(2), separation: int(1) }), { resolutionScale: 0.5, type: THREE.UnsignedByteType });
    // Light from the sun reaches into corners, that from the sky doesn't. So bright spots keep most of theirs.
    picture = vec4(picture.rgb.mul(mix(soft.r, 1, smoothstep(0.6, 2.5, luminance(picture.rgb)).mul(0.7))), 1);
  }
  if (on.has("contact")) {
    const short = keep(sss(depth, camera, sun));
    short.maxDistance.value = 0.35;
    short.thickness.value = 0.06;
    short.quality.value = 0.4;
    // It takes away sunlight, so only from what the sun shines on. By its brightness that is a guess; the light itself would know.
    const lit = smoothstep(0.06, 0.16, luminance(picture.rgb));
    picture = vec4(picture.rgb.mul(mix(1, short.getTextureNode().r.mul(0.65).add(0.35), lit)), 1);
  }

  // 2. Light in the air.
  const place = uniform(new THREE.Vector2());
  const facing = uniform(0);
  if (on.has("rays")) {
    // Only the bright part of the sky shines. What stands in front of it cuts pieces out, and the blur pulls those into stripes away from the sun.
    const sky = step(vec4(drawn.getTextureNode("output").rgb.sub(1.7).max(0).mul(depth.r.greaterThanEqual(1).select(1, 0)).min(20), 1), { resolutionScale: 0.25 });
    const stripes = step(radialBlur(sky, { center: place, count: int(32), decay: float(0.97), weight: float(1), exposure: float(1.6) }), { resolutionScale: 0.25 });
    const near = exp(screenUV.sub(place).mul(vec2(1.6, 1)).length().mul(-1.6));
    picture = vec4(picture.rgb.add(stripes.rgb.mul(vec3(0.2, 0.15, 0.1)).mul(near).mul(facing)), 1);
  }

  // 3. What the lens and the shutter do.
  if (on.has("focus")) {
    const [near, far] = [reference("near", "float", camera), reference("far", "float", camera)];
    picture = keep(dof(step(picture), perspectiveDepthToViewZ(depth, near, far), 9, 14, 3.2));
  }
  if (on.has("blur")) picture = motionBlur(step(picture), drawn.getTextureNode("velocity").xy.mul(vec2(0.5, -0.5)).mul(shutter), int(10));
  if (on.has("glow")) {
    const base = step(picture);
    picture = vec4(base.rgb.add(keep(bloom(base, 0.35, 0.5, 1.6)).rgb), 1);
  }

  // 4. From light to colors of the screen, and smooth edges.
  const eight = { type: THREE.UnsignedByteType };
  picture = keep(fxaa(step(renderOutput(vec4(picture.rgb, 1)), eight)));

  // 5. What happens to the finished picture.
  if (on.has("sharp")) picture = keep(sharpen(step(picture, eight), 0.8));
  if (on.has("fringes")) picture = chromaticAberration(step(picture, eight), 0.35, vec2(0.5), 1);
  if (on.has("corners")) picture = vec4(picture.rgb.mul(smoothstep(0.85, 0.3, screenUV.sub(0.5).length()).mul(0.5).add(0.5)), 1);
  if (on.has("grain")) {
    // Another pattern in each frame. In the middle tones most, as on film.
    const speck = interleavedGradientNoise(screenCoordinate.xy.add(time.mul(60).floor().mod(64).mul(5.588238))).sub(0.5);
    const tone = luminance(picture.rgb);
    picture = vec4(picture.rgb.add(speck.mul(tone.mul(tone.oneMinus()).mul(4)).mul(0.09)), 1);
  }

  const pipeline = new THREE.RenderPipeline(renderer, picture);
  // Done by hand in step 4, so not once more.
  pipeline.outputColorTransform = false;
  const spot = new THREE.Vector3();
  return {
    render() {
      // Where the sun stands in the picture. Behind the camera there are no rays.
      spot.copy(sun.position).sub(sun.target.position).normalize();
      facing.value = Math.max(0, -spot.dot(camera.getWorldDirection(new THREE.Vector3()).negate())) ** 2;
      spot.multiplyScalar(100).add(camera.position).project(camera);
      place.value.set(spot.x / 2 + 0.5, 0.5 - spot.y / 2);
      pipeline.render();
    },
    dispose() {
      for (const node of made) node.dispose?.();
      pipeline.dispose();
    },
  };
}
