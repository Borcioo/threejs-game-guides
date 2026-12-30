/** The demo: a drive through a grove. Every tree has three versions, and one can choose how they change. */
import * as THREE from "three/webgpu";
import { fract, mix, positionWorld, sin, vec3 } from "three/tsl";
import { CHANGING, comes, Copies, goes } from "./copies.js";
import { pixelsOf, Versions, versionFor } from "./choose.js";
import { lots, makeTree } from "./tree.js";

const HAZE = 0xd3dade;
const [COUNT, HALF, TALL] = [3000, 260, 6];
const MARKS = [0x6fd06a, 0xf2c14e, 0xe8604c];

const heightAt = (x, z) => 1.6 * Math.sin(x / 41) * Math.cos(z / 33);

export async function startDetail(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 80, 290);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 600);
  const sun = new THREE.DirectionalLight(0xffe7c4, 4.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 });
  sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target, new THREE.HemisphereLight(0xc4d9f0, 0x9b8058, 1.9));

  const land = new THREE.PlaneGeometry(2 * HALF + 200, 2 * HALF + 200, 140, 140).rotateX(-Math.PI / 2);
  const corners = land.getAttribute("position");
  for (let i = 0; i < corners.count; i++) corners.setY(i, heightAt(corners.getX(i), corners.getZ(i)));
  land.computeVertexNormals();
  const soil = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const wave = sin(positionWorld.x.mul(0.19).add(sin(positionWorld.z.mul(0.13)).mul(2))).mul(sin(positionWorld.z.mul(0.23).add(sin(positionWorld.x.mul(0.11)).mul(2))));
  soil.colorNode = mix(vec3(0.5, 0.4, 0.23), vec3(0.36, 0.37, 0.16), wave.mul(0.5).add(0.5)).mul(fract(sin(positionWorld.x.floor().mul(12.9).add(positionWorld.z.floor().mul(78.2))).mul(43758)).mul(0.05).add(0.95));
  const ground = new THREE.Mesh(land, soil);
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- trees
  const random = lots(21);
  const helper = new THREE.Object3D();
  const trees = [];
  while (trees.length < COUNT) {
    const [x, z] = [(2 * random() - 1) * HALF, (2 * random() - 1) * HALF];
    if (Math.abs(x - wayAt(z)) < 4) continue;
    const size = 0.7 + 0.7 * random();
    helper.position.set(x, heightAt(x, z) - 0.05, z);
    helper.rotation.y = 6.28 * random();
    helper.scale.setScalar(size);
    helper.updateMatrix();
    trees.push({ x, z, size, matrix: helper.matrix.clone(), ball: new THREE.Sphere(new THREE.Vector3(x, heightAt(x, z) + 3 * size, z), 3.8 * size) });
  }
  const materials = [];
  const makeMaterial = (version) => {
    const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    materials.push({ material, version });
    return material;
  };
  const copies = [0, 1, 2].map((version) => new Copies(makeTree(version), makeMaterial(version), COUNT));
  for (const { whole, changing } of copies) scene.add(whole, changing);
  const versions = new Versions(COUNT);

  const wish = { way: "fade", border: 260, calm: true, marks: false, drive: true, lens: 50, finest: false };
  const seen = new THREE.Frustum();
  let isFresh = true;
  let changes = 0;
  function choose(now, lines) {
    const borders = [wish.border, wish.border / 3.4];
    let isNew = isFresh;
    let changing = 0;
    trees.forEach(({ x, z, size, ball }, i) => {
      const away = Math.hypot(x - camera.position.x, z - camera.position.z);
      const own = versions.of[i];
      const version = wish.finest ? 0 : versionFor(pixelsOf(TALL * size, away, camera.fov, lines), borders, own.version, wish.calm);
      const before = own.version;
      if (versions.put(i, version, now, wish.way === "fade" && !isFresh && changing < CHANGING / 2, seen.intersectsSphere(ball))) isNew = true;
      if (before !== null && before !== own.version) changes++;
      if (own.from !== null) changing++;
    });
    if (isNew) {
      const whole = [[], [], []];
      trees.forEach(({ matrix }, i) => {
        const own = versions.of[i];
        if (own.from === null) whole[own.version].push(matrix);
      });
      copies.forEach((each, version) => each.fillWhole(whole[version]));
    }
    if (changing || isNew) {
      const lists = [[], [], []];
      if (changing) trees.forEach(({ matrix }, i) => {
        const own = versions.of[i];
        if (own.from === null) return;
        const share = versions.shareOf(i, now);
        lists[own.version].push({ matrix, state: comes(share) });
        lists[own.from].push({ matrix, state: goes(share) });
      });
      copies.forEach((each, version) => each.fillChanging(lists[version].slice(0, CHANGING)));
    }
    isFresh = false;
  }

  function mark() {
    for (const { copies: each, version } of copies.map((copies, version) => ({ copies, version }))) for (const { material } of each.meshes) {
      material.vertexColors = !wish.marks;
      material.color.set(wish.marks ? MARKS[version] : 0xffffff);
      material.needsUpdate = true;
    }
  }

  function set(name, value) {
    if (["border", "lens"].includes(name)) wish[name] = Number(value);
    else wish[name] = value;
    if (name === "marks") mark();
    // A new border changes hundreds at once: no reason to show each one.
    if (["border", "finest"].includes(name)) isFresh = true;
  }

  let [way, last, frame, since] = [60, performance.now(), 0, performance.now()];
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    }
    camera.fov = wish.lens;
    camera.updateProjectionMatrix();
    if (wish.drive) way = ((way + 9 * seconds + HALF) % (2 * HALF)) - HALF;
    const z = -way;
    camera.position.set(wayAt(z), heightAt(wayAt(z), z) + 1.9, z);
    camera.lookAt(wayAt(z - 22), heightAt(wayAt(z - 22), z - 22) + 2.4, z - 22);
    camera.updateMatrixWorld();
    // As it was drawn last: only what was seen then can be seen to change.
    choose(now / 1000, canvas.height);
    seen.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    sun.target.position.set(camera.position.x, 0, z - 40);
    sun.position.set(-70, 85, 40).add(sun.target.position);
    renderer.render(scene, camera);
    if (frame++ % 30 === 0) {
      const counts = copies.map(({ whole, changing }) => whole.count + changing.count);
      const drawn = copies.reduce((sum, { triangles }, i) => sum + triangles * counts[i], 0);
      const all = COUNT * copies[0].triangles;
      const rate = (1000 * changes) / Math.max(1, now - since);
      onStatus(`${counts.map((n, i) => `${n.toLocaleString("en")} trees of ${copies[i].triangles.toLocaleString("en")} triangles`).join(" · ")}\n${(drawn / 1e6).toFixed(2)} million triangles instead of ${(all / 1e6).toFixed(1)} million · ${rate.toFixed(0)} changes a second`);
      [changes, since] = [0, now];
    }
  }
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}

/** The middle of the track. */
const wayAt = (z) => 9 * Math.sin(z / 31) + 5 * Math.sin(z / 13);
