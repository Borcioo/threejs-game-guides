/** The high clouds: one flat layer that knows its place over the land. The sky and the shadows on the ground ask the same function. */
import * as THREE from "three/webgpu";
import { clamp, exp, float, Fn, If, int, Loop, max, normalize, positionWorld, smoothstep, uniform, vec2 } from "three/tsl";
import { creases, noise } from "./noise.js";

/** Height of the layer, meters. Places among the clouds are told in shares of it. */
export const CLOUDS_AT = 1600;
/** Rounder than a plane by this much, or the clouds would run together at the horizon. */
const ROUND = 0.1;
/** From where on the noise is cloud, and where it covers. */
const EDGE = { from: 0.53, to: 0.68 };
/** Tops lie higher than the foot by this share of its height, and are a little smaller. */
const [TALL, NARROWER] = [0.14, 0.05];
/** How dark thick clouds are from below, how much the sides towards the sun stand out, how much fine creases fray the edges. */
const [BELLY, RELIEF, FRAYED] = [1.1, 2.8, 0.11];
const OCTAVES = { sky: 5, shadow: 4 };
/** What the octave that the shadow leaves out adds on average. */
const LEFT_OUT = (0.5 ** OCTAVES.shadow - 0.5 ** OCTAVES.sky) / 2;

export const CLOUDS = {
  /** How far the wind has carried them, in shares of their height. If your world moves its origin, add that here too. */
  drift: uniform(new THREE.Vector2()),
  toSun: uniform(new THREE.Vector3(0, 1, 0)),
  /** Share of the sun that the thickest cloud takes. */
  dark: uniform(0.85),
  /** 1 cuts the thickness off where a cloud covers. That is the trap: flat undersides like cut paper. */
  cutOff: uniform(0),
};

/** How much cloud there is at a place, without an upper limit; it can be seen from `EDGE.from` on. */
const massAt = Fn(([place, more, octaves]) => {
  const at = vec2(place.x.mul(0.94).add(place.y.mul(0.34)), place.y.mul(0.94).sub(place.x.mul(0.34)).mul(1.4)).toVar();
  at.addAssign(noise(at.mul(0.8).add(7)).mul(0.3)); // the wind has pulled parts of them along
  const sum = float(0).toVar();
  const share = float(0.5).toVar();
  Loop({ start: int(0), end: octaves, type: "int", condition: "<" }, () => {
    sum.addAssign(share.mul(noise(at)));
    at.assign(vec2(at.x.mul(1.6).sub(at.y.mul(1.2)), at.x.mul(1.2).add(at.y.mul(1.6))).add(11)); // twice as fine, and turned
    share.mulAssign(0.5);
  });
  return sum.add(more);
});

/** Gathers the clouds in banks, with open sky between them. */
const banksAt = (place) => noise(place.mul(0.55).add(31)).sub(0.58).mul(0.55);

/** Which place among the clouds lies in this direction, which has to go upwards. `higher` looks at their tops. */
const placeAbove = (from, direction, higher = 0) =>
  CLOUDS.drift.add(from.xz.div(CLOUDS_AT)).add(direction.xz.div(direction.y.add(ROUND)).mul(float(1 + higher).sub(from.y.div(CLOUDS_AT))));

/** The clouds in a direction of the sky: x how lit they are, y how much they cover. */
export const cloudsSeen = Fn(([eye, direction]) => {
  const place = placeAbove(eye, direction).toVar();
  const more = banksAt(place).toVar();
  // Fine creases only where the clouds are near enough to show them.
  const near = smoothstep(0.12, 0.45, direction.y);
  const frayed = creases(place, 9, 0.5).mul(0.5).add(creases(place, 21, 1.2).mul(0.3)).add(creases(place, 47, 2).mul(0.2)).sub(0.6).mul(FRAYED).mul(near).toVar();
  const cut = (mass) => mass.min(CLOUDS.cutOff.oneMinus().mul(10).add(EDGE.to)); // only for the switch of the demo

  // Three looks: at the foot, at the tops, and from the foot a little towards the sun.
  const foot = massAt(place, more, int(OCTAVES.sky)).sub(frayed).toVar();
  const top = massAt(placeAbove(eye, direction, TALL), more.sub(NARROWER), int(OCTAVES.sky)).sub(frayed).toVar();
  const before = massAt(place.add(normalize(CLOUDS.toSun.xz).mul(0.12)), more, int(OCTAVES.shadow));

  const deep = exp(max(0, cut(foot).sub(EDGE.from)).mul(-5)).oneMinus(); // never reaches an end, so the belly keeps its shape
  const side = clamp(cut(top).sub(cut(foot)).mul(3), 0, 0.5);
  const lowSun = smoothstep(0.1, 0.4, CLOUDS.toSun.y).oneMinus(); // lights them from below
  const lit = cut(foot).sub(cut(before)).mul(RELIEF).add(side).add(0.75).sub(frayed.mul(1.5).mul(CLOUDS.cutOff.oneMinus())).add(lowSun.mul(0.08))
    .sub(deep.mul(BELLY).mul(smoothstep(0.1, 0.6, direction.y).mul(0.6).add(0.4)));
  const open = smoothstep(EDGE.from, EDGE.to, foot).oneMinus().mul(smoothstep(EDGE.from, EDGE.to, top).oneMinus());
  return vec2(clamp(lit, 0, 1), open.oneMinus().mul(0.94).mul(smoothstep(0.02, 0.2, direction.y)));
});

/** Share of the sun that reaches what is drawn. The shadow lies where a cloud stands before the sun, so it always fits the sky. */
export const sunThroughClouds = Fn(() => {
  const through = float(1).toVar();
  If(CLOUDS.dark.greaterThan(0), () => {
    const place = placeAbove(positionWorld, CLOUDS.toSun).toVar();
    const mass = massAt(place, banksAt(place).add(LEFT_OUT), int(OCTAVES.shadow));
    through.assign(smoothstep(EDGE.from, EDGE.to, mass).mul(CLOUDS.dark).oneMinus());
  });
  return through;
})();
