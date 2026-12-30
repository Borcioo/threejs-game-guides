/** The ground: bare, painted in one color, or a shader that looks as if grass stood there. */
import * as THREE from "three/webgpu";
import { Break, cameraPosition, dFdx, dFdy, float, Fn, If, int, Loop, mix, normalize, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { grassColor, heightAt, noise, plain, TALL, upAt } from "./meadow.js";

const STEPS = 7;

export function makeGround(reach, blades) {
  const material = new THREE.MeshBasicNodeMaterial();
  /** 0 bare earth, 1 one green, 2 the shader. */
  const way = uniform(2);
  const depth = uniform(1);

  const at = positionWorld.xz;
  const toEye = normalize(cameraPosition.sub(positionWorld));
  const up = upAt(at);
  const steep = up.dot(toEye).max(0.03);

  /** How high on the blades the eye ends, on average. Flat over the meadow it sees tips only; from above it looks down to the roots. */
  const mean = float(0.74).sub(steep.div(steep.add(0.42)).mul(0.7));

  /** The way of the look through the tufts: where it first meets one, and how high. */
  const met = Fn(() => {
    const [across, along] = [dFdx(at).div(14), dFdy(at).div(14)];
    // So far before this spot the look goes in at the tips.
    const back = toEye.xz.mul(float(TALL).div(steep.max(0.14))).toVar();
    const high = float(0).toVar();
    // How far the look was above the tufts one step before: where the two lines cross lies between the steps.
    const above = float(0.5).toVar();
    Loop({ start: int(0), end: int(STEPS) }, ({ i }) => {
      const now = float(1).sub(float(i).add(0.5).div(STEPS));
      const tuft = texture(noise, at.add(back.mul(now)).div(14)).grad(across, along).g.mul(0.9).add(0.12);
      const under = tuft.sub(now);
      If(under.greaterThan(0), () => {
        high.assign(now.add(under.div(under.add(above)).div(STEPS)));
        Break();
      });
      above.assign(under.negate());
    });
    return high;
  });

  material.colorNode = Fn(() => {
    const away = positionWorld.xz.sub(cameraPosition.xz).length();
    const earth = vec3(0.2, 0.14, 0.085).mul(plain(at.div(9)).r.mul(0.5).add(0.75)).mul(up.dot(vec3(-0.62, 0.42, -0.66)).mul(0.6).add(0.6)).mul(2.2);
    const color = earth.toVar();
    If(way.greaterThan(1.5), () => {
      const share = mean.toVar();
      If(depth.greaterThan(0.5), () => {
        // Far away a tuft is smaller than a pixel: the mean is all that is left, and the steps are not needed.
        const part = smoothstep(260, 120, away).toVar();
        If(part.greaterThan(0), () => {
          share.addAssign(met().sub(0.62).mul(0.75).mul(part));
        });
      });
      // Between real blades one looks at the roots.
      const own = mix(1, smoothstep(reach.mul(0.35), reach.mul(0.85), away), blades);
      color.assign(grassColor({ at, share: share.clamp(0, 1).mul(own.mul(0.88).add(0.12)), up, toEye }));
    }).ElseIf(way.greaterThan(0.5), () => {
      color.assign(vec3(0.3, 0.36, 0.1).mul(up.dot(vec3(-0.62, 0.42, -0.66)).mul(0.8).add(0.75)));
    });
    return color;
  })();

  const shape = new THREE.PlaneGeometry(1500, 1500, 420, 420).rotateX(-Math.PI / 2);
  const corner = shape.getAttribute("position");
  for (let i = 0; i < corner.count; i++) corner.setY(i, heightAt(corner.getX(i), corner.getZ(i)));
  shape.computeBoundingSphere();
  return { mesh: new THREE.Mesh(shape, material), way, depth };
}
