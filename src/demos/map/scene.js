/** The demo: an island as a miniature. Drag to move, wheel to zoom, right mouse button to turn. */
import * as THREE from "three/webgpu";
import { TO_SUN } from "./bake.js";
import { fine, makeGround, raised } from "./ground.js";
import { PLACES, reader } from "./island.js";
import { makeLabels } from "./labels.js";
import { makeLens } from "./lens.js";
import { makeRoute } from "./route.js";
import { makeThings } from "./things.js";
import { MapView } from "./view.js";

const SEA = 0x164a66;
const WHOLE = { x: -200, z: 250, away: 20000, yaw: 0, pitch: 0.82 };

function baker() {
  const worker = new Worker(new URL("./bake.worker.js", import.meta.url), { type: "module" });
  return (raised) =>
    new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = reject;
      worker.postMessage(raised);
    });
}

export async function startMap(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const bake = baker();
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  const [land] = await Promise.all([bake(raised.value), renderer.init()]);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const readHeight = reader(land.heights);
  /** As it is drawn. */
  const heightAt = (x, z) => raised.value * Math.max(0, readHeight(x, z));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SEA);
  const ground = makeGround(land, Math.min(8, renderer.getMaxAnisotropy()));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(400000, 400000).rotateX(-Math.PI / 2).translate(0, -30, 0), new THREE.MeshStandardNodeMaterial({ color: SEA, roughness: 1 }));
  const things = makeThings(readHeight);
  const route = makeRoute();
  const sun = new THREE.DirectionalLight(0xffe4c0, 4.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 4;
  scene.add(ground.mesh, sea, things.group, route.group, sun, sun.target, new THREE.HemisphereLight(0xb9d4f2, 0xd0a477, 2.3));

  const view = new MapView(heightAt, WHOLE);
  const lens = makeLens(renderer, scene, view.camera);
  const wish = { large: true, still: true };
  let laidFor = 0;
  let isStale = true;
  const stand = () => {
    things.stand(raised.value, wish.large);
    laidFor = 0;
    isStale = true;
  };
  stand();

  function show(id) {
    const place = PLACES.find((each) => each.id === id);
    if (!place) return view.fly(WHOLE);
    const [x, z] = place.at;
    view.fly({ x, z, away: place.away, yaw: place.yaw, pitch: place.pitch ?? 0.6 });
  }
  const label = makeLabels(canvas, PLACES, show);

  // ---- hands
  const spotOf = ({ clientX, clientY }) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    return [(clientX - left) / width, (clientY - top) / height];
  };
  const fingers = new Map();
  const middle = () => [...fingers.values()].reduce(([a, b], { at: [u, v] }) => [a + u / fingers.size, b + v / fingers.size], [0, 0]);
  const spread = () => {
    const [a, b] = [...fingers.values()].map(({ at }) => at);
    return Math.hypot((a[0] - b[0]) * canvas.clientWidth, (a[1] - b[1]) * canvas.clientHeight);
  };
  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { at: spotOf(event), turns: event.button === 2 || event.shiftKey });
    view.hold(middle());
  });
  canvas.addEventListener("pointermove", (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const before = fingers.size === 2 ? spread() : 0;
    const from = finger.at;
    finger.at = spotOf(event);
    isStale = true;
    if (finger.turns) view.turn(2.5 * (from[0] - finger.at[0]), 1.5 * (finger.at[1] - from[1]));
    else if (fingers.size === 2) view.zoom(before / Math.max(1, spread()), middle());
    else view.drag(finger.at);
  });
  for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, (event) => {
    fingers.delete(event.pointerId);
    if (fingers.size) view.hold(middle());
    else view.letGo();
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    view.zoom(Math.exp(0.0016 * Math.max(-200, Math.min(200, event.deltaY))), spotOf(event));
  }, { passive: false });

  let latest = 0;
  async function set(name, value) {
    if (name === "place") show(value);
    if (name === "blur") lens.strength.value = Number(value) / 100;
    if (name === "fine") fine.value = value ? 1 : 0;
    if (name === "large") {
      wish.large = value;
      stand();
    }
    if (name === "still") wish.still = value;
    if (name === "route") route.group.visible = value;
    if (name === "raised") {
      raised.value = Number(value);
      stand();
      // The shadows belong to a height as well. The newest wish wins.
      const own = ++latest;
      const { light } = await bake(raised.value);
      if (own === latest) ground.relight(light);
    }
    isStale = true;
  }

  // ---- pictures, only when something has changed
  let [last, drawn, since, rate] = [performance.now(), 0, performance.now(), 0];
  function draw(now = performance.now(), isAsked = true) {
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (now - since > 500) {
      rate = (1000 * drawn) / (now - since);
      [drawn, since] = [0, now];
      onStatus(`Drawn ${Math.round(rate)} times a second. ${things.count.toLocaleString("en")} trees and houses, 524,288 triangles of land.`);
    }
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      view.camera.aspect = w / h;
      isStale = true;
    }
    if (!isAsked && wish.still && !isStale && !view.isMoving) return;
    isStale = false;
    drawn++;
    view.update(seconds);
    const { x, z, away } = view.now;
    // The line is laid anew when the distance has changed by a quarter.
    if (Math.abs(Math.log(away / (laidFor || 1e-9))) > 0.22) route.lay(readHeight, raised.value, (laidFor = away));
    lens.focus.value = view.camera.position.distanceTo({ x, y: heightAt(x, z), z });
    // Shadows of trees where the camera looks. Mountains have theirs in the texture.
    const reach = Math.min(4500, 0.55 * away);
    sun.target.position.set(x, heightAt(x, z), z);
    sun.position.set(...TO_SUN).setLength(9000).add(sun.target.position);
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1000, far: 20000 });
    sun.shadow.camera.updateProjectionMatrix();
    lens.pipeline.render();
    label((place) => {
      const at = new THREE.Vector3(place.at[0], heightAt(...place.at), place.at[1]);
      const isHidden = view.isHidden(at);
      at.project(view.camera);
      return { u: (at.x + 1) / 2, v: (1 - at.y) / 2, isHidden };
    });
  }
  const loop = (now) => draw(now, false);
  if (!still) renderer.setAnimationLoop(loop);
  return { renderer, view, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : loop), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
