/** The demo: a walk through hills. Near land is worked out for every picture, far land comes out of a texture. */
import * as THREE from "three/webgpu";
import { interleavedGradientNoise, mix, screenCoordinate, uniform, vec3 } from "three/tsl";
import { heightAt, octaves, PIECES, pieceShape, SIDE } from "./ground.js";
import { Kept, landMaterial, worked } from "./kept.js";

const HAZE = 0xcfd8de;
/** Seconds in which a piece goes over from one to the other. */
const TURNS = 0.5;
const LAYERS = 160;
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
  const wish = { use: true, border: 128, size: 512, sharp: true, drive: true, view: "low" };
  const near = landMaterial(worked, vec3(1));
  const nearPart = landMaterial(worked, vec3(1));
  nearPart.maskNode = isTurned.not();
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
  }
  build();
  for (let j = 0; j < PIECES; j++) for (let i = 0; i < PIECES; i++) {
    const shape = pieceShape(i, j);
    const [own, other] = [new THREE.Mesh(shape, near), new THREE.Mesh(shape, far)];
    other.visible = false;
    scene.add(own, other);
    pieces.push({ shape, own, other, layer: null, share: 0 });
  }

  const eye = new THREE.Vector3();
  const sight = new THREE.Frustum();
  let painted = 0;
  function keep(seconds, lines) {
    // Where a texel is as large as a pixel: nearer than this one would see that it is a picture.
    const sharp = (SIDE / kept.size) * (lines / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    const border = wish.sharp ? Math.max(wish.border, sharp) : wish.border;
    let room = 1;
    for (const piece of pieces) {
      const away = piece.shape.boundingBox.distanceToPoint(eye);
      const wants = wish.use && away > border * (piece.share > 0 ? BACK : 1);
      const isSeen = sight.intersectsBox(piece.shape.boundingBox);
      // One for each picture: painting costs about as much as that piece filling the screen.
      if (wants && piece.layer === null && room && isSeen) {
        piece.layer = kept.paint(renderer, piece.shape);
        room = 0;
        painted++;
      }
      const goal = wants && piece.layer !== null ? 1 : 0;
      const step = isSeen ? seconds / TURNS : 1;
      piece.share += Math.max(-step, Math.min(step, goal - piece.share));
      if (piece.share === 0 && !wants && piece.layer !== null) {
        kept.release(piece.layer);
        piece.layer = null;
      }
      const isPart = piece.share > 0 && piece.share < 1;
      piece.own.visible = piece.share < 1;
      piece.other.visible = piece.share > 0;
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
    } else {
      wish[name] = ["border", "size"].includes(name) ? Number(value) : value;
      if (name === "size") build();
    }
    times.length = 0;
  }

  const timer = new THREE.GPUTimer(renderer);
  const times = [];
  let [way, last, frame, waiting] = [0, performance.now(), 0, 0];
  function draw(now = performance.now()) {
    const seconds = Math.min(0.1, (now - last) / 1000);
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
    sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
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
      onStatus(`${inSight.filter((piece) => piece.share === 1).length} of ${inSight.length} pieces in sight come out of the texture (${kept.megabytes.toFixed(0)} MB) · painted ${painted} since the start · graphics card ${card}`);
    }
  }
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
