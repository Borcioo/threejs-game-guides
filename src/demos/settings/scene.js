/** The demo: one scene, all settings changed while it runs, and their cost on the computer in front of you. */
import * as THREE from "three/webgpu";
import { measure } from "./costs.js";
import { makePicture, needsNew } from "./picture.js";
import { tuning } from "./steady.js";
import { Adapt, levelOf, LEVELS, suggest } from "./settings.js";
import { drawnLines, LAP, makeWorld, mipBias, thinnest, work } from "./world.js";

const HAZE = 0xc6d3da;

export async function startSettings(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb4cbdc);
  scene.fog = new THREE.Fog(HAZE, 60, 260);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 500);
  const sun = new THREE.DirectionalLight(0xffe8cb, 4.4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 });
  sun.shadow.normalBias = 0.03;
  const sky = new THREE.HemisphereLight(0xbcd6f2, 0xa18563, 1.7);
  scene.add(sun, sun.target, sky);
  const world = makeWorld(scene, Math.min(8, renderer.getMaxAnisotropy()));
  const timer = new THREE.GPUTimer(renderer);

  let values = { ...LEVELS.ultra, upscaler: "fsr1", isSteady: true };
  const adapt = new Adapt();
  /** `finer`: mip levels below what the resolution asks for, when frames are joined. `sharpen`: percent after joining them, or null for what fits. */
  const wish = { drive: true, adapt: false, finer: 0.7, sharpen: null };
  let picture = null;
  let used = null;
  function use(next) {
    const share = wish.adapt ? adapt.share : 1;
    const now = { ...next, scale: Math.max(25, Math.round(next.scale * share)) };
    if (!picture || needsNew(used, now)) {
      picture?.dispose();
      picture = makePicture(renderer, scene, camera, now);
    } else if (used.scale !== now.scale) picture.rescale(now.scale);
    // As for the pixels that are shown. Joined pictures each look at another spot of a pixel, so they take a little more.
    mipBias.value = Math.log2(now.scale / 100) - (now.smoothing === "taau" ? wish.finer : 0);
    // Fewer drawn pixels are softer: 0 % at full size, 70 % at two thirds and below. The node counts from 2, the least, to 0.
    const sharpen = wish.sharpen ?? Math.min(70, 2.1 * (100 - now.scale));
    tuning.sharpness.value = 2 - sharpen / 50;
    if (used?.shadows !== now.shadows) {
      // The light stays a light with a shadow, or every material would need another shader. Without one it is just never dark.
      sun.shadow.intensity = now.shadows ? 1 : 0;
      sun.shadow.autoUpdate = now.shadows > 0;
      // three.js makes the map anew by itself when its size has changed.
      if (now.shadows) sun.shadow.mapSize.setScalar(now.shadows);
    }
    world.thin(now.grass);
    used = now;
  }

  let [way, last, lastTime, busy] = [0, performance.now(), null, false];
  const block = [];
  function tell() {
    const pixels = `${Math.floor((canvas.width * used.scale) / 100)} x ${Math.floor((canvas.height * used.scale) / 100)} of ${canvas.width} x ${canvas.height} pixels drawn`;
    const level = levelOf(values);
    onStatus(`${level === "own" ? "Own mix" : `Level: ${level}`} · ${pixels} · graphics card ${lastTime === null ? "doesn't tell its time" : `${lastTime.toFixed(1)} ms`}${wish.adapt ? ` · resolution lowered to ${Math.round(100 * adapt.share)} %` : ""}`);
  }
  /** Draws one picture; what comes back is the time that the card took. */
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, (now - last) / 1000);
    const gap = now - last;
    last = now;
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    // The canvas always has the pixels of the screen. Only the pass of the scene is smaller.
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (wish.drive) way = (way + 7 * seconds) % LAP;
    camera.position.set(0.2, 1.55, 40 - way);
    camera.lookAt(0.2 - 1.3, 2.5, 40 - way - 10);
    sun.position.set(-26, 34, 40 - way + 2);
    sun.target.position.set(0, 0, 40 - way - 24);
    world.turn(now / 1000);
    drawnLines.value = (canvas.height * used.scale) / 100;
    timer.begin();
    picture.render();
    return timer.end().then((time) => {
      const own = time?.delta ?? null;
      if (own !== null) block.push([own, gap]);
      if (block.length >= 40) {
        const half = (n) => block.map((each) => each[n]).sort((a, b) => a - b)[20];
        lastTime = half(0);
        if (wish.adapt && !busy) {
          adapt.next(lastTime / Math.max(half(1), 1));
          use(values);
        }
        block.length = 0;
        if (!busy) tell();
      }
      return own;
    }, () => null);
  }

  async function weigh() {
    if (busy) return;
    busy = true;
    const loop = [];
    if (!still) renderer.setAnimationLoop(null);
    let gap = 1000;
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const frame = async () => {
      const before = await next();
      const time = await draw();
      if (loop.push(before) > 1) gap = Math.min(gap, Math.max(4, loop.at(-1) - loop.at(-2)));
      return time;
    };
    const wasAdapting = wish.adapt;
    wish.adapt = false;
    const costs = await measure(Object.keys(LEVELS), (name) => use({ ...LEVELS[name], upscaler: "fsr1" }), frame, (share) => onStatus(`Measuring all levels in turns: ${Math.round(100 * share)} %`));
    wish.adapt = wasAdapting;
    use(values);
    busy = false;
    if (!still) renderer.setAnimationLoop(draw);
    if (costs.ultra === null) return void onStatus("This browser doesn't tell how long the graphics card takes.");
    const list = Object.entries(costs).map(([name, time]) => `${name} ${time.toFixed(1)} ms (${Math.round((100 * time) / costs.ultra)} %)`);
    onStatus(`On this computer: ${list.join(", ")}. Suggested: ${suggest(costs, 16.7)}.`);
    block.length = 0;
    return costs;
  }

  function set(name, value) {
    if (busy) return;
    if (name === "weigh") return void weigh();
    if (name === "level") values = value === "own" ? values : { ...values, ...LEVELS[value] };
    else if (name === "work") work.value = value ? 400 : 0;
    else if (name in tuning) tuning[name].value = Number(value);
    else if (name === "at") way = Number(value);
    else if (name === "sharpen") wish.sharpen = value === "auto" ? null : Number(value);
    else if (name === "finer") wish.finer = Number(value);
    else if (name === "wires") thinnest.value = value ? 0.5 : 0;
    else if (name === "drive" || name === "adapt") {
      wish[name] = value;
      if (name === "adapt") adapt.share = 1;
    } else if (name === "zoom") Object.assign(canvas.style, { transform: value ? "scale(5)" : "", transformOrigin: "36% 38%", imageRendering: value ? "pixelated" : "" });
    else values = { ...values, [name]: ["smoothing", "upscaler", "isSteady"].includes(name) ? value : Number(value) };
    use(values);
    block.length = 0;
    tell();
    // For the page: choosing a level moves the single settings, and changing one of them may leave the level.
    return { ...values, level: levelOf(values) };
  }
  use(values);
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, weigh, values: () => values, pause: (paused) => void (busy || renderer.setAnimationLoop(paused ? null : draw)), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
