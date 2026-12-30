/** The demo: a town at night. The same lamps as lights of three.js, or as one light with a texture. */
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Halos } from "./halos.js";
import { LampLight, MOVING } from "./light.js";
import { makeLightMap } from "./lightmap.js";
import { makeVillage, streetAt } from "./village.js";

const NIGHT = 0x0b1326;
/** More real lights than this could stop the browser for long. */
const [MOST, MOST_REAL] = [400, 64];

export async function startLamps(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 50, 190);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 500);
  camera.position.set(-34, 13, 27);
  scene.add(new THREE.HemisphereLight(0x5d7ab8, 0x33291f, 0.42));
  const moon = new THREE.DirectionalLight(0x8fb0ff, 0.28);
  moon.position.set(-40, 60, -30);
  scene.add(moon);
  const { houses, lamps, posts } = makeVillage(scene, MOST);
  const halos = new Halos(MOST + MOVING);
  scene.add(halos.mesh);

  const wish = { way: "map", count: 200, moving: true };
  const lanterns = Array.from({ length: MOVING }, (_, i) => ({ start: -70 + 18 * i, speed: (i % 2 ? -1 : 1) * (2.2 + 0.4 * i), side: i % 2 ? 1.5 : -1.5, color: new THREE.Color([0xffe2b8, 0xff8a4a, 0x8fd4ff, 0xffd070][i % 4]) }));
  const field = new LampLight(makeLightMap([], []));
  let real = [];
  let [baked, isSet] = [0, false];
  function light() {
    const shown = lamps.slice(0, wish.way === "real" ? Math.min(MOST_REAL, wish.count) : wish.count);
    posts.count = shown.length;
    for (const each of real) scene.remove(each);
    real = [];
    if (wish.way === "real") {
      scene.remove(field);
      // `intensity` so that right below the lamp there is as much light as in the map.
      for (const { x, z, high, reach, color, power } of shown) {
        const own = new THREE.PointLight(color, power * high ** 2, reach);
        own.position.set(x, high, z);
        real.push(own);
      }
      for (const { color } of lanterns) real.push(new THREE.PointLight(color, 9, 12));
      scene.add(...real);
    } else {
      const start = performance.now();
      field.map.image.data.set(makeLightMap(shown, houses).image.data);
      field.map.needsUpdate = true;
      baked = performance.now() - start;
      scene.add(field);
    }
    isSet = true;
    return shown;
  }
  let shown = light();

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { maxPolarAngle: 1.5, minDistance: 4, maxDistance: 90 });
  controls.target.set(-12, 1, 2);
  controls.update();

  const timer = new THREE.GPUTimer(renderer);
  const times = [];
  let [frame, waiting] = [0, 0];
  function draw(now = performance.now()) {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    const walk = lanterns.map(({ start, speed, side, color }, i) => {
      const x = ((((start + (speed * now) / 1000 + 75) % 150) + 150) % 150) - 75;
      const at = new THREE.Vector3(x, 1.5 + 0.06 * Math.sin(now / 160 + i), streetAt(x) + side);
      if (wish.way === "real") {
        const own = real[real.length - MOVING + i];
        own.position.copy(at);
        own.intensity = wish.moving ? 9 : 0;
      } else field.move(i, at, wish.moving ? 12 : 0, color, 9);
      return { x: at.x, y: at.y, z: at.z, size: 1.3, color };
    });
    halos.show([...shown.map(({ x, z, high, color }) => ({ x, y: high, z, size: 1.7, color })), ...(wish.moving ? walk : [])]);
    const asks = waiting < 4;
    if (asks) timer.begin();
    renderer.render(scene, camera);
    if (asks) {
      waiting++;
      timer.end().then((time) => time && times.push(time.delta) > 60 && times.shift(), () => {}).finally(() => waiting--);
    }
    if (isSet) [times.length, isSet] = [0, false];
    if (frame++ % 30 === 0) {
      const card = times.length > 20 ? `${[...times].sort((a, b) => a - b)[times.length >> 1].toFixed(2)} ms` : "not told yet";
      onStatus(`${shown.length} lamps and ${wish.moving ? MOVING : 0} moving ones as ${wish.way === "real" ? `${real.length} lights${wish.count > MOST_REAL ? ` (no more than ${MOST_REAL} lamps here)` : ""}` : `one light, its map made in ${baked.toFixed(0)} ms`} · graphics card ${card}`);
    }
  }
  function set(name, value) {
    wish[name] = name === "count" ? Number(value) : value;
    if (name !== "moving") shown = light();
  }
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, camera, controls, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
