/** The demo: a small sandy island, a painted sky, and the sea around it. */
import * as THREE from "three/webgpu";
import { cameraPosition, clamp, dot, float, fog, Fn, max, mix, normalize, positionLocal, positionWorld, smoothstep, uniform, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bakeCoast } from "./coast.js";
import { FOAM_SIZE } from "./foam.js";
import { noise, seaMaterial } from "./material.js";
import { CELLS, layTiles, MAX_TILES } from "./tiles.js";
import { FRAMES, SIZE } from "./waves.js";

/** Height of the island above still water, meters. Any function will do. */
export function islandHeight(x, z) {
  const a = Math.atan2(z, x);
  const inland = 300 + 40 * Math.sin(2 * a + 1) + 25 * Math.sin(3 * a) + 12 * Math.sin(7 * a + 2) - Math.hypot(x, z);
  if (inland < 0) return 0.045 * inland - 0.0006 * inland * inland;
  const dunes = Math.min(1, Math.max(0, (inland - 35) / 130)) ** 1.5;
  return 0.05 * Math.min(inland, 60) + dunes * (9 + 5 * Math.sin(x / 31 + 2 * Math.sin(z / 47)) + 3 * Math.sin(z / 19 + x / 53));
}

const TIMES = {
  day: { sun: [0.32, 0.55, -0.77], light: 0xfff1dc, power: 4.2, zenith: 0x2468c4, horizon: 0xc4deee, glow: 0xfff3da, exposure: 1 },
  sunset: { sun: [0.5, 0.13, -0.85], light: 0xffb070, power: 3.6, zenith: 0x6a6a98, horizon: 0xf0a070, glow: 0xffc070, exposure: 1.15 },
};
const VIEWS = {
  beach: { eye: [-20, 2.3, 1], look: [6, 0.6, -28] },
  above: { eye: [-60, 50, 45], look: [10, 0, -75] },
  open: { eye: [0, 160, -500], look: [60, 0, -1000] },
  top: { eye: [0, 700, -1800], look: [0, 0, -1801] },
};

export async function startSea(canvas, { forceWebGL = false, timeOfDay = "day", still = false } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 60_000);

  // Sky, haze and reflections all come from one function, so that the horizon always matches.
  const sky = { sun: uniform(new THREE.Vector3()), zenith: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), glow: uniform(new THREE.Color()) };
  const skyColor = Fn(([direction]) => {
    const up = max(direction.y, 0);
    const near = clamp(dot(direction, sky.sun), 0, 1);
    return mix(sky.horizon, sky.zenith, up.oneMinus().pow(4).oneMinus()).add(sky.glow.mul(near.pow(60).mul(0.35).add(near.pow(8).mul(0.12))));
  });
  const ray = normalize(positionWorld.sub(cameraPosition)); // not positionWorldDirection, which is something else
  const dome = (disc) => {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const way = normalize(positionLocal);
    material.colorNode = disc ? skyColor(way).add(sky.glow.mul(smoothstep(0.99955, 0.9998, dot(way, sky.sun)).mul(6))) : skyColor(way);
    return new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), material);
  };
  const background = dome(true);
  background.scale.setScalar(50_000);
  background.frustumCulled = false;
  background.renderOrder = -10;
  scene.add(background);
  const flat = normalize(vec3(ray.x, 0.0, ray.z));
  scene.fogNode = fog(skyColor(flat), smoothstep(200, 14_000, positionWorld.sub(cameraPosition).length()).pow(0.8));
  const sunLight = new THREE.DirectionalLight();
  scene.add(sunLight);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const mirrorScene = new THREE.Scene();
  mirrorScene.add(dome(false));
  function setTime(name) {
    const { sun, light, power, zenith, horizon, glow, exposure } = TIMES[name];
    renderer.toneMappingExposure = exposure;
    sky.sun.value.set(...sun).normalize();
    sky.zenith.value.set(zenith);
    sky.horizon.value.set(horizon);
    sky.glow.value.set(glow);
    sunLight.color.set(light);
    sunLight.intensity = power;
    sunLight.position.copy(sky.sun.value);
    const old = scene.environment;
    scene.environmentIntensity = 1.15;
    scene.environment = pmrem.fromScene(mirrorScene).texture;
    old?.dispose();
  }

  // The land. Sand that the waves have reached is darker, flatter and shines.
  const ground = new THREE.PlaneGeometry(960, 960, 480, 480).rotateX(-Math.PI / 2);
  const corners = ground.attributes.position;
  for (let i = 0; i < corners.count; i++) corners.setY(i, islandHeight(corners.getX(i), corners.getZ(i)));
  ground.computeVertexNormals();
  const sand = new THREE.MeshStandardNodeMaterial();
  const at = positionWorld.xz;
  const above = positionWorld.y.add(noise(at.div(6.5)).mul(0.2)).add(noise(at.div(0.8)).mul(0.03)).toVar();
  const wet = smoothstep(1.05, 0.35, above).toVar();
  const grain = noise(at.div(0.06)).mul(0.12).add(noise(at.div(0.7)).mul(0.1)).add(noise(at.div(9)).mul(0.16)).add(0.8);
  const dry = vec3(0.74, 0.55, 0.34).mul(grain);
  sand.colorNode = dry.mul(mix(vec3(1), vec3(0.52, 0.465, 0.4), wet));
  sand.roughnessNode = mix(float(0.95), 0.38, smoothstep(0.42, 0.22, above));
  scene.add(new THREE.Mesh(ground, sand));

  // What the sea is made of.
  const worker = new Worker(new URL("./bake.worker.js", import.meta.url), { type: "module" });
  const baked = await new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => resolve(data);
    worker.onerror = reject;
  });
  worker.terminate();
  const repeat = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true };
  const grid = { from: -1000, cell: 5, size: 401 };
  const maps = {
    waves: Object.assign(new THREE.DataArrayTexture(baked.waves, SIZE, SIZE, FRAMES), repeat),
    foam: Object.assign(new THREE.DataTexture(baked.foam, FOAM_SIZE, FOAM_SIZE), repeat),
    // Half floats can be filtered everywhere, full floats cannot.
    coast: Object.assign(new THREE.DataTexture(Uint16Array.from(bakeCoast(islandHeight, grid), THREE.DataUtils.toHalfFloat), grid.size, grid.size, THREE.RGBAFormat, THREE.HalfFloatType), { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true }),
  };
  const { material, patching, view } = seaMaterial(maps, grid, sky.sun);

  const tile = new THREE.PlaneGeometry(CELLS, CELLS, CELLS, CELLS).rotateX(-Math.PI / 2).translate(CELLS / 2, 0, CELLS / 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setIndex(tile.index);
  geometry.setAttribute("position", tile.attributes.position);
  geometry.setAttribute("normal", tile.attributes.normal);
  const tiles = new THREE.InstancedBufferAttribute(new Float32Array(4 * MAX_TILES), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("tile", tiles);
  const sea = new THREE.Mesh(geometry, material);
  sea.frustumCulled = false;
  scene.add(sea);

  const controls = new OrbitControls(camera, canvas);
  controls.maxDistance = 1500;
  /** Places are told from the waterline of the windy side. */
  const shore = (() => {
    let z = -200;
    while (islandHeight(0, z) > 0) z -= 1;
    return z;
  })();
  function setView(name) {
    const { eye, look } = VIEWS[name];
    camera.position.set(eye[0], eye[1], eye[2] + shore);
    controls.target.set(look[0], look[1], look[2] + shore);
    controls.update();
  }

  const frustum = new THREE.Frustum();
  const box = new THREE.Box3();
  const isVisible = (x, z, side) => frustum.intersectsBox(box.set(box.min.set(x, -2, z), box.max.set(x + side, 2, z + side)));
  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.y = Math.max(camera.position.y, 1.2, islandHeight(camera.position.x, camera.position.z) + 1.2);
    camera.updateMatrixWorld();
    background.position.copy(camera.position);
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    geometry.instanceCount = layTiles(camera.position, isVisible, tiles.array);
    tiles.needsUpdate = true;
    renderer.render(scene, camera);
  }
  setTime(timeOfDay);
  setView("above");
  if (!still) renderer.setAnimationLoop(draw);
  return {
    renderer, draw, setTime, setView,
    setPatching: (on) => void (patching.value = on ? 1 : 0),
    setPicture: (index) => void (view.value = index),
    pause: (paused) => renderer.setAnimationLoop(paused ? null : draw),
    isWebGPU: renderer.backend.isWebGPUBackend === true,
  };
}
