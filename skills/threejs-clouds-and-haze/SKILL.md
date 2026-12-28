---
name: threejs-clouds-and-haze
description: Build or improve clouds, cloud shadows, height-based haze and low clouds or fog banks in three.js with WebGPU and TSL (WebGL 2 fallback), cheaply and without volumetric raymarching.
---

# Clouds and haze in three.js

Flat layers and closed formulas instead of raymarching: no 3D textures, no extra pass. Written and tested with three.js r188.

`reference/` holds a complete working version. Read the file for the part you are working on before you write code; adapt it, don't retype it from memory. Guide with pictures and a live demo: https://borcioo.github.io/threejs-game-guides/guides/clouds-and-haze/

| File | Part |
|---|---|
| `reference/noise.js` | hash, value noise, creases |
| `reference/clouds.js` | high clouds and the shadows they throw; numbers to tune stand at its top |
| `reference/air.js` | haze by height for `scene.fogNode`, sky material, stars |
| `reference/deck.js` | low clouds to look down on and drive through |
| `reference/scene.js` | puts it together: sun, land, times of day |

## Before you start

1. Check that this fits. If the camera flies among or above the high clouds, use real volumes instead.
2. Check the three.js version and the renderer. This needs `three/webgpu` and `WebGPURenderer` (its WebGL 2 backend is fine). With the old `WebGLRenderer`, port the ideas to GLSL.
3. Find out how the project sets sun direction, time of day, sky, fog and tone mapping. Reuse them. Look for materials that opt out of fog.
4. Look for a moving world origin. If there is one, add its shift to `drift` and measure heights from one fixed level.
5. Measure the frame time first, at full quality.

## Order of work

Look at a rendered picture after each step. Each step is useful by itself.

1. Haze by height through `scene.fogNode`, with its color from the same function as the sky's horizon.
2. High clouds in the sky: cover first, then light from three looks, then frayed edges.
3. Shadows through `light.colorNode`.
4. Low clouds, only if the project wants them.
5. Stars behind the clouds, then measure again.

## Rules

- Clouds have a place over the land: intersect the ray with a layer at a real height. Don't look up noise by direction alone.
- Sky and ground call the same function, from the eye and from the ground toward the sun. Never use a second noise for shadows.
- `smoothstep` is for cover only. Light clouds with the raw, unlimited mass bent by `exp`; a mass cut off at 1 gives flat undersides like cut paper.
- Three looks: foot, higher and slightly smaller top, and a step toward the sun.
- If shadows leave out an octave, add its average.
- Dim the sun, not each material.
- Mean density of air between two heights: `(e^-b - e^-a) / (a - b)`, with a separate case for level views. No steps along the ray.
- Replace noise finer than a pixel by its average, or the horizon flickers and shows stripes.
- Put every optional part behind an `If` on a uniform, so that it costs nothing when off.

## Traps

- Stars shine through a cover of 0.94. Multiply them by `(1 - cover)^4`.
- Haze measured from the ground under the camera hides the lowland from every mountain. Measure from a fixed level.
- Too much shift of noise by noise smears clouds into streaks.
- The sky dome needs `fog: false`, and the low clouds applied by hand with a very long ray.
- View ray: `positionWorld.sub(cameraPosition)`, not `positionWorldDirection`.
- `fogNode` takes any vec4 node; read the material's color from `output`, and keep `output.a`.
- A copy of the cloud function on the CPU, for particles, has to change together with the shader.

## Check before you finish

- From the plain, straight up, from the highest place, and inside the low clouds. Day, low sun and night.
- The horizon: no line between land and sky, no stripes, no flicker while the camera moves.
- Drive or fly slowly through the low clouds from below to above: nothing pops.
- A shadow on the ground lies opposite the sun from a cloud that you can see.
- Both backends: WebGPU, and WebGL 2 with `forceWebGL: true`.
- Frame time against the measurement from the start.
