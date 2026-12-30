---
name: threejs-graphics-settings
description: Add graphics settings to a three.js game with WebGPU and TSL (WebGL 2 fallback), with quality levels, render resolution, FXAA, MSAA, TAAU, FSR 1 upscaling, automatic resolution, thin wires that stay whole, and changes without a reload. For games that must run on weak and strong computers.
---

# Graphics settings for a three.js game

Written and tested with three.js r188. `reference/` holds a complete working demo. Read the file for the part you are working on before you write code; adapt it. Guide with pictures, measured costs and a live demo: https://borcioo.github.io/threejs-game-guides/guides/graphics-settings/

| File | Part |
|---|---|
| `reference/settings/settings.js` | levels, which level fits, suggestion, resolution that adapts |
| `reference/settings/picture.js` | pass, smoothing and upscaling in the right order |
| `reference/settings/steady.js` | TAAU of three.js tuned for motion: few frames where something moves, sharp history |
| `reference/settings/costs.js` | measures all levels in turns |
| `reference/settings/world.js` | mip bias, rods that never get thinner than a pixel |
| `reference/effects/effects.js` | ambient occlusion, contact shadows, sun rays, depth of field, motion blur, bloom, sharpening, fringes, vignette, grain, in the right order |
| `reference/settings/scene.js` | puts it together; `use()` shows how to change each setting |

## Before you start

1. Find out whether the graphics card is the limit at all. If it is the processor, settings of the picture don't help.
2. List what the game has: post-processing passes, shadows, plants, textures, view distance. Measure each one switched off. Only what saves time becomes a setting.
3. The highest level is the picture as it is now. Don't change it.

## Order of work

1. One object with all values, saved as such. The name of a level is worked out by comparing.
2. Resolution of the scene pass. The canvas keeps the size of the screen.
3. Smoothing and upscaling, each looked at in motion.
4. Shadows, plants and the rest.
5. Changes without a reload.
6. Costs of all levels on a real card, then tune the levels.
7. A suggestion for new players only.

## Rules

- FXAA and FSR 1 come after tone mapping and output transform: `renderOutput()`, with `pipeline.outputColorTransform = false`. TAAU comes before.
- Intermediate targets get the same `resolutionScale` as the pass. FSR 1 is the step that enlarges.
- TAAU needs `velocity` in the MRT. Don't combine it with MSAA.
- Never ship `taau()` as it comes: at 0.025 per frame it blurs all that moves. Use `steady(node, velocity)` and sharpen afterwards. Judge it in motion, at 60 frames a second.
- Mip bias of textures on things: `log2(scale)`, for TAAU another -0.6 to -0.7. More shimmers.
- Shadows off: `shadow.intensity = 0` and `shadow.autoUpdate = false`. `castShadow = false` makes every lit shader anew.
- Another smoothing: build a new pipeline and dispose of the old one. Another resolution: `setResolutionScale`.
- Plants: change `count` of instanced meshes strewn in random order.
- Automatic resolution looks at how busy the card is, not at the frame rate. Down fast, up slowly, with a gap between the limits. Off by default.
- Rods (wires, antennas, ropes): widen to one drawn pixel in the vertex shader. Fade them by as much (`opacity = 1 / factor`), or they become fat black lines. Give `castShadowPositionNode` the original shape.
- Effects are off by default and in no level. Order: occlusion and contact shadows, sun rays, depth of field, motion blur, bloom, then `renderOutput`, FXAA, then sharpening, fringes, vignette, grain.
- Which smoothing for which card: the skill `threejs-antialiasing`.

## Traps

- Upscaling can cost more than it saves when pixels are cheap. In the demo's light scene at 4K, TAAU at 67 % was slower than FXAA at 100 %. Measure in the real game.
- Colors too bright or pale: output step ran twice.
- The player's car smears with TAAU: the node takes the world as still when it compares depths.
- FSR 1 on an unsmoothed picture sharpens dots.
- The first frames after a change are slow; leave them out of measurements.
- `texture().bias()` works in fragment shaders only.

## Check before you finish

- Every level and every single setting, changed while the game runs: no errors, no black frame that stays.
- Thin things and gravel, in motion, at each upscaler.
- Settings survive a reload; a mix is shown as a mix.
- Card time of each level, in turns, with the median. A lower level must not be slower than a higher one.
- Both backends: WebGPU, and WebGL 2 with `forceWebGL: true`.
