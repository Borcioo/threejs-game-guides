---
name: threejs-many-lamps
description: "Light a three.js scene with hundreds of static lamps at the cost of one light, with WebGPU and TSL: a light map of the ground, a custom light node, a fixed list for moving lights, halos. Use for towns, camps, festivals or streets at night, or when many PointLights are slow."
---

# Many lamps

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/many-lamps/

| File | Part |
|---|---|
| `reference/lightmap.js` | adds up the lamps, with shadows of houses |
| `reference/light.js` | the light that reads the map, plus 8 moving ones |
| `reference/halos.js` | glow, one draw |
| `reference/village.js` | the town of the demo |

## Rules

1. Under twenty lamps, use `PointLight`.
2. Store the square root of the light in 8 bits.
3. Register the node (`registerNode`), or there is no light and no error.
4. Walls: read the map half a meter out along the normal; its slope tells the direction.
5. Fade above the height of the lamps, keep roofs dark.
6. Moving lights: a list of fixed length, reach 0 when unused. Never add or remove lights while the game runs.
7. Building the map takes from a tenth to over half a second. Do it while loading or in a worker.
8. Many moving lights: tiled lighting of three.js. Several floors: lightmaps with UV.
