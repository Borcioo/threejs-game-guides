import { bakeLight, paint } from "./bake.js";
import { makeHeights } from "./island.js";

let heights;
onmessage = ({ data: raised }) => {
  const isFirst = !heights;
  heights ??= makeHeights();
  const light = bakeLight(heights, raised);
  const made = isFirst ? { light, heights, color: paint(heights) } : { light };
  postMessage(made, [light.buffer, ...(isFirst ? [made.color.buffer] : [])]);
};
