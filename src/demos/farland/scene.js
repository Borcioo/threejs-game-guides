/** The demo: a walk through hills. Mounds have a shape only near the eye. Far land has the shape of the hills and comes out of a texture. */
import * as THREE from "three/webgpu";
import { interleavedGradientNoise, mix, screenCoordinate, uniform, vec3 } from "three/tsl";
import { COARSE, FINE, heightAt, octaves, PIECES, pieceShape, shaded, SIDE } from "./ground.js";
import { eyeAt, Kept, landMaterial, reach, worked } from "./kept.js";

const HAZE = 0xcfd8de;
/** Seconds in which a piece goes over from one to the other. */
const TURNS = 0.5;
const LAYERS = 80;
/** A piece goes back only when it is this much nearer than the border. */
const BACK = 0.88;

export async function startFarland(canvas, { forceWebGL = false, still = false, onStatus = () => {} } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HAZE);
  scene.fog = new THREE.Fog(HAZE, 120, 760);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 1600);
  const sun = new THREE.DirectionalLight(0xffe6c4, 4);
  sun.position.set(-60, 42, 30);
  scene.add(sun, new THREE.HemisphereLight(0xbfd6f0, 0x9a7450, 1.4));

  // ---- both ways to draw a piece, each also for the time of the change, when it shares the pixels with the other
  const marks = uniform(0);
  const share = uniform(1).onObjectUpdate(({ object }) => object.userData.share);
  const isTurned = interleavedGradientNoise(screenCoordinate.xy).lessThan(share);
  const wish = { use: true, border: 128, size: 512, sharp: true, drive: true, view: "low", reach: 70, grid: false };
  const near = landMaterial(worked, vec3(1));
  const nearPart = landMaterial(worked, vec3(1));
  nearPart.maskNode = isTurned.not();
  const fine = landMaterial(worked, mix(vec3(1), vec3(1.5, 0.95, 0.6), marks), true);
  let kept, far, farPart;
  const pieces = [];
  function build() {
    for (const piece of pieces) Object.assign(piece, { layer: null, share: 0 });
    for (const each of [kept, far, farPart]) each?.dispose();
    kept = new Kept(wish.size, LAYERS, Math.min(8, renderer.getMaxAnisotropy()));
    const tint = mix(vec3(1), vec3(0.5, 1.05, 1.5), marks);
    far = landMaterial(kept.read, tint);
    farPart = landMaterial(kept.read, tint);
    farPart.maskNode = isTurned;
    grid();
  }
  function grid() {
    for (const each of [near, nearPart, fine, far, farPart]) each.wireframe = wish.grid;
  }
  build();
  for (let j = 0; j < PIECES; j++) for (let i = 0; i < PIECES; i++) {
    const shape = pieceShape(i, j, COARSE);
    const [own, other] = [new THREE.Mesh(shape, near), new THREE.Mesh(shape, far)];
    other.visible = false;
    scene.add(own, other);
    const close = new THREE.Mesh(shape, fine);
    close.visible = false;
    scene.add(close);
    pieces.push({ i, j, shape, own, other, close, isFine: false, layer: null, share: 0 });
  }

  const eye = new THREE.Vector3();
  const sight = new THREE.Frustum();
  let painted = 0;
  /** Fine pieces are made as the eye comes near, one for each picture, and thrown away behind it. */
  function refine() {
    let room = still ? Infinity : 1;
    for (const piece of pieces) {
      const { min, max } = piece.shape.boundingBox;
      const away = Math.hypot(Math.max(min.x - eye.x, 0, eye.x - max.x), Math.max(min.z - eye.z, 0, eye.z - max.z));
      if (away < wish.reach + 10 && piece.close.geometry === piece.shape && room-- > 0) piece.close.geometry = pieceShape(piece.i, piece.j, FINE);
      else if (away > wish.reach + 40 && piece.close.geometry !== piece.shape) {
        piece.close.geometry.dispose();
        piece.close.geometry = piece.shape;
      }
      // From here on all its corners lie on the coarse triangles, so nobody sees the change.
      piece.isFine = away < wish.reach && piece.close.geometry !== piece.shape;
    }
  }
  function keep(seconds, lines) {
    // Where a texel is as large as a pixel: nearer than this one would see that it is a picture.
    const sharp = (SIDE / kept.size) * (lines / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    const border = wish.sharp ? Math.max(wish.border, sharp) : wish.border;
    let room = 1;
    const spare = () => {
      const old = pieces.find((piece) => piece.layer !== null && !sight.intersectsBox(piece.shape.boundingBox));
      if (!old) return;
      kept.release(old.layer);
      Object.assign(old, { layer: null, share: 0 });
    };
    for (const piece of pieces) {
      const away = piece.shape.boundingBox.distanceToPoint(eye);
      const wants = wish.use && !piece.isFine && away > border * (piece.share > 0 ? BACK : 1);
      const isSeen = sight.intersectsBox(piece.shape.boundingBox);
      // One for each picture: painting costs about as much as that piece filling the screen.
      if (wants && piece.layer === null && room && isSeen) {
        if (!kept.free.length) spare();
        piece.layer = kept.paint(renderer, piece.shape);
        room = 0;
        if (piece.layer !== null) painted++;
      }
      const goal = wants && piece.layer !== null ? 1 : 0;
      const step = isSeen ? seconds / TURNS : 1;
      piece.share += Math.max(-step, Math.min(step, goal - piece.share));
      if (piece.share === 0 && !wants && piece.layer !== null) {
        kept.release(piece.layer);
        piece.layer = null;
      }
      const isPart = piece.share > 0 && piece.share < 1;
      piece.close.visible = piece.isFine;
      piece.own.visible = !piece.isFine && piece.share < 1;
      piece.other.visible = !piece.isFine && piece.share > 0;
      piece.own.material = isPart ? nearPart : near;
      piece.other.material = isPart ? farPart : far;
      piece.own.userData.share = piece.other.userData.share = piece.share;
      piece.other.userData.layer = piece.layer ?? 0;
    }
  }

  function set(name, value) {
    if (name === "marks") marks.value = value ? 1 : 0;
    else if (name === "octaves") {
      octaves.value = Number(value);
      build();
    } else if (name === "shade") {
      shaded.value = value ? 1 : 0;
      build();
    } else {
      wish[name] = ["border", "size", "reach"].includes(name) ? Number(value) : value;
      if (name === "size") build();
      else if (name === "reach") reach.value = Math.max(0.001, wish.reach);
      else if (name === "grid") grid();
    }
    times.length = 0;
  }

  const timer = new THREE.GPUTimer(renderer);
  const times = [];
  let [way, last, frame, waiting] = [0, performance.now(), 0, 0];
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (wish.drive) way += 9 * seconds;
    // Round and round, looking ahead and a little outwards.
    const [turn, far] = [way / 110, 110];
    const [x, z] = [far * Math.cos(turn), far * Math.sin(turn)];
    const [a, b] = [0.75 * far * Math.cos(turn + 1.1) + 60 * Math.cos(turn), 0.75 * far * Math.sin(turn + 1.1) + 60 * Math.sin(turn)];
    const high = wish.view === "high" ? 55 : 3;
    camera.position.set(x, heightAt(x, z) + high, z);
    camera.lookAt(a, heightAt(a, b) + (wish.view === "high" ? 8 : 4), b);
    camera.updateMatrixWorld();
    eye.copy(camera.position);
    eyeAt.value.copy(eye);
    sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    refine();
    keep(seconds, canvas.height);
    const asks = waiting < 4;
    if (asks) timer.begin();
    renderer.render(scene, camera);
    if (asks) {
      waiting++;
      timer.end().then((time) => time && times.push(time.delta) > 60 && times.shift(), () => {}).finally(() => waiting--);
    }
    if (frame++ % 30 === 0) {
      const inSight = pieces.filter(({ shape }) => sight.intersectsBox(shape.boundingBox));
      const card = times.length > 20 ? `${[...times].sort((a, b) => a - b)[times.length >> 1].toFixed(2)} ms` : "not told yet";
      const triangles = (all) => (inSight.reduce((sum, piece) => sum + 2 * (all || piece.isFine ? FINE : COARSE) ** 2, 0) / 1e3).toFixed(0);
      onStatus(`${triangles()},000 triangles in sight, ${triangles(true)},000 with mounds everywhere · ${inSight.filter((piece) => piece.share === 1).length} of ${inSight.length} pieces come out of the texture (${kept.megabytes.toFixed(0)} MB) · painted ${painted} since the start · graphics card ${card}`);
    }
  }
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
