import { bakeSurface } from "./surfaces.js";

self.onmessage = ({ data: name }) => {
  const baked = bakeSurface(name);
  self.postMessage(baked, [baked.colors.buffer, baked.details.buffer]);
};
