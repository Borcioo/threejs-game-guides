/** The demo: shows what `generate.js` has made as a block of land, with pins that one can drag. */
import * as THREE from "three/webgpu";
import { attribute, float, mix, normalWorld, positionWorld, smoothstep, time, uniform, vec2, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { CELL, clamp, COUNT, HALF, hash, MOUTH, reader } from "./land.js";
import { noise } from "./noise.js";
import { ROAD } from "./road.js";

const START = {
  landSeed: 6, riverSeed: 8, winding: 1.6, slope: 0.1, bend: 26, crossing: "bridge",
  river: [[-380, -620], [-120, -60], [120, MOUTH]],
  road: [[-560, 380], [250, 120], [430, -590]],
};

// ---------------------------------------------------------------- shapes

/** The grid of the land. Only its heights change. */
function landGeometry() {
  const geometry = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, COUNT - 1, COUNT - 1).rotateX(-Math.PI / 2);
  for (const name of ["edge", "change"]) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(COUNT * COUNT), 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2 * HALF);
  return geometry;
}
function setHeights(geometry, heights) {
  const { position, normal } = geometry.attributes;
  for (let j = 0; j < COUNT; j++) for (let i = 0; i < COUNT; i++) {
    const k = j * COUNT + i;
    position.array[3 * k + 1] = heights[k];
    const x = heights[i > 0 ? k - 1 : k] - heights[i < COUNT - 1 ? k + 1 : k];
    const z = heights[j > 0 ? k - COUNT : k] - heights[j < COUNT - 1 ? k + COUNT : k];
    const long = Math.hypot(x, 2 * CELL, z);
    normal.array.set([x / long, (2 * CELL) / long, z / long], 3 * k);
  }
  position.needsUpdate = normal.needsUpdate = true;
}

/** Water lies wherever its level is above the ground. It uses the squares of the land, so both meet in exactly one line. */
function waterGeometry(heights, { edge, level, along }) {
  const [corners, index] = [new Map(), []];
  const [positions, depths, ways] = [[], [], []];
  const levelOf = (k) => (edge[k] < 14 ? level[k] : 0);
  const cornerOf = (k) => {
    if (!corners.has(k)) {
      corners.set(k, depths.length);
      const water = levelOf(k);
      positions.push((k % COUNT) * CELL - HALF, water, Math.floor(k / COUNT) * CELL - HALF);
      depths.push(water - heights[k]);
      // Meters along the river, so that the ripples run with it, and how near the open sea is.
      ways.push(edge[k] < 14 ? along[k] : 0, clamp(edge[k], -20, 0), edge[k] < 0 && water > 0.03 ? 1 : 0);
    }
    return corners.get(k);
  };
  for (let j = 0; j < COUNT - 1; j++) for (let i = 0; i < COUNT - 1; i++) {
    const k = j * COUNT + i;
    const square = [k, k + COUNT, k + 1, k + 1, k + COUNT, k + COUNT + 1];
    if (square.every((each) => levelOf(each) <= heights[each])) continue;
    index.push(...square.map(cornerOf));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("depth", new THREE.Float32BufferAttribute(depths, 1));
  geometry.setAttribute("way", new THREE.Float32BufferAttribute(ways, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The four cut sides of the block, down to `foot`. In front of the sea, a second strip shows the water. */
function sidesGeometry(heights, foot) {
  const [positions, colors, index] = [[], [], []];
  const wall = (line, topOf, footOf, color) => {
    for (let n = 0; n < line.length; n++) {
      const [x, z, k] = line[n];
      const first = positions.length / 3;
      positions.push(x, topOf(heights[k]), z, x, footOf(heights[k]), z);
      colors.push(...color, ...color);
      if (n > 0) index.push(first - 2, first - 1, first, first, first - 1, first + 1);
    }
  };
  const last = COUNT - 1;
  for (const cornerOf of [(n) => [n, last], (n) => [last, last - n], (n) => [last - n, 0], (n) => [0, n]]) {
    const line = Array.from({ length: COUNT }, (_, n) => {
      const [i, j] = cornerOf(n);
      return [i * CELL - HALF, j * CELL - HALF, j * COUNT + i];
    });
    wall(line, (height) => height, () => foot, [0.3, 0.2, 0.13]);
    wall(line, (height) => Math.max(0, height), (height) => height, [0.03, 0.17, 0.2]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Pulls an outline of [aside, up] along a line of points. `across` and `along` in meters come as uv. */
function pulled(points, outline) {
  const [positions, uvs, index] = [[], [], []];
  let along = 0;
  points.forEach(([x, y, z], n) => {
    const [a, b] = [points[Math.max(0, n - 1)], points[Math.min(points.length - 1, n + 1)]];
    const long = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    const [sx, sz] = [-(b[2] - a[2]) / long, (b[0] - a[0]) / long];
    if (n > 0) along += Math.hypot(x - points[n - 1][0], z - points[n - 1][2]);
    for (const [aside, up] of outline) {
      positions.push(x + sx * aside, y + up, z + sz * aside);
      uvs.push(aside, along);
    }
    if (n === 0) return;
    for (let k = 1; k < outline.length; k++) {
      const [c, d] = [n * outline.length + k, (n - 1) * outline.length + k];
      index.push(d - 1, d, c - 1, c - 1, d, c);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
const box = (left, right, low, high) => [[left, low], [left, high], [right, high], [right, low], [left, low]];

// ---------------------------------------------------------------- materials

function landMaterial(showsChange) {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const at = positionWorld.xz;
  const edge = attribute("edge", "float");
  const change = attribute("change", "float");
  const grain = noise(at.div(3)).mul(0.1).add(noise(at.div(19)).mul(0.14)).add(noise(at.div(120)).mul(0.2)).add(0.76);
  const layers = noise(vec2(positionWorld.y.div(9).add(noise(at.div(70)).mul(1.5)), 3.5));
  const rock = mix(vec3(0.36, 0.22, 0.15), vec3(0.54, 0.38, 0.27), smoothstep(0.3, 0.7, layers));
  const dry = mix(rock, vec3(0.68, 0.51, 0.33), smoothstep(0.8, 0.93, normalWorld.y));
  // Beside the water things grow, and its banks and bed are wet gravel.
  const green = smoothstep(46, 6, edge.add(noise(at.div(26)).mul(26))).mul(smoothstep(0.8, 0.95, normalWorld.y));
  const gravel = smoothstep(3.5, 0, edge.add(noise(at.div(5)).mul(2.5))).max(smoothstep(1.2, 0.3, positionWorld.y));
  const color = mix(mix(dry, vec3(0.25, 0.3, 0.12), green.mul(0.75)), vec3(0.46, 0.38, 0.28), gravel).mul(grain);
  // Where the ground has moved: orange was dug away, blue was heaped up.
  const pale = vec3(0.62, 0.6, 0.56).mul(grain);
  const moved = mix(mix(pale, vec3(0.9, 0.27, 0.03), smoothstep(-0.15, -2.5, change)), vec3(0.03, 0.25, 0.75), smoothstep(0.15, 2.5, change));
  material.colorNode = mix(color, moved, showsChange);
  return material;
}

function waterMaterial() {
  const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, metalness: 0 });
  const depth = attribute("depth", "float");
  const way = attribute("way", "vec3");
  const flow = vec2(way.x.sub(time.mul(3)).div(5), way.y.div(1.6));
  const waves = positionWorld.xz.add(vec2(time.mul(1.5), time)).div(7);
  const ripple = mix(noise(waves), noise(flow), way.z);
  // Steep water is white.
  const white = smoothstep(0.985, 0.93, normalWorld.y).mul(smoothstep(0.25, 0.75, noise(flow.mul(vec2(1.4, 1)))));
  const shore = smoothstep(0.3, 0.12, depth).mul(smoothstep(0.02, 0.1, depth)).mul(smoothstep(0.35, 0.7, ripple)).mul(0.5);
  const body = mix(vec3(0.12, 0.34, 0.33), vec3(0.015, 0.12, 0.16), smoothstep(0.1, 2.2, depth)).mul(ripple.mul(0.35).add(0.82));
  const foam = white.max(shore);
  material.colorNode = mix(body, vec3(0.9), foam);
  material.opacityNode = smoothstep(0, 0.4, depth).mul(smoothstep(0, 1.6, depth).mul(0.35).add(0.6)).max(foam);
  material.roughnessNode = mix(float(0.12), 0.8, foam);
  return material;
}

function roadMaterial() {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const isTrack = uniform(0);
  const place = attribute("uv", "vec2");
  const aside = place.x.abs();
  const grain = noise(positionWorld.xz.div(0.7)).mul(0.14).add(noise(positionWorld.xz.div(9)).mul(0.16)).add(0.8);
  const rims = smoothstep(0.16, 0.08, aside.sub(ROAD - 0.45).abs());
  const dashes = smoothstep(0.14, 0.07, aside).mul(smoothstep(0.02, 0.06, place.y.div(9).fract().sub(0.55)));
  const asphalt = mix(vec3(0.085, 0.085, 0.09).mul(grain), vec3(0.72), rims.max(dashes).mul(0.85));
  const ruts = smoothstep(0.75, 0.25, aside.sub(1).abs()).mul(0.3).oneMinus();
  material.colorNode = mix(asphalt, vec3(0.47, 0.35, 0.23).mul(grain).mul(ruts), isTrack);
  return { material, isTrack };
}

// ---------------------------------------------------------------- the demo

const PINS = { river: 0x2f9bff, road: 0xff8a1f };

export async function startLaying(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9bfcc);
  const camera = new THREE.PerspectiveCamera(38, 1, 2, 9000);
  const sun = new THREE.DirectionalLight(0xffe6c4, 4);
  sun.position.set(-1050, 620, 420);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -1150, right: 1150, top: 1000, bottom: -1000, near: 10, far: 3000 });
  sun.shadow.normalBias = 1.5;
  // Nothing moves but the water, so the shadows are drawn once for each new land.
  sun.shadow.autoUpdate = false;
  scene.add(sun, new THREE.HemisphereLight(0xb9d4ee, 0x8a6a4a, 1.5));

  const showsChange = uniform(0);
  const land = new THREE.Mesh(landGeometry(), landMaterial(showsChange));
  const sides = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 }));
  const water = new THREE.Mesh(new THREE.BufferGeometry(), waterMaterial());
  const surface = roadMaterial();
  const concrete = new THREE.MeshStandardNodeMaterial({ color: 0xd8d0c2, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
  land.castShadow = land.receiveShadow = water.receiveShadow = true;
  scene.add(land, sides, water);
  /** What is built anew each time: the road, its bridges, plants, stones, and lines on the bare land. */
  const [built, lines, pins] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  scene.add(built, lines, pins);

  const bush = mergeGeometries([[0, 0.7, 0, 0.75], [0.6, 0.45, 0.2, 0.55], [-0.45, 0.5, 0.45, 0.55], [-0.1, 0.45, -0.6, 0.6]].map(([x, y, z, size], n) => {
    const ball = new THREE.IcosahedronGeometry(size, 1);
    const { position } = ball.attributes;
    for (let k = 0; k < position.count; k++) {
      // Corners in one place get the same dent, or the ball would come apart.
      const at = [position.getX(k), position.getY(k), position.getZ(k)];
      const dent = 0.75 + 0.5 * hash(Math.round(97 * at[0]) + 13 * n, Math.round(97 * at[1]) * 31 + Math.round(97 * at[2]));
      position.setXYZ(k, ...at.map((value) => value * dent));
    }
    ball.computeVertexNormals();
    return ball.translate(x, y, z);
  }));
  const stone = new THREE.DodecahedronGeometry(1, 0).scale(1.2, 0.7, 0.9).translate(0, 0.2, 0);
  const leaves = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  leaves.colorNode = mix(vec3(0.12, 0.17, 0.06), vec3(0.32, 0.34, 0.13), noise(positionWorld.xz.div(11)));
  const rock = new THREE.MeshStandardNodeMaterial({ color: 0x8a6a50, roughness: 1, flatShading: true });
  function many(geometry, material, places) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length / 4));
    mesh.count = places.length / 4;
    const [matrix, turn, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
    for (let n = 0; n < mesh.count; n++) {
      const [x, y, z, size] = places.subarray(4 * n, 4 * n + 4);
      mesh.setMatrixAt(n, matrix.compose(new THREE.Vector3(x, y, z), turn.setFromAxisAngle(up, n), new THREE.Vector3(size, size, size)));
    }
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
  function empty(group) {
    for (const mesh of group.children) {
      if (mesh.geometry !== bush && mesh.geometry !== stone) mesh.geometry.dispose();
      if (mesh.isInstancedMesh) mesh.dispose();
    }
    group.clear();
  }

  const wanted = structuredClone(START);
  let [made, show, heightAt] = [null, "result", () => 0];

  function buildRoad({ points, bridges }, ground) {
    // Rounder than the points that the generator needs: four pieces between any two of them.
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y + 0.1, z)));
    const FINER = 4;
    const top = Array.from({ length: (points.length - 1) * FINER + 1 }, (_, n) => curve.getPoint(n / ((points.length - 1) * FINER)).toArray());
    const add = (geometry, material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      // Walls thinner than the bias of the shadows would only darken themselves.
      mesh.receiveShadow = material !== concrete;
      built.add(mesh);
    };
    add(pulled(top, [[-ROAD, 0], [ROAD, 0]]), surface.material);
    built.children.at(-1).castShadow = false;
    for (const { from, to } of bridges) {
      const deck = top.slice(from * FINER, to * FINER + 1);
      const wide = ROAD + 0.5;
      add(pulled(deck, box(-wide, wide, -1.1, -0.04)), concrete);
      for (const side of [-1, 1]) add(pulled(deck, box(side * wide - 0.2, side * wide + 0.2, -0.1, 0.9)), concrete);
      // Walls below both ends hold the earth back, and supports stand between them.
      for (let n = 0; n < deck.length; n++) {
        const isEnd = n === 0 || n === deck.length - 1;
        if (!isEnd && (n % (3 * FINER) !== 0 || n > deck.length - 1 - 2 * FINER)) continue;
        const [x, y, z] = deck[n];
        const [a, b] = [deck[Math.max(0, n - 1)], deck[Math.min(deck.length - 1, n + 1)]];
        const low = Math.min(ground(x, z), y - 1) - (isEnd ? 5 : 2);
        const post = new THREE.BoxGeometry(isEnd ? 1.2 : 0.9, y - 1 - low, isEnd ? 2 * wide + 1 : 2 * wide - 2.5);
        post.rotateY(-Math.atan2(b[2] - a[2], b[0] - a[0])).translate(x, (y - 1 + low) / 2, z);
        add(post, concrete);
      }
    }
  }
  /** A line on the bare land, some meters above it so that it stays in sight. */
  function drape(line, color, wide) {
    const ground = reader(made.bare);
    const points = line.map(([x, z]) => [x, Math.max(0, ground(x, z)) + 3, z]);
    const mesh = new THREE.Mesh(pulled(points, [[-wide, 0], [wide, 0]]), new THREE.MeshBasicNodeMaterial({ color, side: THREE.DoubleSide, depthTest: false, transparent: true }));
    mesh.renderOrder = lines.children.length + 1;
    lines.add(mesh);
  }

  function rebuild() {
    const isBare = show === "lines";
    const heights = isBare ? made.bare : made.heights;
    heightAt = reader(heights);
    setHeights(land.geometry, heights);
    const { edge, change } = land.geometry.attributes;
    for (let k = 0; k < heights.length; k++) [edge.array[k], change.array[k]] = [isBare ? 1e3 : made.river.edge[k], made.heights[k] - made.bare[k]];
    edge.needsUpdate = change.needsUpdate = true;
    showsChange.value = show === "changes" ? 1 : 0;
    for (const mesh of [sides, water]) mesh.geometry.dispose();
    sides.geometry = sidesGeometry(heights, -70);
    water.geometry = waterGeometry(heights, isBare ? { ...made.river, edge: new Float32Array(heights.length).fill(1e3) } : made.river);
    empty(built);
    empty(lines);
    if (isBare) {
      drape(made.river.valley, 0xffffff, 3);
      drape(made.river.rows.filter((_, i) => i % 3 === 0).map(({ x, z }) => [x, z]), PINS.river, 5);
      if (made.road.points) drape(made.road.points.map(([x, , z]) => [x, z]), PINS.road, 4);
    } else {
      surface.isTrack.value = wanted.crossing === "ford" ? 1 : 0;
      if (made.road.points) buildRoad(made.road, heightAt);
      if (show === "result") built.add(many(bush, leaves, made.green), many(stone, rock, made.stone));
    }
    placePins();
    sun.shadow.needsUpdate = true;
  }
  function tell() {
    const { river, road } = made;
    const meters = (value) => `${Math.round(value).toLocaleString("en")} m`;
    const crossed = road.fault ?? [
      `Road ${meters(road.long)}, steepest ${(100 * road.steepest).toFixed(1)}%, tightest bend ${meters(road.tightest)}`,
      road.bridges.length > 0 && `${road.bridges.length === 1 ? "bridge" : "bridges"} ${road.bridges.map(({ from, to }) => meters((road.long * (to - from)) / (road.points.length - 1))).join(" + ")}`,
      road.fords > 0 && `${road.fords} ${road.fords === 1 ? "ford" : "fords"}`,
      road.highest > 12 && `a bank or cut of ${meters(road.highest)} (allow a steeper road, or move a pin)`,
      `${meters(road.dug)}³ dug, ${meters(road.heaped)}³ heaped`,
    ].filter(Boolean).join(", ");
    onStatus(`River ${meters(river.long)}, ${river.winding.toFixed(2)} times its valley. ${crossed}. Made in ${Math.round(made.took)} ms.`);
  }

  // ---- the generator runs in a worker; while it is busy, only the newest wish waits
  const worker = new Worker(new URL("./generate.worker.js", import.meta.url), { type: "module" });
  let [isBusy, isWaiting] = [false, false];
  let started, failed;
  const first = new Promise((resolve, reject) => ([started, failed] = [resolve, reject]));
  function ask() {
    if (isBusy) return void (isWaiting = true);
    isBusy = true;
    worker.postMessage(wanted);
  }
  worker.onmessage = ({ data }) => {
    [made, isBusy] = [data, false];
    rebuild();
    tell();
    started();
    if (isWaiting) {
      isWaiting = false;
      ask();
    }
  };
  worker.onerror = (event) => failed(new Error(event.message));

  // ---- pins
  const [ball, stick] = [new THREE.SphereGeometry(1, 20, 12).translate(0, 4, 0), new THREE.CylinderGeometry(0.16, 0.16, 3.2, 8).translate(0, 1.6, 0)];
  for (const [kind, color] of Object.entries(PINS)) wanted[kind].forEach((_, index) => {
    const pin = new THREE.Group();
    const material = new THREE.MeshBasicNodeMaterial({ color });
    pin.add(new THREE.Mesh(ball, material), new THREE.Mesh(stick, material));
    pin.userData = { kind, index };
    pins.add(pin);
  });
  function placePins() {
    for (const pin of pins.children) {
      const [x, z] = wanted[pin.userData.kind][pin.userData.index];
      pin.position.set(x, Math.max(0, heightAt(x, z)), z);
      pin.scale.setScalar(camera.position.distanceTo(pin.position) * 0.0085);
    }
  }
  const controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = 1.5;
  controls.maxDistance = 4000;
  const [pointer, ray] = [new THREE.Vector2(), new THREE.Raycaster()];
  function aim(event) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - left) / width) * 2 - 1, 1 - ((event.clientY - top) / height) * 2);
    ray.setFromCamera(pointer, camera);
    return { width, height };
  }
  /** The pin below the pointer, or near enough for a finger. */
  function pinAt(event) {
    const { width, height } = aim(event);
    let [best, least] = [null, 22];
    for (const pin of pins.children) {
      if (!pins.visible) continue;
      const on = pin.position.clone().setY(pin.position.y + 4 * pin.scale.y).project(camera);
      const away = Math.hypot((on.x - pointer.x) * width, (on.y - pointer.y) * height) / 2;
      if (on.z < 1 && away < least) [best, least] = [pin, away];
    }
    return best;
  }
  /** Where the ray meets the land: in steps, then halved. */
  function groundBelow() {
    const { origin, direction } = ray.ray;
    const isBelow = (t) => origin.y + direction.y * t < Math.max(0, heightAt(origin.x + direction.x * t, origin.z + direction.z * t));
    for (let t = 0; t < 5000; t += 8) {
      if (!isBelow(t)) continue;
      let [near, reach] = [t - 8, t];
      for (let turn = 0; turn < 8; turn++) isBelow((near + reach) / 2) ? (reach = (near + reach) / 2) : (near = (near + reach) / 2);
      return [origin.x + direction.x * reach, origin.z + direction.z * reach];
    }
    return null;
  }
  let held = null;
  // Before the controls get to see it, or the view would turn as well.
  canvas.addEventListener("pointerdown", (event) => {
    held = made && pinAt(event);
    if (!held) return;
    event.stopImmediatePropagation();
    canvas.setPointerCapture(event.pointerId);
  }, { capture: true });
  canvas.addEventListener("pointermove", (event) => {
    if (!held) return void (canvas.style.cursor = event.pointerType === "mouse" && pinAt(event) ? "grab" : "");
    aim(event);
    const place = groundBelow();
    if (!place) return;
    const { kind, index } = held.userData;
    const isMouth = kind === "river" && index === wanted.river.length - 1;
    wanted[kind][index] = [clamp(place[0], -HALF + 60, HALF - 60), isMouth ? MOUTH : clamp(place[1], -HALF + 60, MOUTH - 110)];
    placePins();
    ask();
  });
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, () => (held = null));

  // ---- views and settings
  function setView(name) {
    const eye = { block: [[-800, 960, 1780], [-10, -50, 50]], top: [[0, 2500, 30], [0, 0, 20]] }[name];
    if (eye) {
      camera.position.set(...eye[0]);
      controls.target.set(...eye[1]);
    } else if (name === "bends") {
      // Over the stretch of the river that lies in the plain, looking up it.
      const { x, z } = made.river.rows[Math.round(0.72 * made.river.rows.length)];
      camera.position.set(x - 60, heightAt(x, z) + 95, z + 260);
      controls.target.set(x, heightAt(x, z), z - 40);
    } else {
      const { points, bridges } = made.road;
      const { rows } = made.river;
      const nearest = points?.reduce((best, point) => {
        const away = Math.min(...rows.map(({ x, z }) => Math.hypot(x - point[0], z - point[2])));
        return away < best.away ? { away, point } : best;
      }, { away: Infinity, point: null }).point;
      const bridge = bridges?.[0];
      const [x, y, z] = bridge ? points[Math.round((bridge.from + bridge.to) / 2)] : nearest ?? [0, 10, 0];
      camera.position.set(x + 38, y + 26, z + 66);
      controls.target.set(x, y - 1, z);
    }
    controls.update();
  }
  function set(name, value) {
    if (name === "view") setView(value);
    else if (name === "show") {
      show = value;
      if (made) rebuild();
    } else if (name === "pins") pins.visible = value;
    else {
      if (name === "newLand") wanted.landSeed++;
      else if (name === "newBends") wanted.riverSeed++;
      else if (name === "crossing") wanted.crossing = value;
      else if (name === "slope") wanted.slope = Number(value) / 100;
      else wanted[name] = Number(value);
      ask();
    }
  }

  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 4);
    placePins();
    renderer.render(scene, camera);
  }
  ask();
  await first;
  setView("block");
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, wanted, made: () => made, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
