/** The air between the eye and what is drawn, and the sky behind it. Both take their color from the same place. */
import * as THREE from "three/webgpu";
import { cameraPosition, clamp, dot, exp, float, Fn, fract, floor, If, length, max, mix, normalize, output, positionWorld, select, smoothstep, step, uniform, vec2, vec3, vec4 } from "three/tsl";
import { cloudsSeen, CLOUDS } from "./clouds.js";
import { DECK, deckAlong } from "./deck.js";
import { random } from "./noise.js";

const color = () => uniform(new THREE.Color());
export const AIR = {
  sunward: color(), away: color(), top: color(), glow: color(), // the sky at the horizon below the sun and opposite, above, and around the sun
  cloudLit: color(), cloudShade: color(),
  /** Share of the light lost per meter at height 0: to clear air, by color, and to moist air. */
  clear: uniform(new THREE.Vector3(9e-6, 1.7e-5, 3.4e-5)),
  moist: uniform(5e-5),
  stars: uniform(0),
  /** 0 makes the haze as thick on the mountain as on the plain, to see the difference. */
  byHeight: uniform(1),
};
/** Air thins out by a factor of e over so many meters upwards. */
const THINS = { clear: 1200, moist: 60 };

/** Color of the sky at the horizon. Haze takes it too, so land that fades away fades into the sky behind it. */
const horizonColor = Fn(([direction]) => {
  const towards = dot(normalize(direction.xz.add(1e-4)), normalize(CLOUDS.toSun.xz)).toVar();
  const around = towards.mul(0.5).add(0.5);
  return mix(AIR.away, AIR.sunward, around.mul(around)).add(AIR.glow.mul(max(towards, 0).pow(12)).mul(0.12));
});

/** Mean density between two heights, as a share of the density at height 0. Exact, because e^(-h/s) has a simple integral. */
const meanDensity = (from, to, thins) => {
  const [a, b] = [max(from, 0).div(thins).toVar(), max(to, 0).div(thins).toVar()];
  const apart = a.sub(b).toVar();
  return select(apart.abs().lessThan(0.01), exp(a.negate()), exp(b.negate()).sub(exp(a.negate())).div(apart));
};
/** Share of the light that the air takes on a way from the eye, by color. */
const airAlong = Fn(([way]) => {
  const [from, to] = [cameraPosition.y, cameraPosition.y.add(way.y)];
  const lost = AIR.clear.mul(mix(1, meanDensity(from, to, THINS.clear), AIR.byHeight)).add(AIR.moist.mul(mix(4, meanDensity(from, to, THINS.moist), AIR.byHeight)));
  return exp(lost.mul(length(way)).negate()).oneMinus();
});
/** Puts the low clouds in front of a color. The air in front of them comes on top. */
const throughDeck = Fn(([seen, way]) => {
  const deck = deckAlong(cameraPosition, way).toVar();
  const result = seen.toVar();
  If(deck.y.greaterThan(0), () => {
    const cloud = mix(mix(DECK.shade, DECK.lit, deck.x), horizonColor(way), airAlong(way.mul(deck.z)));
    result.assign(mix(result, cloud, deck.y));
  });
  return result;
});

/** For `scene.fogNode`: every material of the scene gets haze and low clouds from here. */
const ray = positionWorld.sub(cameraPosition);
export const haze = vec4(throughDeck(mix(output.rgb, horizonColor(ray), airAlong(ray)), ray), output.a);

/** Stars in cells on the faces of a cube, so that they are round all over the sky. */
const starsIn = Fn(([direction]) => {
  const size = direction.abs().toVar();
  const onX = size.x.greaterThan(size.y).and(size.x.greaterThan(size.z));
  const onY = size.y.greaterThan(size.z);
  const at = select(onX, direction.yz.div(size.x), select(onY, direction.xz.div(size.y), direction.xy.div(size.z))).mul(70).toVar();
  const seed = floor(at).add(select(onX, 0, select(onY, 91, 182))).toVar();
  const off = fract(at).sub(0.25).sub(vec2(random(seed.add(3.1)), random(seed.add(7.7))).mul(0.5));
  return step(0.84, random(seed.add(0.5))).mul(exp(dot(off, off).mul(-260))).mul(random(seed.add(11)).pow(6).mul(2).add(0.15));
});

/** The inside of a sphere around the camera. */
export function skyMaterial() {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const direction = normalize(positionWorld.sub(cameraPosition)).toVar();
  material.colorNode = Fn(() => {
    const up = clamp(direction.y, 0, 1);
    const toSun = max(0, dot(direction, CLOUDS.toSun)).toVar();
    const sky = mix(horizonColor(direction), AIR.top, up.pow(0.5)).toVar();
    sky.addAssign(AIR.glow.mul(toSun.pow(24).mul(0.2).add(smoothstep(0.99985, 0.99993, toSun).mul(8))));
    const stars = vec3(0.85, 0.9, 1).mul(starsIn(direction)).mul(AIR.stars).mul(smoothstep(0.02, 0.3, direction.y)).toVar();
    If(direction.y.greaterThan(0), () => {
      const seen = cloudsSeen(cameraPosition, direction).toVar();
      const around = dot(normalize(direction.xz.add(1e-5)), normalize(CLOUDS.toSun.xz)).mul(0.25).add(0.75);
      const cloud = mix(AIR.cloudShade, AIR.cloudLit, clamp(seen.x.mul(around), 0, 1)).add(AIR.glow.mul(toSun.pow(12)).mul(0.15));
      sky.assign(mix(sky, cloud, seen.y));
      // A star is far brighter than the night: it would shine through a cover of nine tenths.
      stars.mulAssign(seen.y.oneMinus().pow(4));
    });
    // The low clouds are nearer than the sky.
    return throughDeck(sky.add(stars), direction.mul(60_000));
  })();
  return material;
}
