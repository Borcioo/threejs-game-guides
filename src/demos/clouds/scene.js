/** The demo: a plain, a mountain that reaches above the low clouds, and the weather over them. */
import * as THREE from "three/webgpu";
import { mix, normalWorld, positionWorld, smoothstep, uniform, vec2, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AIR, haze, skyMaterial } from "./air.js";
import { CLOUDS, CLOUDS_AT, sunThroughClouds } from "./clouds.js";
import { DECK, sunThroughDeck } from "./deck.js";
import { noise } from "./noise.js";

// ---------------------------------------------------------------- the land

const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function valueNoise(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v] = [smooth(x - i), smooth(y - j)];
  const row = (k) => hash(i, k) * (1 - u) + hash(i + 1, k) * u;
  return row(j) * (1 - v) + row(j + 1) * v;
}
function ridges(x, z) {
  let [sum, share, size, last] = [0, 0.5, 1, 1];
  for (let i = 0; i < 6; i++) {
    const ridge = (1 - Math.abs(2 * valueNoise(x * size + 17 * i, z * size - 9 * i) - 1)) ** 2;
    sum += share * ridge * last;
    last = ridge;
    [share, size] = [share * 0.5, size * 2.03];
    [x, z] = [0.8 * x - 0.6 * z, 0.6 * x + 0.8 * z];
  }
  return sum;
}
const fade = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** Height of the land, meters. */
export function landHeight(x, z) {
  const plain = 8 * valueNoise(x / 700, z / 700) + 3 * valueNoise(x / 160, z / 160);
  const massif = 1 - fade(300, 3400, Math.hypot(x, z * 1.25));
  const range = fade(6000, 9000, Math.hypot(x + 2000, z - 1000)) * (1 - fade(10500, 12000, Math.hypot(x, z)));
  const shape = ridges(x / 1500 + 3.3, z / 1500 + 1.7);
  return plain + 900 * massif * (0.25 * massif + shape) + 520 * range * shape;
}

// ---------------------------------------------------------------- times of day

const TIMES = {
  day: { sun: [14, 9, -9], light: 0xffe2b8, power: 4.2, ambient: 1.1, sunward: 0xc3d2dc, away: 0xb4cadb, top: 0x2b66b4, glow: 0xfff0dc, lit: 0xffffff, shade: 0x8f9db3, moist: 5e-5, stars: 0, deck: 0, exposure: 0.95 },
  sunset: { sun: [9, 2.2, -16], light: 0xff9a50, power: 3.6, ambient: 0.8, sunward: 0xf08a48, away: 0x6d5a78, top: 0x27386a, glow: 0xff8a3c, lit: 0xff9d62, shade: 0x4a4058, moist: 9e-5, stars: 0, deck: 0, exposure: 1 },
  night: { sun: [-9, 7, -12], light: 0xa9c0ff, power: 0.35, ambient: 0.5, sunward: 0x1b2438, away: 0x121a30, top: 0x050916, glow: 0x5a6c96, lit: 0x36425e, shade: 0x0d1220, moist: 9e-5, stars: 1.6, deck: 0, exposure: 1.4 },
  morning: { sun: [16, 5.5, -6], light: 0xffcf9a, power: 3.6, ambient: 1, sunward: 0xe9d3bb, away: 0xb8c6d6, top: 0x41699f, glow: 0xffe0b8, lit: 0xfff0dc, shade: 0x9299ad, moist: 1.2e-4, stars: 0, deck: 0.5, exposure: 0.95 },
};
const DECK_LIGHT = { lit: 0xfff6ea, shade: 0x8f98a6 };
/** Where to stand, found on the land itself: the summit, a slope at the height of the low clouds, and the plain below. */
function places() {
  let summit = [0, 0];
  for (let x = -1200; x <= 1200; x += 40) for (let z = -1200; z <= 1200; z += 40) if (landHeight(x, z) > landHeight(...summit)) summit = [x, z];
  let slope = [...summit];
  while (landHeight(...slope) > 182) slope = [slope[0] + 8, slope[1] - 3];
  return {
    plain: { at: [2500, 3100], up: 5, towards: [-1, 0.24, -1.05] },
    sky: { at: [2500, 3100], up: 5, towards: [-0.3, 0.62, -1] },
    mountain: { at: summit, up: 25, towards: [1, -0.16, -0.35] },
    inside: { at: slope, up: 12, towards: [0.25, 0.12, -1] },
  };
}

export async function startClouds(canvas, { forceWebGL = false, still = false } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 1, 80_000);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(70_000, 48, 24), skyMaterial());
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);
  scene.fogNode = haze;

  // The clouds dim the sun itself, so every lit material gets their shadows without knowing of them.
  const sun = new THREE.DirectionalLight();
  const sunColor = uniform(new THREE.Color());
  sun.colorNode = sunColor.mul(sunThroughClouds).mul(sunThroughDeck(positionWorld));
  const ambient = new THREE.HemisphereLight();
  scene.add(sun, ambient);

  // A square grid that is finer in the middle, where the mountain stands.
  const [cells, reach] = [440, 13_000];
  const ground = new THREE.PlaneGeometry(2, 2, cells, cells).rotateX(-Math.PI / 2);
  const corners = ground.attributes.position;
  const spread = (v) => Math.sign(v) * reach * (0.35 * Math.abs(v) + 0.65 * Math.abs(v) ** 3);
  for (let i = 0; i < corners.count; i++) {
    const [x, z] = [spread(corners.getX(i)), spread(corners.getZ(i))];
    corners.setXYZ(i, x, landHeight(x, z), z);
  }
  ground.computeVertexNormals();
  ground.computeBoundingSphere();
  const land = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const at = positionWorld.xz;
  const grain = noise(at.div(2.5)).mul(0.12).add(noise(at.div(23)).mul(0.12)).add(noise(at.div(310)).mul(0.22)).add(0.72);
  const rock = mix(vec3(0.42, 0.27, 0.18), vec3(0.56, 0.4, 0.28), smoothstep(0.3, 0.7, noise(vec2(positionWorld.y.div(21).add(noise(at.div(140)).mul(1.6)), 3.5))));
  land.colorNode = mix(rock, vec3(0.66, 0.5, 0.33), smoothstep(0.78, 0.93, normalWorld.y)).mul(grain);
  scene.add(new THREE.Mesh(ground, land));

  const controls = new OrbitControls(camera, canvas);
  controls.maxDistance = 9000;
  const views = places();
  function set(name, value) {
    if (name === "time") {
      const t = TIMES[value];
      CLOUDS.toSun.value.set(...t.sun).normalize();
      DECK.toSun.value.copy(CLOUDS.toSun.value);
      sun.position.copy(CLOUDS.toSun.value);
      sunColor.value.set(t.light).multiplyScalar(t.power);
      ambient.color.set(t.top).lerp(new THREE.Color(t.away), 0.6);
      ambient.groundColor.set(t.away).multiplyScalar(0.45);
      ambient.intensity = 2.2 * t.ambient;
      for (const key of ["sunward", "away", "top", "glow"]) AIR[key].value.set(t[key]);
      AIR.cloudLit.value.set(t.lit).multiplyScalar(1.3);
      AIR.cloudShade.value.set(t.shade);
      AIR.moist.value = t.moist;
      AIR.stars.value = t.stars;
      DECK.lit.value.set(DECK_LIGHT.lit);
      DECK.shade.value.set(DECK_LIGHT.shade);
      DECK.amount.value = t.deck;
      renderer.toneMappingExposure = t.exposure;
    }
    if (name === "view") {
      const { at, up, towards } = views[value];
      camera.position.set(at[0], landHeight(...at) + up, at[1]);
      controls.target.set(...towards).setLength(60).add(camera.position);
      controls.update();
    }
    if (name === "shadows") CLOUDS.dark.value = value ? 0.85 : 0;
    if (name === "byHeight") AIR.byHeight.value = value ? 1 : 0;
    if (name === "cutOff") CLOUDS.cutOff.value = value ? 1 : 0;
  }

  let last = performance.now();
  function draw(now = performance.now()) {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Faster than any real wind, so that one sees the shadows go.
    CLOUDS.drift.value.x -= (35 * dt) / CLOUDS_AT;
    CLOUDS.drift.value.y -= (18 * dt) / CLOUDS_AT;
    DECK.drift.value.x -= 9 * dt;
    DECK.drift.value.y -= 5 * dt;
    camera.position.y = Math.max(camera.position.y, landHeight(camera.position.x, camera.position.z) + 3);
    dome.position.copy(camera.position);
    renderer.render(scene, camera);
  }
  set("time", "day");
  set("view", "plain");
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
