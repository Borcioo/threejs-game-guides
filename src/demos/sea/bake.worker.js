import { bakeFoam } from "./foam.js";
import { bakeWaves } from "./waves.js";

const [waves, foam] = [bakeWaves(), bakeFoam()];
self.postMessage({ waves, foam }, [waves.buffer, foam.buffer]);
