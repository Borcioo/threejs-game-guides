/** Many copies of which a few move, and three ways to tell the graphics card. */
import * as THREE from "three/webgpu";
import { HALF, lots } from "./stones.js";

/** So many are in the buffer, and so many of them move. */
const [ALL, MOVING] = [60000, 60];

export function tumbleweeds(heightAt) {
  const shape = new THREE.TorusKnotGeometry(0.42, 0.05, 48, 4, 3, 5);
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshStandardNodeMaterial({ color: 0xb08a4e, roughness: 1 }), ALL);
  // Room for many, as a game keeps it. Only the first ones are in use.
  mesh.count = MOVING;
  mesh.frustumCulled = false;
  const random = lots(11);
  const own = Array.from({ length: MOVING }, () => ({ z: (2 * random() - 1) * 90, x: (2 * random() - 1) * 90, speed: 2 + 4 * random(), size: 0.7 + 0.7 * random() }));
  const helper = new THREE.Object3D();

  /** `send`: "all", "changed" or "none". */
  function update(seconds, send) {
    if (send === "none") return;
    own.forEach(({ x, z, speed, size }, i) => {
      const at = ((((x + HALF + speed * seconds) % 180) + 180) % 180) - 90;
      const hop = 0.5 * Math.abs(Math.sin(speed * seconds));
      helper.position.set(at, heightAt(at, z) + 0.45 * size + hop, z);
      helper.rotation.set(0.3 * i, 0, (-speed * seconds) / (0.5 * size));
      helper.scale.setScalar(size);
      helper.updateMatrix();
      mesh.setMatrixAt(i, helper.matrix);
    });
    const { instanceMatrix } = mesh;
    instanceMatrix.clearUpdateRanges();
    // Start and count are in numbers, not in copies: 16 for each matrix.
    if (send === "changed") instanceMatrix.addUpdateRange(0, 16 * MOVING);
    instanceMatrix.needsUpdate = true;
  }
  update(0, "all");
  return { mesh, update };
}
