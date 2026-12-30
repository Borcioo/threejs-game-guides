/** The demo: MSAA, FXAA, TAAU and FSR 1 side by side in motion, their mistakes in color, and their time and quality on the computer in front of you. */
import * as THREE from "three/webgpu";
import { makePicture } from "../settings/picture.js";
import { tuning } from "../settings/steady.js";
import { drawnLines, LAP, makeWorld, mipBias, work } from "../settings/world.js";
import { chart } from "./chart.js";
import { apart, brightness, Compare } from "./compare.js";

const HAZE = 0xc6d3da;
/** Ways to choose from. `stock` is TAAU as three.js brings it. */
const WAYS = {
  none: { smoothing: "none", upscaler: "stretch" },
  fxaa: { smoothing: "fxaa", upscaler: "fsr1" },
  msaa: { smoothing: "msaa", upscaler: "fsr1" },
  taau: { smoothing: "taau", isSteady: true },
  stock: { smoothing: "taau", isSteady: false },
};
/** What the chart compares: name, way, percent of the resolution. */
const LIST = [["Nothing", "none", 100], ["FXAA", "fxaa", 100], ["MSAA 4x", "msaa", 100], ["TAAU 100 %", "taau", 100], ["TAAU 67 %", "taau", 67], ["FXAA + FSR 1, 67 %", "fxaa", 67], ["TAAU 50 %", "taau", 50], ["FXAA + FSR 1, 50 %", "fxaa", 50], ["TAAU 67 %, as it comes", "stock", 67]];
const TRUTH = { smoothing: "msaa", upscaler: "stretch", scale: 200 };

export async function startEdges(canvas, { forceWebGL = false, still = false, onStatus = () => {}, onBoard = () => {} } = {}) {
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
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xbcd6f2, 0xa18563, 1.7));
  const world = makeWorld(scene, Math.min(8, renderer.getMaxAnisotropy()));
  const timer = new THREE.GPUTimer(renderer);
  const compare = new Compare(renderer);

  const values = { left: "msaa", leftScale: 100, right: "taau", rightScale: 67, sharpen: "auto" };
  const wish = { drive: true, slow: false };
  const sides = {};
  /** Makes the picture of a side anew if something else is wanted there. */
  function use(side, way, scale) {
    const key = `${way} ${scale}`;
    if (sides[side]?.key === key) return;
    sides[side]?.picture.dispose();
    const asked = way === "truth" ? TRUTH : { ...WAYS[way], scale };
    sides[side] = { key, asked, picture: makePicture(renderer, scene, camera, asked) };
  }
  use("truth", "truth", 200);
  const choose = () => {
    use("left", values.left, values.leftScale);
    use("right", values.right, values.rightScale);
  };
  choose();

  /** Each side wants its own textures, wires and sharpness, though all look at the same things. */
  function drawSide(side) {
    const { asked, picture } = sides[side];
    const joins = asked.smoothing === "taau";
    mipBias.value = Math.log2(asked.scale / 100) - (joins ? 0.7 : 0);
    drawnLines.value = (canvas.height * asked.scale) / 100;
    tuning.sharpness.value = 2 - (values.sharpen === "auto" ? Math.min(70, 2.1 * (100 - asked.scale)) : values.sharpen) / 50;
    compare[side].draw(renderer, canvas.width, canvas.height, () => picture.render());
  }

  let [way, last, time, busy] = [0, performance.now(), 0, false];
  /** Moves everything on by so many seconds. */
  function move(seconds) {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (wish.drive) way = (way + (wish.slow ? 0.7 : 7) * seconds) % LAP;
    time += wish.slow ? seconds / 10 : seconds;
    camera.position.set(0.2, 1.55, 40 - way);
    camera.lookAt(0.2 - 1.3, 2.5, 40 - way - 10);
    sun.position.set(-26, 34, 40 - way + 2);
    sun.target.position.set(0, 0, 40 - way - 24);
    world.turn(time);
  }
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (busy) return;
    move(seconds);
    // The true picture costs the most, so only when it is asked for.
    if (compare.view.value > 0) drawSide("truth");
    drawSide("left");
    drawSide("right");
    compare.show();
  }

  const [WARM, FRAMES, ROUNDS] = [16, 40, 3];
  /** Each way drives the same stretch in the same steps of 1/60 s, whatever the screen does. So the numbers of two ways, and of two computers, fit together. */
  async function weigh(frame = () => new Promise((resolve) => requestAnimationFrame(resolve))) {
    if (busy) return;
    busy = true;
    const before = { way, time, ...wish };
    Object.assign(wish, { drive: true, slow: false });
    const rows = LIST.map(([name]) => ({ name, times: [], time: null, error: 0, flicker: 0 }));
    for (let round = 0; round < ROUNDS; round++) for (const [i, [, kind, scale]] of LIST.entries()) {
      onStatus(`Comparing: ${Math.round((100 * (round * LIST.length + i)) / (ROUNDS * LIST.length))} %`);
      use("left", kind, scale);
      [way, time] = [4, 0];
      for (let n = 0; n < FRAMES; n++) {
        await frame();
        move(1 / 60);
        timer.begin();
        drawSide("left");
        const spent = timer.end();
        // The last two are held against the truth. It is drawn in every frame all the same: a card with little to do slows down, and then the cheap ways
        // would look dearer than they are. This keeps it equally busy with each.
        drawSide("truth");
        compare.show();
        // The answer comes some frames later. Nobody waits for it, or the card would go idle and slow down.
        spent.then((each) => n >= WARM && n < FRAMES - 2 && each && rows[i].times.push(each.delta), () => {});
      }
      if (round > 0) continue;
      const [now, old, real, realOld] = await Promise.all([compare.left.now, compare.left.before, compare.truth.now, compare.truth.before].map((target) => brightness(renderer, target)));
      rows[i].error = apart((k) => now[k] - real[k], now.length);
      rows[i].flicker = apart((k) => now[k] - old[k] - (real[k] - realOld[k]), now.length);
    }
    for (let n = 0; n < 5; n++) await frame();
    for (const row of rows) if (row.times.length) row.time = row.times.sort((a, b) => a - b)[row.times.length >> 1];
    ({ way, time } = before);
    Object.assign(wish, { drive: before.drive, slow: before.slow });
    choose();
    busy = false;
    onBoard(chart(rows, `This computer, ${canvas.width} x ${canvas.height}. Shorter is better.`));
    tell();
    return rows;
  }

  const tell = () => onStatus(compare.view.value === 0 ? "" : compare.view.value === 1 ? "Bright: far from a picture with 16 samples for each pixel. Dark: right." : "Bright: changes from frame to frame though the true picture doesn't. Best seen while driving slowly.");
  function set(name, value) {
    if (busy) return;
    if (name === "weigh") return void weigh();
    if (name === "split") compare.split.value = Number(value) / 100;
    else if (name === "view") compare.view.value = { picture: 0, error: 1, flicker: 2 }[value];
    else if (name === "work") work.value = value ? 400 : 0;
    else if (name === "drive" || name === "slow") wish[name] = value;
    else if (name === "at") [way, time] = [Number(value), 0];
    else if (name === "zoom") Object.assign(canvas.style, { transform: value ? "scale(4)" : "", transformOrigin: "50% 62%", imageRendering: value ? "pixelated" : "" });
    else if (name === "sharpen") values.sharpen = value === "auto" ? value : Number(value);
    else if (name in tuning) tuning[name].value = Number(value);
    else values[name] = name.endsWith("Scale") ? Number(value) : value;
    choose();
    tell();
  }
  if (!still) renderer.setAnimationLoop(draw);
  // The line between both follows the mouse or the finger.
  canvas.addEventListener("pointermove", ({ offsetX, buttons, pointerType }) => {
    if (buttons || pointerType === "mouse") compare.split.value = Math.min(1, Math.max(0, offsetX / canvas.clientWidth));
  });
  return { renderer, draw, set, weigh, compare, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
