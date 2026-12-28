/** Depth in a flat surface: the march along the look, the march to the sun, and a material that uses both. */
import * as THREE from "three/webgpu";
import {
  Break, cameraPosition, cameraViewMatrix, dFdx, dFdy, dot, float, Fn, If, int, length, log2, Loop, max, mix, normalize, positionWorld, screenUV, select,
  smoothstep, sqrt, texture, transformDirection, uniform, vec2, vec3, vec4,
} from "three/tsl";
import { SIZE } from "./surfaces.js";

/** The hollows are whole up to the first distance and gone from the second on, meters. */
const SHOWN = { near: 22, end: 42 };
/** Flat along the surface, hollows would swim: they move aside by no more than so many times their depth. */
const ASIDE = 3;
/** Steps from a hollow up to the sun, and how fast a stone in the way gets fully dark. */
const SUN_STEPS = 14;
const SUN_DARK = 7;

/** What the demo's controls change. */
export const DEPTH = {
  /** Times the depth that the surface has. */
  deep: uniform(1),
  steps: uniform(32, "int"),
  shadows: uniform(1),
  toSun: uniform(new THREE.Vector3(0, 1, 0)),
  /** Left of this share of the picture, the surface is drawn the way `other` says: 0 color only, 1 normal map, 2 one look, 3 like the right side. */
  divide: uniform(0.5),
  other: uniform(1, "int"),
};

/** Where a direction leads on the picture: meters aside for each meter of depth, limited. `up` is how steeply it leaves the surface. */
function asidePerDepth(direction, { across, along }, up) {
  const aside = vec2(dot(direction, across), dot(direction, along)).div(up.max(0.05)).toVar();
  return aside.div(max(1, length(aside).div(ASIDE)));
}

/**
 * Goes down along the look until it meets the surface. Everything is a share of the depth: 0 at the polygon, 1 at the bottom.
 * `depthAt` reads the surface's depth, `move` is how far the place moves on the picture on the whole way down. Returns the share where they meet.
 */
const meet = (depthAt, move, steps) => {
  const share = float(0).toVar();
  const [above, left] = [float(0).toVar(), depthAt(vec2(0)).toVar()];
  Loop(steps, () => {
    If(left.lessThanEqual(0), () => {
      Break();
    });
    above.assign(left);
    share.addAssign(float(1).div(steps));
    left.assign(depthAt(move.mul(share)).sub(share));
  });
  // The surface lies between the last two steps: take the point where the two lines cross.
  share.subAssign(left.negate().max(0).div(above.sub(left).max(1e-4)).div(steps));
  return share.clamp(0, 1);
};

/** Climbs from the found place toward the sun. Whatever sticks out above the way shades it, more so when it is near. */
const sunAt = (depthAt, from, share, move) => {
  const dark = float(0).toVar();
  Loop({ start: int(1), end: int(SUN_STEPS), condition: "<=" }, ({ i }) => {
    const way = float(i).div(SUN_STEPS).toVar();
    const height = share.mul(way.oneMinus());
    const over = height.sub(depthAt(from.sub(move.mul(share).mul(way))));
    dark.assign(max(dark, over.mul(way.oneMinus())));
  });
  return dark.mul(SUN_DARK).clamp(0, 1).oneMinus();
};

/**
 * `maps`: `colors` (height in alpha) and `details` (normal x, y, roughness, occlusion).
 * `frame`: `at`, the place on the surface in meters, and the axes of the picture in the world: `across`, `along`, and `out` of the surface.
 */
export function deepMaterial(maps, { tile, relief }, { at, across, along, out }) {
  const material = new THREE.MeshStandardNodeMaterial();
  const [colors, details] = [texture(maps.colors), texture(maps.details)];
  const axes = { across, along };

  // One march for color, normal, roughness and shadow: x, y how far aside on the picture in tiles, z the share of the depth, w the sun.
  const found = Fn(() => {
    const place = at.div(tile).toVar();
    // Neighboring pixels leave the loop after different steps, so the size of a pixel has to be known before it.
    const pixel = max(length(dFdx(place)), length(dFdy(place)));
    const level = log2(pixel.mul(SIZE)).max(0).toVar();
    const look = normalize(positionWorld.sub(cameraPosition)).toVar();
    const distance = length(positionWorld.sub(cameraPosition));

    const other = select(screenUV.x.lessThan(DEPTH.divide), DEPTH.other, int(3)).toVar();
    const deep = DEPTH.deep.mul(relief).mul(smoothstep(SHOWN.end, SHOWN.near, distance)).toVar();
    const depthAt = (moved) => colors.sample(place.add(moved)).level(level).a.oneMinus();

    const result = vec4(0, 0, 0, 1).toVar();
    If(deep.greaterThan(0.002).and(other.greaterThan(1)), () => {
      const move = asidePerDepth(look, axes, dot(look, out).negate()).mul(deep).div(tile).toVar();
      If(other.equal(2), () => {
        // The old way: read the depth once, and believe that it is the same where the look ends up.
        const share = depthAt(vec2(0)).toVar();
        result.assign(vec4(move.mul(share), share, 1));
      }).Else(() => {
        const share = meet(depthAt, move, DEPTH.steps).toVar();
        result.assign(vec4(move.mul(share), share, 1));
        const up = dot(DEPTH.toSun, out).toVar();
        If(DEPTH.shadows.greaterThan(0).and(up.greaterThan(0)), () => {
          const toSun = asidePerDepth(DEPTH.toSun, axes, up).mul(deep).div(tile).toVar();
          result.w.assign(sunAt(depthAt, move.mul(share), share, toSun.negate()));
        });
      });
    });
    return result;
  })().toVar();

  // Read at the found place, but as fine as the flat place asks for: the found one jumps from stone to stone.
  const flat = at.div(tile);
  const read = (map) => map.sample(flat.add(found.xy)).grad(dFdx(flat), dFdy(flat));
  const [color, detail] = [read(colors).toVar(), read(details).toVar()];
  const isPlain = screenUV.x.lessThan(DEPTH.divide).and(DEPTH.other.equal(0));

  const tilt = detail.xy.mul(2).sub(1).toVar();
  const bumpy = across.mul(tilt.x).add(along.mul(tilt.y)).add(out.mul(sqrt(dot(tilt, tilt).oneMinus().max(0.02))));
  material.colorNode = color.rgb;
  material.normalNode = transformDirection(select(isPlain, out, bumpy), cameraViewMatrix);
  material.roughnessNode = select(isPlain, float(0.95), detail.z);
  material.metalnessNode = float(0);
  material.aoNode = select(isPlain, float(1), detail.w);

  // Shadows of other things fall on the found place, not on the polygon, so they bend over the stones.
  const aside = found.xy.mul(tile);
  material.receivedShadowPositionNode = positionWorld.add(across.mul(aside.x)).add(along.mul(aside.y)).sub(out.mul(found.z.mul(relief).mul(DEPTH.deep)));
  material.receivedShadowNode = (shadow) => shadow.mul(found.w);
  return material;
}
