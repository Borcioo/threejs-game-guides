---
name: threejs-realistic-sea
description: Build or improve realistic sea, ocean or lake water in three.js with WebGPU and TSL (WebGL 2 fallback), including wind from calm to storm, surf with curling crests, foam, reflections of scenery, depth color, wet sand and hiding the repeat of the waves.
---

# A realistic sea in three.js

One transparent mesh, one node material, no compute, no second render. Reflections of scenery are optional and take a half-size copy of the last frame. Written and tested with three.js r188.

`reference/` holds a complete working version. Read the file for the part you are working on before you write code; adapt it, don't retype it from memory. Guide with pictures and a live demo: https://borcioo.github.io/threejs-game-guides/guides/realistic-sea/

| File | Part |
|---|---|
| `reference/waves.js` | bakes a looping square of waves with an FFT (slopes, height, crest) |
| `reference/winds.js` | calm, breeze, storm: what is baked and what is a uniform |
| `reference/foam.js` | bakes the foam net, ranked, and lines of light |
| `reference/coast.js` | bakes depth, signed distance to the shore and the way out to sea from any height function |
| `reference/tiles.js` | quadtree of instanced tiles to the horizon |
| `reference/material.js` | the material; numbers to tune stand at its top |
| `reference/mirror.js` | reflections of scenery from the last frame |
| `reference/scene.js` | puts it together, wet sand included |

## Before you start

1. Check the three.js version and the renderer. This needs `three/webgpu` and `WebGPURenderer` (its WebGL 2 backend is fine). With the old `WebGLRenderer`, port the ideas to GLSL instead.
2. Find out how the project tells terrain height, sea level, wind, sun direction, sky and fog. Reuse them. The sea must take its haze from the same source as the sky, or the horizon shows.
3. Look for a moving world origin. If there is one, compute every pattern from map coordinates.
4. Measure the frame time first, at full quality.

## Order of work

Look at a rendered picture after each step.

1. Bake waves and foam in a worker, the coast from the terrain (offline if it never changes).
2. Flat sheet with slopes, Fresnel and depth color. Get the color right before anything moves.
3. Three layers of the same wave texture, each `s` meters wide and played `√s` times slower.
4. Unresolved slopes go into roughness.
5. Patches against the repeat. Check from high up, straight down.
6. Surf and swash from the distance to the shore, then foam.
7. Wet sand in the terrain material.
8. Tiles with morphing.
9. Wind: one shared direction, other strengths by a new bake in the worker.
10. Curling crests, once the tiles are fine enough near the camera.
11. Reflections, if anything stands in or beside the water. Then measure again.

## Rules

- Waves of different length must move at different speeds: ω² = g·k. Never scroll one normal map.
- When two frames or two patches of waves are blended, restore the energy they lose.
- Hide the repeat with irregular patches that read other parts of the texture. Don't bend the coordinates: it makes swirls.
- Fade each layer's slopes to zero before you stop reading it, or a line shows on the water.
- Rank the foam net, so that a coverage of 0.3 covers 30%. Cut the pattern with a threshold; don't multiply it by a mask.
- Surf follows the distance to the shore, not the depth. Number the waves at the front, not at the crest.
- Absorb red fastest. With one alpha: let the bottom through by the share of red that is left, and paint the rest of green and blue.
- Limit surf height by the depth.
- One wind direction for the whole scene, as a uniform. If flags, dust or clouds already have one, use theirs.
- Long waves turn toward the shore. Give each patch one fixed direction; never bend the texture coordinates.
- Another wind: swap texture data and uniforms in the same frame. No new shader.
- Curl: move vertices toward the shore, with the full throw reached at 80% of the way up the front. Thrown farthest at the top, the crest becomes a blade. Check its cross section, not only pictures.
- On the moved mesh, read every pattern at `positionWorld.xz - aside`, and tilt the normal by the slope of the throw.
- Reflections: march in the view of the copied frame, ignore everything below the crests, fall back to the sky.

## Traps

- A texture read inside `If` needs `.grad(ddx, ddy)`, with the derivatives taken once outside. Vertices need `.level()`.
- View ray: `positionWorld.sub(cameraPosition)`, not `positionWorldDirection`.
- Bend normals that face away from the eye back toward it, or flat angles sparkle black.
- Alpha fades the sun's highlight too: raise the opacity where the reflection hits the sun.
- Low places inland are not sea. Decide by the distance field, not by height.
- Use half floats for the coast texture, as full floats can't be filtered everywhere.
- A value first computed inside `envNode` reads as zero elsewhere. Compute it in `colorNode` and keep it in a `property()`.
- Tiles that reach farther than their size asks for need the next larger ones pushed out too, or the sheet tears.
- Set `frustumCulled = false` on the instanced sheet and cull tiles yourself.

## Check before you finish

- At the beach, from a low camera, from 150 m up and straight down from 700 m. Day and low sun. Calm, breeze and storm.
- Turn the wind around once: waves, surf and flags have to agree.
- A breaking crest from the side, from 2 m.
- Several frames in a row: no jump at the loop, no pulsing, no steps at crests, no cracks between tiles.
- Both backends: WebGPU, and WebGL 2 with `forceWebGL: true`.
- Frame time against the measurement from the start.
