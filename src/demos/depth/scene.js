/** The demo: a ground and a wall of two triangles each, drawn with depth on the right and without on the left. */
import * as THREE from "three/webgpu";
import { mix, normalize, positionLocal, positionWorld, smoothstep, vec3 } from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { DEPTH, deepMaterial } from "./depth.js";
import { SIZE, SURFACES } from "./surfaces.js";

const HAZE = 0xcfd9de;
const SKY = 0x5b8fc4;
const WALL = { width: 12, height: 4, z: -4 };
const VIEWS = {
  ground: { from: [2.2, 1.15, 3.4], to: [-0.4, 0, -0.4] },
  low: { from: [0.6, 0.5, 5], to: [0, 0.2, -1] },
  wall: { from: [3.3, 1.7, -1.1], to: [-0.5, 1.75, -4] },
  above: { from: [0, 3.6, 2.4], to: [0, 0, 1.6] },
};
const OTHERS = { color: [0, "Color only"], normal: [1, "Normal map"], once: [2, "One look"], none: [3, ""] };

/** The line between the two halves. Drag it, or move it with the arrow keys. */
function divider(canvas) {
  const line = document.createElement("div");
  line.tabIndex = 0;
  line.setAttribute("role", "slider");
  line.setAttribute("aria-label", "Border between the picture without depth and the one with depth");
  Object.assign(line.style, { position: "absolute", top: 0, bottom: 0, width: "24px", marginLeft: "-12px", cursor: "ew-resize", touchAction: "none", background: "linear-gradient(#fff, #fff) center / 2px 100% no-repeat" });
  const label = (side) => {
    const text = document.createElement("span");
    Object.assign(text.style, { position: "absolute", top: "12px", [side]: "22px", whiteSpace: "nowrap", font: "600 13px/1 system-ui, sans-serif", color: "#fff", textShadow: "0 1px 3px #000c", pointerEvents: "none" });
    line.append(text);
    return text;
  };
  const [left, right] = [label("right"), label("left")];
  right.textContent = "With depth";
  const put = (share) => {
    DEPTH.divide.value = Math.min(0.98, Math.max(0.02, share));
    line.style.left = `${100 * DEPTH.divide.value}%`;
    line.setAttribute("aria-valuenow", String(Math.round(100 * DEPTH.divide.value)));
  };
  line.addEventListener("pointerdown", (event) => line.setPointerCapture(event.pointerId));
  line.addEventListener("pointermove", ({ pointerId, clientX }) => {
    const { left, width } = canvas.getBoundingClientRect();
    if (line.hasPointerCapture(pointerId)) put((clientX - left) / width);
  });
  line.addEventListener("keydown", (event) => {
    const by = { ArrowLeft: -0.02, ArrowRight: 0.02 }[event.key];
    if (!by) return;
    event.preventDefault();
    put(DEPTH.divide.value + by);
  });
  put(0.5);
  canvas.after(line);
  return (name) => {
    line.hidden = name === "none";
    left.textContent = OTHERS[name][1];
    DEPTH.other.value = OTHERS[name][0];
  };
}

/** Bakes surfaces in the background, each once and in its own worker. */
function baker(anisotropy) {
  const picture = (pixels, colorSpace) =>
    Object.assign(new THREE.DataTexture(pixels, SIZE, SIZE), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, colorSpace, needsUpdate: true });
  const baked = new Map();
  const bake = async (name) => {
    const worker = new Worker(new URL("./bake.worker.js", import.meta.url), { type: "module" });
    try {
      const { colors, details } = await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => resolve(data);
        worker.onerror = reject;
        worker.postMessage(name);
      });
      return { colors: picture(colors, THREE.SRGBColorSpace), details: picture(details, THREE.NoColorSpace) };
    } finally {
      worker.terminate();
    }
  };
  return (name) => {
    if (!baked.has(name)) baked.set(name, bake(name));
    return baked.get(name);
  };
}

export async function startDepth(canvas, { forceWebGL = false, still = false } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 25, 90);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 400);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.material.colorNode = mix(vec3(...new THREE.Color(HAZE)), vec3(...new THREE.Color(SKY)), smoothstep(0, 0.6, normalize(positionLocal).y));
  scene.add(dome);

  const sun = new THREE.DirectionalLight(0xffe6c4, 4.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new THREE.HemisphereLight(0xb4cdec, 0xa98560, 1.5));

  const bake = baker(Math.min(8, renderer.getMaxAnisotropy()));
  const [X, Y, Z] = [vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1)];
  const lying = { at: positionWorld.xz, across: X, along: Z, out: Y };
  const standing = { at: positionWorld.xy, across: X, along: Y, out: Z };

  // Two triangles each. That is all the geometry there is.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2));
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(WALL.width, WALL.height).translate(0, WALL.height / 2, WALL.z));
  ground.receiveShadow = wall.receiveShadow = true;
  // A thin body behind the wall, so that it has a back and throws a shadow.
  const body = new THREE.Mesh(new THREE.BoxGeometry(WALL.width, WALL.height, 0.5).translate(0, WALL.height / 2, WALL.z - 0.26), new THREE.MeshStandardNodeMaterial({ color: 0x9a6a48, roughness: 1 }));
  body.castShadow = true;
  scene.add(ground, wall, body);
  const mesh = new THREE.Group();
  for (const { geometry } of [ground, wall]) mesh.add(new THREE.LineSegments(new THREE.WireframeGeometry(geometry), new THREE.LineBasicNodeMaterial({ color: 0x00e5ff, depthTest: false, fog: false })));
  mesh.visible = false;
  scene.add(mesh);

  const materials = {};
  async function groundOf(name) {
    materials[name] ??= deepMaterial(await bake(name), SURFACES[name], lying);
    return materials[name];
  }
  const [stones, rock] = await Promise.all([groundOf("stones"), bake("rock")]);
  ground.material = stones;
  wall.material = deepMaterial(rock, SURFACES.rock, standing);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { minDistance: 0.4, maxDistance: 14, maxPolarAngle: 1.52 });
  const compareWith = divider(canvas);
  let wanted = "stones";
  async function set(name, value) {
    if (name === "view") {
      camera.position.set(...VIEWS[value].from);
      controls.target.set(...VIEWS[value].to);
      controls.update();
    }
    if (name === "surface") {
      wanted = value;
      const material = await groundOf(value);
      if (wanted === value) ground.material = material;
    }
    if (name === "compare") compareWith(value);
    if (name === "deep") DEPTH.deep.value = Number(value);
    if (name === "steps") DEPTH.steps.value = Number(value);
    if (name === "shadows") DEPTH.shadows.value = value ? 1 : 0;
    if (name === "mesh") mesh.visible = value;
    if (name === "sun") {
      const [height, side] = [(Number(value) * Math.PI) / 180, 1.3];
      DEPTH.toSun.value.set(-Math.cos(height) * Math.sin(side), Math.sin(height), Math.cos(height) * Math.cos(side));
      sun.position.copy(DEPTH.toSun.value).multiplyScalar(30);
    }
  }

  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    camera.position.y = Math.max(camera.position.y, 0.15);
    dome.position.copy(camera.position);
    renderer.render(scene, camera);
  }
  set("view", "ground");
  set("sun", 32);
  set("compare", "normal");
  if (!still) renderer.setAnimationLoop(draw);
  return { renderer, draw, set, divide: (share) => (DEPTH.divide.value = share), pause: (paused) => void renderer.setAnimationLoop(paused ? null : draw), isWebGPU: renderer.backend.isWebGPUBackend === true };
}
