---
name: threejs-grass
description: "Grass that reaches to the horizon in three.js with WebGPU and TSL (WebGL 2 fallback). Real blades around the player, a ground shader beyond that looks like grass, and a hidden border. Use for meadows, fields, dry grass, or any small thing that covers a whole landscape."
---

# Grass to the horizon

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/grass-to-the-horizon/

| File | Part |
|---|---|
| `reference/meadow.js` | shared by both: height of the land, noise, wind, `grassColor()` |
| `reference/blades.js` | tiles of real blades, thinned out by distance |
| `reference/ground.js` | the far shader with depth between the tufts |

## Rules

1. Blades and ground call the same color function. Change the light in one place only.
2. Blades use the ground's normal.
3. `share` (0 root, 1 tip) stands for shadow. For the ground it depends on the angle of the look; tune until near and far agree.
4. Fewer blades with distance, wider by nearly as much. Random order in the buffer, so the first n are a thinner meadow.
5. Each blade has its own distance where it sinks in. Never one border for all.
6. Gusts come from one noise that bends blades and brightens both.
7. March through tufts with `.grad` from derivatives taken before the loop, limit the shift, and fade the effect where a tuft is smaller than a pixel.
8. If the land is a height map, replace `height()` and `heightAt()` together. They must agree.

## Check

Paint the blades (`marks`) to find the border, then look at it without paint: towards the sun, away from it, from above, while walking. Weak card: blades to 20 m, no depth, fewer blades a tile.
