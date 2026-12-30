/** The demo: an evening drive with every effect as a switch, and what each costs on the computer in front of you. */
import * as THREE from "three/webgpu";
import { color, mix, positionWorldDirection, smoothstep, uniform, vec3 } from "three/tsl";
import { measure } from "../settings/costs.js";
import { LAP, lots, makeWorld } from "../settings/world.js";
import { EFFECTS, makeEffects } from "./effects.js";

const NAMES = { hollows: "ambient occlusion", contact: "contact shadows", rays: "sun rays", focus: "depth of field", blur: "motion blur", glow: "bloom", sharp: "sharpening", fringes: "color fringes", corners: "vignette", grain: "film grain" };
/** Low, and just so that the wheels of the wind pumps pass in front of it. */
const TO_SUN = new THREE.Vector3(-0.298, 0.197, -1).normalize();

/** Crates and stones beside the road: corners and gaps, in which hollows and short shadows show. */
function makeThings(scene) {
  const random = lots(21);
  const wood = new THREE.MeshStandardNodeMaterial({ color: 0xa98a62, roughness: 0.9 });
  const stone = new THREE.MeshStandardNodeMaterial({ color: 0x9a8f83, roughness: 1 });
  const board = new THREE.BoxGeometry(1, 0.16, 0.05);
  const rock = new THREE.IcosahedronGeometry(1, 2);
  const at = rock.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    v.multiplyScalar(0.8 + 0.22 * Math.sin(3.1 * v.x + 1) * Math.sin(2.7 * v.y) + 0.12 * Math.sin(6 * v.z + 2 * v.x));
    at.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  rock.computeVertexNormals();
  const helper = new THREE.Object3D();
  const [boards, rocks] = [[], []];
  const put = (list, position, turn, size) => {
    helper.position.set(...position);
    helper.rotation.set(...turn);
    helper.scale.set(...size);
    helper.updateMatrix();
    list.push(helper.matrix.clone());
  };
  for (let z = 60; z > -330; z -= LAP / 2) {
    const side = Math.round(z / (LAP / 2)) % 2 ? 1 : -1;
    for (const [x, y, turn] of [[3.3, 0, 0.2], [4.5, 0, -0.15], [3.8, 1.02, 0.5]]) {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      for (let wall = 0; wall < 4; wall++) for (let row = 0; row < 5; row++) {
        const a = turn + (wall * Math.PI) / 2;
        put(boards, [side * x + 0.5 * Math.sin(a), y + 0.1 + 0.2 * row, z + 0.5 * Math.cos(a)], [0, a, 0], [1, 1, 1]);
      }
      for (let row = 0; row < 5; row++) put(boards, [side * x + (row - 2) * 0.2 * sin, y + 0.98, z + (row - 2) * 0.2 * cos], [Math.PI / 2, 0, -turn], [1, 1, 1]);
    }
    for (let n = 0; n < 9; n++) put(rocks, [(random() < 0.5 ? -1 : 1) * (2.6 + 3 * random()), 0.05, z - 8 - 10 * random()], [0, 6.28 * random(), 0], Array(3).fill(0.12 + 0.35 * random() ** 2));
  }
  for (const [shape, material, list] of [[board, wood, boards], [rock, stone, rocks]]) {
    const mesh = new THREE.InstancedMesh(shape, material, list.length);
    list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
    scene.add(mesh);
  }
}

export async function startEffects(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const toward = positionWorldDirection.dot(uniform(TO_SUN));
  const sky = mix(color(0xe6b684), color(0x6f8fb4), smoothstep(-0.02, 0.45, positionWorldDirection.y));
  // The disc of the sun is much brighter than white: only so bloom can tell it from a bright wall.
  scene.backgroundNode = sky.mul(1.1).add(vec3(1, 0.62, 0.3).mul(toward.max(0).pow(40).mul(0.9))).add(vec3(1, 0.85, 0.6).mul(smoothstep(0.99972, 0.99982, toward).mul(40)));
  scene.fog = new THREE.Fog(0xd8b48e, 50, 260);
  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 500);
  const sun = new THREE.DirectionalLight(0xffc88e, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 220 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xa9c1e6, 0xa18563, 1.6));
  const world = makeWorld(scene, Math.min(8, renderer.getMaxAnisotropy()));
  makeThings(scene);
  const timer = new THREE.GPUTimer(renderer);
  const shutter = uniform(0.5);

  const on = new Set(["hollows", "rays", "glow"]);
  const wish = { drive: true, all: true };
  let picture = null;
  function use(names) {
    picture?.dispose();
    picture = makeEffects(renderer, scene, camera, sun, new Set(names), shutter);
  }
  const now = () => (wish.all ? on : new Set());

  let [way, last, lastTime, busy] = [0, performance.now(), null, false];
  const block = [];
  const tell = () => onStatus(`${now().size ? [...EFFECTS].filter((name) => on.has(name)).map((name) => NAMES[name]).join(", ") : "No effects"} · graphics card ${lastTime === null ? "doesn't tell its time" : `${lastTime.toFixed(2)} ms`}`);
  function draw(time = performance.now()) {
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (wish.drive) way = (way + 9 * seconds) % LAP;
    // The shutter stands open for 1/120 s, however many frames there are.
    if (seconds > 0) shutter.value = Math.min(1, 1 / 120 / seconds);
    camera.position.set(0.4, 1.5, 40 - way);
    camera.lookAt(0.2, 1.9, 40 - way - 10);
    sun.target.position.set(0, 0, 40 - way - 28);
    sun.position.copy(sun.target.position).addScaledVector(TO_SUN, 110);
    world.turn(time / 1000);
    timer.begin();
    picture.render();
    return timer.end().then((spent) => {
      const own = spent?.delta ?? null;
      if (own !== null) block.push(own);
      if (block.length >= 40) {
        lastTime = block.sort((a, b) => a - b)[20];
        block.length = 0;
        if (!busy) tell();
      }
      return own;
    }, () => null);
  }

  async function weigh() {
    if (busy) return;
    busy = true;
    if (!still) renderer.setAnimationLoop(null);
    const frame = async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      return draw();
    };
    const costs = await measure(["none", ...EFFECTS], (name) => use(name === "none" ? [] : [name]), frame, (share) => onStatus(`Measuring each effect in turns: ${Math.round(100 * share)} %`));
    use(now());
    busy = false;
    if (!still) renderer.setAnimationLoop(draw);
    block.length = 0;
    if (costs.none === null) return void onStatus("This browser doesn't tell how long the graphics card takes.");
    onStatus(`Without effects ${costs.none.toFixed(2)} ms. More for each: ${EFFECTS.map((name) => `${NAMES[name]} ${Math.max(0, costs[name] - costs.none).toFixed(2)}`).join(", ")}.`);
    return costs;
  }

  function set(name, value) {
    if (busy) return;
    if (name === "weigh") return void weigh();
    if (name === "at") way = Number(value);
    else if (name === "drive") wish.drive = value;
    else {
      if (name === "all") wish.all = value;
      else if (value) on.add(name);
      else on.delete(name);
      use(now());
    }
    block.length = 0;
    tell();
  }
  use(now());
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, weigh, pause: (paused) => void (busy || renderer.setAnimationLoop(paused ? null : draw)), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
