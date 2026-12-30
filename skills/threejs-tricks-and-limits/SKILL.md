---
name: threejs-tricks-and-limits
description: "WebGPU limits that three.js games hit (16 textures, 12 uniform buffers, 16 vertex attributes) and small fixes for common rendering faults: thin wires, banding, z-fighting, objects vanishing at the screen edge, stutter on first sight, crawling shadows. Use when an object is missing without a reason or a shader gets too big."
---

# Tricks and limits

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/tricks-and-limits/

## Limits that three.js gets by default

Each shader stage: 16 textures, 16 samplers, 12 uniform buffers, 8 storage buffers. Also: 16 vertex attributes, 16 values from vertex to pixel shader, 256 layers, 8192 pixels a side, 64 KB a uniform buffer, 128 MB a storage buffer.

- An object is missing: read the console for "exceeds the maximum".
- `requiredLimits` drops weaker cards to WebGL 2. Pack instead.
- Textures: array textures, packed channels. Shadow map and environment count too.
- Uniform buffers: each `uniformArray` is one. Join lists.
- Attributes: an instance matrix is 4. Read rare data from a texture by `instanceIndex`.

## Faults and fixes

| Fault | Fix |
|---|---|
| wire breaks into dashes | widen to a pixel, fade by the same factor |
| fade needs sorting | drop pixels by interleaved gradient noise |
| steps in dark gradients | store the square root, or sRGB on the target |
| noise flickers far away | noise texture with mipmaps |
| seams in branches | derivatives before the `If`, then `.grad()` |
| vanishes at the edge of the screen | larger `boundingSphere` or no frustum culling |
| z-fighting | raise `camera.near`, then `polygonOffset` |
| stop when something new appears | `compileAsync` behind the loading screen |
| fast things tremble | draw between the last two physics states |
| ground or shadow edges crawl | move grids in whole cells, shadow maps in whole texels |
