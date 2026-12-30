/** Paints pieces of land into the layers of a texture, once, and reads them from there. */
import * as THREE from "three/webgpu";
import { attribute, cameraViewMatrix, mix, normalize, normalWorldGeometry, outputStruct, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { groundAt } from "./ground.js";

export class Kept {
  /** `size`: texels along a piece; `layers`: how many pieces there is room for. */
  constructor(size, layers, anisotropy) {
    Object.assign(this, { size, layers });
    this.free = Array.from({ length: layers }, (_, i) => i);
    this.target = new THREE.RenderTarget(size, size, { depth: layers, count: 2, depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, mipmapsAutoUpdate: false, anisotropy });
    const [colors, normals] = this.target.textures;
    // 8 bits are only enough for dark colors with the curve of sRGB.
    colors.colorSpace = THREE.SRGBColorSpace;

    const painting = new THREE.NodeMaterial();
    Object.assign(painting, { depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const { color, normal } = groundAt(positionWorld.xz, normalize(normalWorldGeometry));
    painting.fragmentNode = outputStruct(vec4(color, 1), vec4(normal.mul(0.5).add(0.5), 1));
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), painting);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene().add(this.mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000);
    this.camera.up.set(0, 0, -1);

    /** Color and normal of the piece that is being drawn. Each mesh knows its layer. */
    const layer = uniform(0, "int").onObjectUpdate(({ object }) => object.userData.layer ?? 0);
    this.read = () => {
      // The camera above has north at the top of its picture, where v is 0; on the piece it is 1.
      const at = vec2(uv().x, uv().y.oneMinus());
      const picture = (map) => texture(map, at).depth(layer);
      return { color: picture(colors).rgb, normal: normalize(picture(normals).xyz.mul(2).sub(1)) };
    };
  }

  /** Megabytes on the card: two textures of 4 bytes, and a third more for the smaller sizes. */
  get megabytes() {
    return (2 * 4 * (4 / 3) * this.size ** 2 * this.layers) / 2 ** 20;
  }

  /** Paints one piece. Gives its layer, or null when there is no room. */
  paint(renderer, shape) {
    const layer = this.free.pop();
    if (layer === undefined) return null;
    const { min, max } = shape.boundingBox;
    const { camera, mesh, scene, target } = this;
    mesh.geometry = shape;
    const half = (max.x - min.x) / 2;
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, far: max.y - min.y + 20 });
    camera.position.set(min.x + half, max.y + 10, min.z + half);
    camera.lookAt(min.x + half, 0, min.z + half);
    camera.updateProjectionMatrix();
    const before = renderer.getRenderTarget();
    // Every size is painted by itself. Asking three.js for them would make those of all layers anew.
    for (let level = 0; level <= Math.log2(this.size) - 2; level++) {
      renderer.setRenderTarget(target, layer, level);
      renderer.render(scene, camera);
    }
    renderer.setRenderTarget(before);
    return layer;
  }
  release(layer) {
    this.free.push(layer);
  }
  dispose() {
    this.target.dispose();
    this.mesh.material.dispose();
  }
}

/** How far from the eye the mounds are there as a shape, meters, and the eye itself. */
export const [reach, eyeAt] = [uniform(70), uniform(new THREE.Vector3())];
/** The share of that way where the mounds begin to sink. */
const SINKS = 0.6;

/** The same light on both: only where color and normal come from differs. A fine piece sinks into the coarse triangles far away. */
export function landMaterial(from, tint, isFine = false) {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const { color, normal } = from();
  material.colorNode = color.mul(tint);
  material.normalNode = cameraViewMatrix.mul(vec4(normal, 0)).xyz.normalize();
  if (isFine) {
    const away = positionGeometry.xz.sub(eyeAt.xz).length();
    const left = smoothstep(reach, reach.mul(SINKS), away);
    material.positionNode = vec3(positionGeometry.x, mix(attribute("coarse", "float"), positionGeometry.y, left), positionGeometry.z);
  }
  return material;
}
export const worked = () => groundAt(positionWorld.xz, normalize(normalWorldGeometry));
