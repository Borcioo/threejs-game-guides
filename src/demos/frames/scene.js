/** The demo: a field of stones with switches that load the processor, the graphics card or the way between them. */
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { graph } from "./graph.js";
import { ground, heightAt, layers } from "./ground.js";
import { Meter } from "./meter.js";
import { bySquares, places, separate, stoneShape, together } from "./stones.js";
import { prepare, surprise } from "./surprise.js";
import { tumbleweeds } from "./uploads.js";

const HAZE = 0xe3cfb4;
const WAYS = { separate, together, squares: bySquares };
const LIMITS = {
  processor: "The processor sets the pace: fewer objects help, fewer pixels don't.",
  "graphics card": "The graphics card sets the pace: fewer pixels or a simpler shader help, fewer objects don't.",
  both: "Both are full: the slower one sets the pace.",
  screen: "Neither is full: the screen sets the pace.",
  unknown: "Too slow, but this browser doesn't tell the time of the card. Lower the resolution: if that helps, it is the card.",
};

export async function startFrames(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 60, 260);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 500);
  camera.position.set(0, 7, 22);
  const sun = new THREE.DirectionalLight(0xffe2ba, 4);
  sun.position.set(-40, 45, 15);
  const weeds = tumbleweeds(heightAt);
  scene.add(sun, new THREE.HemisphereLight(0xbcd4ee, 0x9a7048, 1.6), ground(), weeds.mesh);

  // ---- stones
  const shape = stoneShape();
  const material = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.95 });
  // Single objects share one material, so they share one color as well.
  const plain = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color().setHSL(0.075, 0.3, 0.4), roughness: 0.95 });
  const wish = { way: "separate", count: 3000, scale: 1, send: "changed", ready: true };
  let field = null;
  function lay() {
    if (field) {
      scene.remove(field);
      // Shape and material stay; copies have buffers of their own.
      for (const part of field.children) if (part.isInstancedMesh) part.dispose();
    }
    field = WAYS[wish.way](places(wish.count, heightAt), shape, wish.way === "separate" ? plain : material);
    scene.add(field);
  }

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { maxPolarAngle: 1.5, minDistance: 3, maxDistance: 80 });
  controls.target.set(0, 1.5, 0);
  controls.update();

  // ---- something new
  let guest = null;
  async function appear() {
    const thing = surprise();
    const side = 5 * (Math.random() - 0.5);
    thing.position.set(side, heightAt(side, 9) + 1.2, 9);
    if (wish.ready) await prepare(renderer, thing, camera, scene);
    if (guest) {
      scene.remove(guest);
      guest.geometry.dispose();
      guest.material.dispose();
    }
    scene.add((guest = thing));
  }

  // ---- measuring
  const meter = new Meter(renderer);
  const paint = graph(canvas);
  let [frame, calls, triangles] = [0, 0, 0];
  function tell() {
    const all = meter.summary();
    if (!all) return onStatus("Measuring…");
    const ms = (value) => (value === null ? "not told" : `${value.toFixed(1)} ms`);
    const sent = all.sent > 1e6 ? `${(all.sent / 1e6).toFixed(1)} MB` : `${Math.round(all.sent / 1e3)} KB`;
    onStatus(`${LIMITS[all.limit]}\nFrame ${ms(all.gap)}, longest ${ms(all.longest)} · processor ${ms(all.cpu)} · graphics card ${ms(all.gpu)} · ${calls} draw calls · ${(triangles / 1e6).toFixed(2)} million triangles · ${sent} sent per frame`);
  }

  function set(name, value) {
    if (name === "appear") return void appear();
    if (name === "layers") layers.value = Number(value);
    else if (name === "scale") wish.scale = Number(value) / 100;
    else if (name === "count") wish.count = Number(value);
    else wish[name] = value;
    if (name === "way" || name === "count") lay();
    if (name !== "ready") meter.forget();
  }

  function draw(now = performance.now()) {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio) * wish.scale;
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.6);
    meter.frame(now, () => {
      weeds.update(now / 1000, wish.send);
      renderer.render(scene, camera);
    });
    ({ drawCalls: calls, triangles } = renderer.info.render);
    if (guest) guest.rotation.y = now / 900;
    paint(meter.frames);
    if (frame++ % 30 === 0) tell();
  }
  lay();
  if (!still) renderer.setAnimationLoop(draw);
  return {
    renderer,
    meter,
    draw,
    set,
    pause(paused) {
      meter.forget();
      renderer.setAnimationLoop(paused ? null : draw);
    },
    isWebGPU: renderer.backend.isWebGPUBackend === true,
  };
}
