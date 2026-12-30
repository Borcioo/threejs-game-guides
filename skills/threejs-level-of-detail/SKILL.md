---
name: threejs-level-of-detail
description: "Level of detail for thousands of instanced models in three.js without visible popping: versions chosen by pixels on the screen, slack at the border, a dithered fade without gaps, and coarse versions that match. Use for trees, rocks, crowds, or when LOD changes are visible."
---

# Level of detail

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/level-of-detail/

| File | Part |
|---|---|
| `reference/choose.js` | version by pixels, slack, state of each thing |
| `reference/copies.js` | instanced meshes for whole and for changing ones, the mask |
| `reference/tree.js` | three versions built from one list |
| `reference/scene.js` | puts them together |

## Rules

1. Pixels: `height * lines / (2 * away * tan(fov / 2))`. Never plain meters.
2. Slack of about 8 %.
3. Split the pixels between both versions with interleaved gradient noise, 0.35 s. No alpha blending.
4. Changing ones get their own mesh and material. The mask slows early depth tests.
5. Out of sight: change at once. After a teleport or a new setting: all at once.
6. Coarse versions keep outline, amount of leaves (fewer but larger), mean color and normals.
7. Shadows use the same version.
8. More than some 10,000 things: check a part of the list each frame, or whole cells.
