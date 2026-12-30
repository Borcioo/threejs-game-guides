/** The demo: a walk over a meadow. Real blades stand around the eye only; the rest is the ground's shader. */
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { makeBlades } from "./blades.js";
import { makeGround } from "./ground.js";
import { heightAt, wind } from "./meadow.js";

const HAZE = 0xc9d8e4;

export async function startGrass(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 200, 1500);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1600);
  const marks = uniform(0);
  const isOn = uniform(1);
  const blades = makeBlades(marks);
  const ground = makeGround(blades.reach, isOn);
  scene.add(ground.mesh, ground.edge, blades.group);

  const wish = { drive: true, view: "low", edge: true };
  const ways = { bare: 0, flat: 1, shader: 2 };
  const times = [];
  function set(name, value) {
    if (name === "far") ground.way.value = ways[value];
    else if (name === "depth") ground.depth.value = value ? 1 : 0;
    else if (name === "blades") isOn.value = value ? 1 : 0;
    else if (name === "marks") marks.value = value ? 1 : 0;
    else if (name === "wind") wind.value = value ? 1 : 0;
    else if (name === "reach") blades.reach.value = Number(value);
    else wish[name] = value;
    times.length = 0;
  }

  const timer = new THREE.GPUTimer(renderer);
  const sight = new THREE.Frustum();
  const both = new THREE.Matrix4();
  let [way, last, frame, waiting] = [0, performance.now(), 0, 0];
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    const { clientWidth: w, clientHeight: h } = canvas;
    // Thin blades need pixels: a small window is drawn at about 1600 across and scaled down.
    const ratio = Math.min(2, Math.max(devicePixelRatio, 1600 / Math.max(1, w)));
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (wish.drive) way += 2.6 * seconds;
    const turn = way / 90 + 0.7;
    const [x, z] = [90 * Math.cos(turn), 90 * Math.sin(turn)];
    const high = { low: 1.7, high: 14, down: 5 }[wish.view];
    camera.position.set(x, heightAt(x, z) + high, z);
    const [a, b] = [x - 40 * Math.sin(turn - 0.35), z + 40 * Math.cos(turn - 0.35)];
    camera.lookAt(a, wish.view === "down" ? heightAt(x, z) - 14 : heightAt(a, b) + high * 0.35 + 1, b);
    camera.updateMatrixWorld();
    sight.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const count = blades.follow(camera.position, sight, isOn.value === 1);
    ground.edge.visible = wish.edge && ground.way.value === 2 && ground.depth.value === 1;
    const asks = waiting < 4;
    if (asks) timer.begin();
    renderer.render(scene, camera);
    if (asks) {
      waiting++;
      timer.end().then((time) => time && times.push(time.delta) > 60 && times.shift(), () => {}).finally(() => waiting--);
    }
    if (frame++ % 30 === 0) {
      const card = times.length > 20 ? `${[...times].sort((a, b) => a - b)[times.length >> 1].toFixed(2)} ms` : "not told yet";
      onStatus(`${Math.round(count / 1000)},000 real blades in sight · graphics card ${card}`);
    }
  }
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
