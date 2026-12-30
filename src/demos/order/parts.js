/** Everything in the scene that one can see through, and what stands behind it. */
import * as THREE from "three/webgpu";
import { abs, cameraProjectionMatrix, cameraViewMatrix, float, fract, instancedBufferAttribute, mix, positionGeometry, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, time, uniform, uv, varying, vec2, vec3, vec4, viewportDepthTexture, perspectiveDepthToViewZ, cameraNear, cameraFar, normalView, screenUV } from "three/tsl";

const wave = (at, size) => sin(at.x.mul(size).add(sin(at.y.mul(size * 0.7)).mul(1.7))).mul(sin(at.y.mul(size * 1.1).add(sin(at.x.mul(size * 0.6)).mul(1.9)))).mul(0.5).add(0.5);
const grain = (at, size) => fract(sin(at.x.mul(size).floor().mul(12.9).add(at.y.mul(size).floor().mul(78.2))).mul(43758));

/** 1: dust fades out where it comes close to something solid. */
export const soft = uniform(1);

export function makeSolid(scene) {
  const sand = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  sand.colorNode = mix(vec3(0.55, 0.38, 0.22), vec3(0.68, 0.5, 0.31), wave(positionWorld.xz, 0.21)).mul(grain(positionWorld.xz, 7).mul(0.1).add(0.92));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 60, 60).rotateX(-Math.PI / 2), sand);
  ground.receiveShadow = true;
  const rock = new THREE.MeshStandardNodeMaterial({ color: 0x9a6a48, roughness: 1, flatShading: true });
  scene.add(ground);
  for (const [x, z, size, turn] of [[-15, -26, 6, 0.4], [-9, -31, 4, 2], [17, -34, 8, 1.1], [7.5, -14, 1.7, 3], [-7, -9, 1.1, 5], [26, -20, 4, 0.2], [-28, -40, 9, 1.7]]) {
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), rock);
    stone.position.set(x, 0.1 * size, z);
    stone.rotation.y = turn;
    stone.scale.set(1.2, 0.75, 1);
    stone.castShadow = stone.receiveShadow = true;
    scene.add(stone);
  }
}

/** A road that lies on the sand as a strip of its own, with worn edges. It also goes on behind the eye, so its middle is right beside the eye, nearer than the window. */
export function makeRoad() {
  const steps = 130;
  const [at, uvs, index] = [[], [], []];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const z = 78 - 136 * t;
    const on = (16 - z) / 100;
    const x = 3.5 * Math.sin(2.6 * on) + 5 * on * on;
    for (const side of [-1, 1]) {
      at.push(x + side * 2.3, 0.03, z);
      uvs.push((side + 1) / 2, t * 34);
    }
    if (i < steps) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)).setIndex(index);
  shape.computeVertexNormals();
  const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.9 });
  const across = abs(uv().x.sub(0.5)).mul(2);
  const line = smoothstep(0.035, 0.02, abs(across)).mul(smoothstep(0.45, 0.42, fract(uv().y).sub(0.25).abs().mul(1.6)));
  material.colorNode = mix(vec3(0.17, 0.16, 0.155).mul(grain(positionWorld.xz, 14).mul(0.35).add(0.85)), vec3(0.85, 0.8, 0.68), line);
  material.opacityNode = smoothstep(1, 0.86, across.add(wave(positionWorld.xz, 2.7).mul(0.12)));
  const mesh = new THREE.Mesh(shape, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function makePond() {
  const material = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.12, metalness: 0 });
  const away = positionLocal.xz.length().add(wave(positionLocal.xz, 0.9).mul(0.9));
  material.colorNode = mix(vec3(0.03, 0.2, 0.22), vec3(0.3, 0.45, 0.38), smoothstep(1.5, 5, away)).add(wave(positionWorld.xz.add(vec2(time.mul(0.3), time.mul(0.2))), 3.1).pow(6).mul(0.12));
  material.opacityNode = smoothstep(5.2, 3.6, away).mul(0.88);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 12, 1, 1).rotateX(-Math.PI / 2), material);
  mesh.position.set(-5, 0.02, -7);
  return mesh;
}

/** Dust that drifts over the road. All puffs are one draw; they are so thin that their order among each other can't be seen. */
export function makeDust() {
  const count = 24;
  const places = new Float32Array(4 * count);
  for (let i = 0; i < count; i++) {
    const t = ((i * 0.618) % 1) * 2 - 1;
    places.set([2 + 6 * t, 0.2 + 0.8 * ((i * 0.377) % 1), -9 + 5 * (((i * 0.733) % 1) * 2 - 1), 2.4 + 2.6 * ((i * 0.271) % 1)], 4 * i);
  }
  const place = instancedBufferAttribute(new THREE.InstancedBufferAttribute(places, 4));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const drift = vec3(sin(time.mul(0.25).add(place.w.mul(9))).mul(0.8), sin(time.mul(0.4).add(place.x)).mul(0.15), 0);
  const middle = cameraViewMatrix.mul(vec4(place.xyz.add(drift), 1));
  const corner = middle.add(vec4(positionGeometry.xy.mul(place.w), 0, 0));
  material.vertexNode = cameraProjectionMatrix.mul(corner);
  const away = uv().sub(0.5).length().mul(2);
  const uneven = wave(uv().mul(7).add(varying(place.xz).mul(3)), 1).mul(0.5).add(0.5);
  // How far behind this puff the next solid thing is.
  const behind = perspectiveDepthToViewZ(viewportDepthTexture(screenUV).r, cameraNear, cameraFar).negate();
  const room = behind.add(varying(corner.z)).div(3).clamp(0, 1);
  material.colorNode = vec3(0.62, 0.4, 0.22);
  material.opacityNode = smoothstep(1, 0.1, away).mul(uneven).mul(0.8).mul(mix(float(1), room, soft));
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
  mesh.position.set(2, 0.6, -9); // only for the order: the shader above places the puffs
  mesh.frustumCulled = false;
  return mesh;
}

/** An arrow that shows the way: light in the air. */
export function makeArrow() {
  const shape = new THREE.Shape([[-0.5, -1], [0, -0.55], [0.5, -1], [0.5, -0.2], [0, 0.35], [-0.5, -0.2]].map(([x, y]) => new THREE.Vector2(1.5 * x, 1.5 * y)));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.colorNode = vec3(1, 0.42, 0.06).mul(1.6);
  material.opacityNode = float(0.85);
  const group = new THREE.Group();
  for (const [z, x] of [[-4, 3.1], [-17, 4.3]]) {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
    mesh.position.set(x, 1.7, z);
    group.add(mesh);
  }
  return group;
}

/** A dark window in a frame, close to the eye. */
export function makeWindow() {
  const group = new THREE.Group();
  const [wide, high] = [3.5, 2.1];
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // Darker the flatter one looks through it, and a little of the sky in it.
  const flat = normalView.dot(positionViewDirection).abs().oneMinus();
  material.colorNode = mix(vec3(0.012, 0.03, 0.04), vec3(0.55, 0.68, 0.75), flat.pow(4).mul(0.5).add(smoothstep(0.03, 0, abs(fract(positionLocal.x.mul(0.33).add(positionLocal.y.mul(0.24))).sub(0.5)).sub(0.05)).mul(0.07)));
  material.opacityNode = float(0.72);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), material);
  const metal = new THREE.MeshStandardNodeMaterial({ color: 0x2c2f33, roughness: 0.5, metalness: 0.6 });
  const bar = (w, h, x, y) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), metal);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    group.add(mesh);
  };
  for (const side of [-1, 1]) {
    bar(0.09, high + 0.18, (side * (wide + 0.09)) / 2, 0);
    bar(wide, 0.09, 0, (side * (high + 0.09)) / 2);
    bar(0.09, 1.2, side * 1.2, -high / 2 - 0.6);
  }
  group.add(pane);
  group.position.set(0.4, 1.95, 7);
  group.rotation.y = 0.16;
  return { group, pane };
}
