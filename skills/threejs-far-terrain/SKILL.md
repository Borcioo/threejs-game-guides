---
name: threejs-far-terrain
description: "Make big three.js terrain cheap in the distance, with WebGPU and TSL. Bumps have a shape only near the player, their shading stays everywhere, far pieces are painted once into an array texture. Use for terrain LOD, popping or cracks between pieces, or an expensive ground shader."
---

# Far terrain

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/far-terrain/

| File | Part |
|---|---|
| `reference/ground.js` | the land, its shader, fine and coarse pieces with `coarse` heights |
| `reference/kept.js` | painting pieces into layers and reading them; sinking of fine pieces |
| `reference/scene.js` | which piece is drawn how, budgets, slack |

## Rules

1. Do shape by distance first. It helps always. The texture only pays with an expensive shader and wide views.
2. A fine piece sinks into the coarse *triangles* before it is swapped. Use the diagonal that the coarse mesh uses. Distances on the ground, without height.
3. Bumps stay in the normal in every zone.
4. Physics keeps the full ground everywhere.
5. Paint color (sRGB) and normal, never light, nothing that depends on eye or time.
6. Paint mip levels by hand, one piece a frame. A piece without a layer keeps the full shader.
7. Use a picture only where a texel is at most a pixel: `side / size * lines / (2 tan(fov / 2))`.
8. Slack of 12 % and a dithered change of half a second.
9. Leave steep pieces to the full shader.
