/** All lamps as ONE light for three.js: a texture for those that stand still, a short list for those that move. */
import * as THREE from "three/webgpu";
import { abs, dot, Fn, If, length, Loop, max, mix, normalWorld, positionWorld, renderGroup, smoothstep, texture, uniform, uniformArray, vec2, vec3 } from "three/tsl";
import { FULL, HALF } from "./lightmap.js";

/** How many moving lights there can be. The shader is made for that number, so it never has to be made anew. */
export const MOVING = 8;
/** Above this height the light of the map fades: it knows only the ground. */
const ROOF = { from: 3.2, to: 6.5 };

export class LampLight extends THREE.Light {
  constructor(map) {
    super();
    this.map = map;
    /** Place and reach of each, then color and strength of each. One list, because every list takes one of the 12 uniform buffers. */
    this.moving = Array.from({ length: 2 * MOVING }, () => new THREE.Vector4());
  }
  /** `reach` 0 switches it off. */
  move(i, at, reach, color, power) {
    this.moving[i].set(at.x, at.y, at.z, reach);
    this.moving[MOVING + i].set(color.r * power, color.g * power, color.b * power, 0);
  }
}

class LampLightNode extends THREE.AnalyticLightNode {
  static get type() {
    return "LampLightNode";
  }
  constructor(light = null) {
    super(light);
    this.strength = uniform(1).setGroup(renderGroup);
  }
  /** three.js calls it before each picture. */
  update() {
    this.strength.value = this.light.intensity;
  }

  setup(builder) {
    const { map, moving } = this.light;
    const list = uniformArray(moving, "vec4").setGroup(renderGroup);
    const onGround = (at) => {
      const light = texture(map, at.add(HALF).div(2 * HALF)).level(0).rgb.toVar();
      return light.mul(light).mul(FULL);
    };
    const all = Fn(() => {
      const sum = vec3(0).toVar();
      const inside = max(abs(positionWorld.x), abs(positionWorld.z)).lessThan(HALF);
      If(this.strength.greaterThan(0).and(inside), () => {
        // A step out of the wall: right at it the map is dark, because the house stands there.
        const at = positionWorld.xz.add(normalWorld.xz.mul(0.5)).toVar();
        const light = onGround(at).toVar();
        // The map doesn't say where light comes from. But it gets brighter towards the lamp.
        const grey = vec3(0.333);
        const brighter = (x, z) => dot(onGround(at.add(vec2(x, z))).sub(light), grey);
        const slope = vec2(brighter(0.8, 0), brighter(0, 0.8)).toVar();
        const side = dot(normalWorld.xz, slope.div(length(slope).add(0.01)));
        const up = max(0, normalWorld.y);
        light.mulAssign(max(0.1, mix(side.mul(0.6).add(0.6), 1, up)));
        // Roofs lie above the lamps, so nothing falls on them.
        const isRoof = up.mul(smoothstep(1.8, 2.8, positionWorld.y));
        sum.assign(light.mul(smoothstep(ROOF.from, ROOF.to, positionWorld.y).oneMinus()).mul(isRoof.oneMinus()));
      });
      Loop(MOVING, ({ i }) => {
        const lamp = list.element(i).toVar();
        const way = lamp.xyz.sub(positionWorld).toVar();
        const far = length(way).toVar();
        If(far.lessThan(lamp.w), () => {
          const end = far.div(lamp.w).pow(4).oneMinus();
          sum.addAssign(list.element(i.add(MOVING)).rgb.mul(max(0, dot(normalWorld, way.div(far)))).mul(end.mul(end)).div(max(far.mul(far), 0.05)));
        });
      });
      return sum.mul(this.strength);
    })();
    builder.context.irradiance.addAssign(all);
  }
}
// Without this, three.js doesn't know what to do with the light and leaves it out.
LampLight.registerNode(LampLightNode);
