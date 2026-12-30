/** Real blades around the eye. Tiles of 8 m go with it; each asks for fewer and wider blades the farther away it is. */
import * as THREE from "three/webgpu";
import { cameraPosition, cos, float, fract, instancedBufferAttribute, mix, normalize, positionGeometry, sin, smoothstep, time, uniform, varying, vec2, vec3 } from "three/tsl";
import { BLADE, grassColor, gustAt, heightAt, height, inVertex, TALL, tuftAt, upAt } from "./meadow.js";

const WIDE = 0.008;
/** From here on blades get fewer and wider, meters. */
const THINS = 7;

/** Side of a tile in meters, and blades in it at most: 110 for a square meter. */
const [TILE, MOST] = [8, 7000];

export function makeBlades(marks) {
  const reach = uniform(40);
  const places = new Float32Array(4 * MOST).map(() => Math.random());
  for (let i = 0; i < MOST; i++) places[4 * i + 3] = i / MOST;
  const each = new THREE.InstancedBufferAttribute(places, 4);

  // A blade of five triangles; x says which side, y how high.
  const corners = BLADE.flatMap(([share, half]) => (half ? [-half, share, 0, half, share, 0] : [0, share, 0]));
  const blade = { at: new THREE.Float32BufferAttribute(corners, 3), index: [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6] };

  const place = instancedBufferAttribute(each);
  const tile = uniform(new THREE.Vector2()).onObjectUpdate(({ object }, self) => self.value.copy(object.userData.tile));
  const own = fract(place.xy.add(fract(tile.mul(vec2(0.371, 0.713)))));
  const at = tile.add(own).mul(TILE).toVar();
  const away = at.sub(cameraPosition.xz).length().toVar();
  const left = float(THINS).div(away).clamp(0, 1);
  // Each blade has its own distance at which it sinks into the ground. No line of tips, no popping.
  const mine = fract(place.z.mul(7.31).add(place.w.mul(3.7)));
  const grows = smoothstep(left, left.mul(0.8), place.w).mul(smoothstep(1, 0.8, away.div(reach.mul(mine.mul(0.45).add(0.55)))));
  const share = positionGeometry.y;
  const tall = float(TALL).mul(tuftAt(at, inVertex).mul(1.1).add(0.45)).mul(mine.mul(0.5).add(0.75)).mul(grows);
  const turn = place.z.mul(6.283);
  const aside = vec2(cos(turn), sin(turn));
  const gust = gustAt(at, inVertex);
  const bends = vec2(aside.y.negate(), aside.x).mul(0.28).add(vec2(0.85, 0.5).mul(gust.mul(0.75).add(0.06))).add(vec2(sin(time.mul(2.7).add(at.x.mul(0.9)).add(turn)), cos(time.mul(2.2).add(at.y)))
    .mul(gust.mul(0.1).add(0.025)));
  const wide = float(WIDE).div(float(THINS).div(away).min(1).pow(0.85)).mul(positionGeometry.x).mul(smoothstep(0, 0.3, grows));
  const flat = at.add(aside.mul(wide)).add(bends.mul(share.mul(share)).mul(tall));
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  // What bends aside loses height, or a gust would make the grass longer.
  const drop = bends.length().mul(share).mul(0.35).oneMinus();
  material.positionNode = vec3(flat.x, height(at).add(tall.mul(share).mul(drop)).sub(0.01), flat.y);

  const root = varying(at);
  const up = varying(upAt(at));
  // Far blades are far apart, and what is seen between them is not the dark of the roots any more.
  const shown = varying(mix(share, share.mul(0.6).add(0.4), smoothstep(8, 40, away)));
  const world = varying(material.positionNode);
  const color = grassColor({ at: root, share: shown, up: normalize(up), toEye: normalize(cameraPosition.sub(world)) });
  material.colorNode = mix(color, color.mul(vec3(2.2, 0.7, 0.35)), marks);

  const group = new THREE.Group();
  const tiles = [];
  const box = new THREE.Box3();
  function follow(eye, sight, isOn) {
    const far = Math.ceil(reach.value / TILE);
    const [a, b] = [Math.floor(eye.x / TILE), Math.floor(eye.z / TILE)];
    let [used, count] = [0, 0];
    for (let j = -far; isOn && j <= far; j++) for (let i = -far; i <= far; i++) {
      const [x, z] = [(a + i) * TILE, (b + j) * TILE];
      const near = Math.hypot(Math.max(x - eye.x, 0, eye.x - x - TILE), Math.max(z - eye.z, 0, eye.z - z - TILE));
      if (near > reach.value) continue;
      const middle = heightAt(x + TILE / 2, z + TILE / 2);
      box.min.set(x - 0.5, middle - TILE / 2, z - 0.5);
      box.max.set(x + TILE + 0.5, middle + TILE / 2 + 1, z + TILE + 0.5);
      if (!sight.intersectsBox(box)) continue;
      if (used === tiles.length) {
        const shape = new THREE.InstancedBufferGeometry().setAttribute("position", blade.at).setIndex(blade.index);
        const mesh = new THREE.Mesh(shape, material);
        mesh.frustumCulled = false;
        mesh.userData.tile = new THREE.Vector2();
        tiles.push(mesh);
        group.add(mesh);
      }
      const mesh = tiles[used++];
      mesh.userData.tile.set(a + i, b + j);
      // The blades are in random order, so the first ones are a thinner meadow.
      count += mesh.geometry.instanceCount = Math.ceil(MOST * Math.min(1, THINS / Math.max(near, 0.1)));
    }
    tiles.forEach((mesh, i) => (mesh.visible = i < used));
    return count;
  }
  return { group, reach, follow };
}
