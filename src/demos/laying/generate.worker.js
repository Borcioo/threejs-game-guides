import { generate } from "./generate.js";

self.onmessage = ({ data }) => {
  const made = generate(data);
  const { edge, level, along } = made.river;
  self.postMessage(made, [made.bare, made.heights, edge, level, along, made.green, made.stone].map((values) => values.buffer));
};
