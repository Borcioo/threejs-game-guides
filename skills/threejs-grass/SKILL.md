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
| `reference/edge.js` | see-through tips above the edges of hills |
| `reference/ground.js` | the far shader: a walk through rows of blades |

## Rules

1. Blades and ground call the same color function. Change the light in one place only.
2. Blades use the ground's normal.
3. `share` (0 root, 1 tip) stands for shadow. For the ground it depends on the angle of the look; tune until near and far agree.
4. Fewer blades with distance, wider by nearly as much. Random order in the buffer, so the first n are a thinner meadow.
5. Each blade has its own distance where it sinks in. Never one border for all.
6. Gusts come from one noise that bends blades and brightens both.
7. The far shader must show long single blades, not only patches of color. Walk through virtual rows (a picture of blades from the side) and take the height where the look meets a blade as `share`. Read with `.grad` from the size of a pixel.
8. Blades of the shader double in size with the size of a pixel on the ground, not with meters; fade between two sizes. Gaps between rows grow like the height. Skip rows in powers of two where the look is flat, or smooth bands appear, and fade between two powers.
9. Edges of hills: the land again, raised by the height of the grass and transparent. Draw blades only for looks that pass over the hill, using the true height of the land under each row.
10. Make the picture of a row from the same blade as the 3D grass.
11. If the land is a height map, replace `height()` and `heightAt()` together. They must agree.

## Check

Look at full resolution (4K, pixel for pixel): smooth bands and wrong sizes hide in small pictures. Compare mean colors of a strip with real blades up to 260 m and with none; set `BRIGHT` by that. Paint the blades (`marks`) to find the border, then look at it without paint: towards the sun, away from it, from above, while walking. Weak card: blades to 20 m, no tips (`edge`), fewer steps.
