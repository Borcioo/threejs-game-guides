/** The demo: road, pond, dust, arrows and dark glass behind each other, in the order of three.js or in a planned one. */
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { makeArrow, makeDust, makePond, makeRoad, makeSolid, makeWindow, soft } from "./parts.js";

/**
 * From back to front. What lies on the ground comes first: nothing one can see through is ever below it.
 * What floats in the air has 0, so three.js sorts it by its distance. The glass right before the eye comes last.
 */
export const ORDER = { road: -2, pond: -1, dust: 0, arrows: 0, glass: 1 };

export async function startOrder(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xb9d3e6);
  scene.fog = new THREE.Fog(0xcdd6d8, 40, 150);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 400);
  camera.position.set(-1.1, 2.1, 12.4);
  const sun = new THREE.DirectionalLight(0xffe6c2, 4);
  sun.position.set(-22, 26, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 100 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, new THREE.HemisphereLight(0xbcd8f4, 0xa67c50, 1.7));
  makeSolid(scene);
  const frame = makeWindow();
  const parts = { road: makeRoad(), pond: makePond(), dust: makeDust(), arrows: makeArrow(), glass: frame.pane };
  scene.add(parts.road, parts.pond, parts.dust, parts.arrows, frame.group);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { maxPolarAngle: 1.54, minDistance: 2, maxDistance: 40 });
  controls.target.set(0.6, 1.5, 2);
  controls.update();

  const wish = { order: "distance", writes: false };
  const each = (part, use) => part.traverse((object) => object.isMesh && use(object));
  function sort() {
    for (const [name, part] of Object.entries(parts)) each(part, (mesh) => {
      mesh.renderOrder = wish.order === "layers" ? ORDER[name] : 0;
      mesh.material.depthWrite = wish.writes;
    });
    tell();
  }
  /** Asks three.js in which order it drew them. */
  function tell() {
    const order = [];
    const names = new Map();
    for (const [name, part] of Object.entries(parts)) each(part, (mesh) => names.set(mesh, name));
    // Like the renderer itself: by the middle of the sphere around the mesh, not by its nearest point.
    const depth = (mesh) => {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      return mesh.geometry.boundingSphere.center.clone().applyMatrix4(mesh.matrixWorld).project(camera).z;
    };
    const list = [...names.keys()].map((mesh) => ({ name: names.get(mesh), order: mesh.renderOrder, z: depth(mesh) })).sort((a, b) => a.order - b.order || b.z - a.z);
    for (const { name } of list) if (order.at(-1) !== name) order.push(name);
    onStatus(`Drawn in this order: ${order.join(", ")}.`);
  }
  function set(name, value) {
    if (name === "soft") soft.value = value ? 1 : 0;
    else if (["road", "pond", "dust", "arrows", "glass"].includes(name)) (name === "glass" ? frame.group : parts[name]).visible = value;
    else {
      wish[name] = value;
      sort();
    }
  }
  let count = 0;
  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.y = Math.max(0.4, camera.position.y);
    renderer.render(scene, camera);
    if (count++ % 20 === 0) tell();
  }
  sort();
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, camera, controls, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
