/** A line on the land that is as wide on the screen from near and far, and dots where a mountain hides it. */
import * as THREE from "three/webgpu";
import { Line2 } from "three/addons/lines/webgpu/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { ROUTE } from "./island.js";

export function makeRoute() {
  const way = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), true);
  const points = way.getSpacedPoints(900);
  const make = (color, linewidth, more) => new THREE.Line2NodeMaterial({ color, linewidth, transparent: true, depthWrite: false, fog: false, ...more });
  const parts = [
    // Where something lies in front of it, and only there.
    make(0xfff0e0, 2.6, { dashed: true, dashSize: 1, gapSize: 1.3, depthFunc: THREE.GreaterDepth, opacity: 0.85 }),
    make(0x1a0c06, 6.5, { opacity: 0.75 }),
    make(0xff6a1a, 3.6),
  ].map((material, i) => Object.assign(new Line2(new LineGeometry(), material), { renderOrder: 5 + i, frustumCulled: false }));
  const group = new THREE.Group().add(...parts);

  return {
    group,
    points,
    /** Lays it on the land. `away`: how far the camera is; from there the line needs more room above the ground. */
    lay(heightAt, raised, away) {
      const lift = Math.max(3, 0.0035 * away);
      const places = points.flatMap(({ x, z }) => [x, raised * Math.max(0, heightAt(x, z)) + lift, z]);
      for (const line of parts) {
        line.geometry.dispose();
        line.geometry = new LineGeometry().setPositions(places);
      }
      parts[0].computeLineDistances();
      Object.assign(parts[0].material, { dashSize: 0.007 * away, gapSize: 0.009 * away });
    },
  };
}
