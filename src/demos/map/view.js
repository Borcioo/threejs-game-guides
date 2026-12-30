/** The camera of a map: it turns around a place on the land, glides from place to place, and keeps the ground under the pointer. */
import * as THREE from "three/webgpu";
import { clamp, HALF, mix } from "./island.js";

/** Narrow, like a long lens: with a wide one, near things are much larger than far ones, and nothing looks small. */
export const LENS = 24;
const [NEAREST, FARTHEST] = [900, 30000];
/** Seconds of a flight, from next door to right across. */
const FLIGHT = [1.1, 2.6];

const eased = (t) => t * t * t * (t * (6 * t - 15) + 10);
const kept = (view) => ({ ...view, x: clamp(view.x, -HALF, HALF), z: clamp(view.z, -HALF, HALF), away: clamp(view.away, NEAREST, FARTHEST), pitch: clamp(view.pitch, 0.3, 1.45) });

export class MapView {
  camera = new THREE.PerspectiveCamera(LENS, 1, 10, 100000);
  #now;
  #flight = null;
  #held = null;
  #goal = null;
  #height = 0;

  /** `heightAt(x, z)`: the land as it is drawn, so already raised. */
  constructor(heightAt, start) {
    this.heightAt = heightAt;
    this.#now = kept(start);
    this.#height = heightAt(start.x, start.z);
    this.#place();
  }

  get now() {
    return this.#now;
  }
  get isMoving() {
    return this.#flight !== null || this.#goal !== null;
  }

  #place() {
    const { x, z, away, yaw, pitch } = this.#now;
    const flat = away * Math.cos(pitch);
    this.camera.position.set(x + flat * Math.sin(yaw), this.#height + away * Math.sin(pitch), z + flat * Math.cos(yaw));
    this.camera.lookAt(x, this.#height, z);
    // Near and far move along, or the depth buffer has too few steps from far away.
    Object.assign(this.camera, { near: 0.15 * away, far: Math.max(30000, 7 * away) });
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  fly(to, isAtOnce = false) {
    this.#held = this.#goal = null;
    const from = this.#now;
    to = kept({ ...from, ...to });
    // The shorter way around.
    from.yaw -= 2 * Math.PI * Math.round((from.yaw - to.yaw) / (2 * Math.PI));
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    // On long ways it rises, so that one sees where it goes.
    const hop = clamp(0.6 * far - 0.35 * Math.max(from.away, to.away), 0, 9000);
    const long = mix(...FLIGHT, Math.min(1, far / 7000 + Math.abs(Math.log(to.away / from.away)) / 4));
    this.#flight = { from, to, hop, long: isAtOnce ? 0 : long, flown: 0, rise: [this.#height, this.heightAt(to.x, to.z)] };
  }

  /** Call before each picture. */
  update(seconds) {
    if (this.#flight) {
      const { from, to, hop, long, rise } = this.#flight;
      this.#flight.flown += seconds;
      const t = long ? Math.min(1, this.#flight.flown / long) : 1;
      const s = eased(t);
      const between = (name) => mix(from[name], to[name], s);
      // Distances are mixed by their logarithm: from 16 km to 1 km, half way is 4 km.
      const away = Math.exp(mix(Math.log(from.away), Math.log(to.away), s)) + hop * 4 * s * (1 - s);
      this.#now = { x: between("x"), z: between("z"), yaw: between("yaw"), pitch: between("pitch"), away };
      this.#height = mix(...rise, s);
      if (t === 1) this.#flight = null;
    } else if (this.#goal) {
      const share = 1 - Math.exp(-11 * seconds);
      const away = Math.exp(mix(Math.log(this.#now.away), Math.log(this.#goal), share));
      this.#now = { ...this.#now, away: Math.abs(Math.log(away / this.#goal)) < 0.002 ? this.#goal : away };
      if (this.#now.away === this.#goal) this.#goal = null;
      this.#follow();
    }
    this.#place();
  }

  /** Where the ray through a place in the picture (0 to 1 each way) meets a level of this height. */
  levelAt([u, v], height) {
    const { position } = this.camera;
    const ray = new THREE.Vector3(2 * u - 1, 1 - 2 * v, 0.5).unproject(this.camera).sub(position);
    const far = (height - position.y) / ray.y;
    return { x: position.x + far * ray.x, y: height, z: position.z + far * ray.z };
  }
  /** The land that is seen there. A raycast against half a million triangles would find the same, but far slower. */
  groundAt(at) {
    const [top, bottom] = [this.levelAt(at, 1600), this.levelAt(at, 0)];
    const steps = 300;
    for (let n = 0; n <= steps; n++) {
      const [x, y, z] = ["x", "y", "z"].map((name) => mix(top[name], bottom[name], n / steps));
      if (Math.max(0, this.heightAt(x, z)) >= y) return { x, y, z };
    }
    return bottom;
  }

  /** Takes hold of the land under the pointer. */
  hold(at) {
    this.#flight = this.#goal = null;
    this.#held = { at, ...this.groundAt(at) };
  }
  drag(at) {
    if (!this.#held) return;
    this.#held.at = at;
    this.#follow();
  }
  letGo() {
    if (!this.#goal) this.#held = null;
  }
  /** `times` as far away as now; the land under the pointer stays there. */
  zoom(times, at) {
    this.#flight = null;
    this.#held = { at, ...this.groundAt(at) };
    this.#goal = clamp((this.#goal ?? this.#now.away) * times, NEAREST, FARTHEST);
  }
  turn(yaw, pitch) {
    this.#flight = null;
    this.#now = kept({ ...this.#now, yaw: this.#now.yaw + yaw, pitch: this.#now.pitch + pitch });
    this.#place();
  }
  /** Moves the map so that the held place is where the pointer is. It is compared at its own height, or it would slip on mountains. */
  #follow() {
    if (!this.#held) return;
    this.#place();
    const under = this.levelAt(this.#held.at, this.#held.y);
    this.#now = kept({ ...this.#now, x: this.#now.x + this.#held.x - under.x, z: this.#now.z + this.#held.z - under.z });
    this.#place();
  }

  /** Whether land lies between a place and the camera. */
  isHidden({ x, y, z }) {
    const { position } = this.camera;
    for (let n = 1; n < 60; n++) {
      const s = (n / 60) ** 2;
      if (this.heightAt(mix(x, position.x, s), mix(z, position.z, s)) > mix(y, position.y, s) + 4) return true;
    }
    return false;
  }
}
