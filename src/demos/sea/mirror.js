/** What the water reflects besides the sky: the picture before this one, searched along the reflected ray. */
import * as THREE from "three/webgpu";
import { Break, dot, float, Fn, fract, If, log2, Loop, max, min, perspectiveDepthToViewZ, screenCoordinate, screenUV, select, smoothstep, step, texture, uniform, vec2, vec4 } from "three/tsl";

const SMALLER = 2; // the copy has half as many pixels along each side
const LOOKS = 40; // places to look at along the ray
const HALVINGS = 5; // steps to narrow down the place where it hits something
const SKY = 60_000; // meters; half floats end soon after

export class Mirror {
  on = true;
  #copy = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  #quad = new THREE.QuadMesh(new THREE.NodeMaterial());
  #texel = uniform(new THREE.Vector2());
  #height = uniform(1);
  #works = uniform(0);
  /** World to clip space of the picture that was copied, not of the one being drawn. */
  #toClip = uniform(new THREE.Matrix4());
  /** Turns a spot of the copy and its distance into a height: per meter of distance across, up and ahead, and the height of the eye. */
  #toHeight = uniform(new THREE.Vector4());

  /** `picture` is the render target of the scene, with a depth texture. */
  constructor(picture, camera) {
    const distance = (at) => perspectiveDepthToViewZ(texture(picture.depthTexture, at).r, float(camera.near), float(camera.far)).negate();
    const [a, b] = [this.#texel.mul(0.5), this.#texel.mul(vec2(0.5, -0.5))];
    // Color, and the distance of the nearest of four pixels. With their average, thin posts would have holes.
    const nearest = min(min(distance(screenUV.add(a)), distance(screenUV.sub(a))), min(distance(screenUV.add(b)), distance(screenUV.sub(b))));
    Object.assign(this.#quad.material, { depthTest: false, depthWrite: false, fragmentNode: vec4(texture(picture.texture, screenUV).rgb, min(nearest, SKY)) });
  }

  /** Call it after the scene has been drawn into `picture`. */
  take(renderer, picture, camera) {
    this.#works.value = this.on ? 1 : 0;
    if (!this.on) return;
    const [width, height] = [Math.ceil(picture.width / SMALLER), Math.ceil(picture.height / SMALLER)];
    if (this.#copy.width !== width || this.#copy.height !== height) this.#copy.setSize(width, height);
    this.#texel.value.set(1 / picture.width, 1 / picture.height);
    this.#height.value = height;
    renderer.setRenderTarget(this.#copy);
    this.#quad.render(renderer);
    renderer.setRenderTarget(null);
    this.#toClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const [m, p] = [camera.matrixWorld.elements, camera.projectionMatrixInverse.elements];
    this.#toHeight.value.set(m[1] * p[0], m[5] * p[5], -m[9], m[13]);
  }

  /**
   * Color seen from `place` along `way` (world space), and in alpha how much of it is known.
   * `rough`: slope of the waves finer than a pixel. Only things higher than `above` count, or waves would reflect waves.
   */
  seen = Fn(([place, way, rough, above]) => {
    const result = vec4(0).toVar();
    const start = this.#toClip.mul(vec4(place, 1)).toVar();
    const end = this.#toClip.mul(vec4(way, 0)).toVar(); // the point the ray runs to, infinitely far away
    const spot = (clip) => vec2(clip.x, clip.y.negate()).div(clip.w).mul(0.5).add(0.5);
    const distanceAt = (at) => texture(this.#copy.texture, at).level(0).w;
    If(this.#works.greaterThan(0).and(start.w.greaterThan(0.1)).and(end.w.greaterThan(0.02)), () => {
      const from = spot(start).toVar();
      const along = spot(end).sub(from).toVar();
      along.addAssign(vec2(1e-5)); // never exactly 0
      const edge = max(from.negate().div(along), from.oneMinus().div(along)).toVar();
      const last = min(0.9995, min(edge.x, edge.y)).toVar(); // stop at the edge of the picture, so that every look counts
      const at = (share) => from.add(along.mul(share));
      const rayAt = (share) => start.w.div(share.oneMinus()); // distance of the ray after this share of its way across the screen
      const heightAt = (uv, distance) => {
        const h = this.#toHeight;
        return h.x.mul(uv.x.mul(2).sub(1)).add(h.y.mul(uv.y.mul(-2).add(1))).add(h.z).mul(distance).add(h.w);
      };
      // Every pixel starts somewhere else: grain is less visible than steps.
      const jitter = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const [before, now, hit] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
      Loop(LOOKS, ({ i }) => {
        now.assign(float(i).add(jitter).add(0.3).div(LOOKS + 0.3).pow(1.4).mul(last)); // closer together near the water
        const there = distanceAt(at(now)).toVar();
        const isBehind = rayAt(now).greaterThan(there.mul(1.003).add(0.05));
        const wasBefore = rayAt(before).lessThan(there.mul(1.05).add(0.5)); // or it passes behind the thing
        const isHigh = heightAt(at(now), there).greaterThan(above.add(there.mul(0.002)));
        If(there.lessThan(SKY * 0.98).and(isBehind).and(wasBefore).and(isHigh), () => {
          hit.assign(1);
          Break();
        });
        before.assign(now);
      });
      If(hit.greaterThan(0), () => {
        Loop(HALVINGS, () => {
          const middle = before.add(now).mul(0.5).toVar();
          const isBehind = rayAt(middle).greaterThan(distanceAt(at(middle))).toVar();
          before.assign(select(isBehind, before, middle));
          now.assign(select(isBehind, middle, now));
        });
        const found = at(now).toVar();
        const there = distanceAt(found).toVar();
        const fits = step(rayAt(now).sub(there), there.mul(0.06).add(0.8));
        const inside = smoothstep(0, 0.09, min(found, found.oneMinus())); // nobody knows what is outside of the picture: fade
        const blur = log2(max(1, along.mul(now).length().mul(this.#height).mul(rough).mul(2))).min(5);
        result.assign(vec4(texture(this.#copy.texture, found).level(blur).rgb, fits.mul(inside.x).mul(inside.y)));
      });
    });
    return result;
  });
}
