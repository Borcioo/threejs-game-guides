import { bakeFoam } from "./foam.js";
import { bakeWaves } from "./waves.js";

/** Stays alive: another wind needs another square of waves, but the foam is the same for all. */
self.onmessage = ({ data: { character, withFoam } }) => {
  const waves = bakeWaves(character);
  const foam = withFoam ? bakeFoam() : null;
  self.postMessage({ waves, foam }, foam ? [waves.buffer, foam.buffer] : [waves.buffer]);
};
