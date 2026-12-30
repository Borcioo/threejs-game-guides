---
name: threejs-frame-time
description: Find out what slows a three.js game down (processor, graphics card, uploads, single long frames) and fix it, with WebGPURenderer on WebGPU or WebGL 2. For low frame rates, stutter, too many draw calls, shader compile hitches and "it lags".
---

# What slows a three.js game down

Measure, find the one thing that sets the pace, change it, measure again. Written and tested with three.js r188.

`reference/` holds a complete working demo. Read the file for the part you are working on before you write code. Guide with a live demo: https://borcioo.github.io/threejs-game-guides/guides/what-slows-a-game-down/

| File | Part |
|---|---|
| `reference/meter.js` | time of processor and card per frame, bytes sent, who is the limit; can be used as it is |
| `reference/graph.js` | draws the last frames as bars |
| `reference/stones.js` | the same things as single meshes, one `InstancedMesh`, one per square |
| `reference/uploads.js` | many copies, few of which move |
| `reference/surprise.js` | a new shader in the middle of the game, prepared or not |
| `reference/scene.js` | puts it together |

## Before you start

1. Check the three.js version and the renderer. `GPUTimer` and `drawCalls` are those of r188 with `three/webgpu`.
2. Ask on which computer and in which scene it is slow. Measure there, not on a fast one.
3. Put the meter in. Write down processor, card, draws, triangles, bytes per frame and the longest frame.
4. Never lower the quality of the picture without asking.

## Find the limit

- Processor busy for over 85 % of the frame: it is the limit. Card likewise.
- No time from the card: draw with half the resolution. Much faster means the card is the limit.
- Neither: the screen sets the pace, and there is nothing to gain.
- Fast on average with single long frames: look at what happens in exactly those frames.

Compare milliseconds, not frames per second. Let variants take turns, take the median, leave out the first frames after a change. A card with little to do lowers its clock, so half the work may take as long.

## Processor

- Each mesh costs time however small it is. Use `InstancedMesh` for copies, `BatchedMesh` for different shapes with one material, `mergeGeometries` for what never moves.
- One `InstancedMesh` for the whole world is drawn even behind the camera. Use one per square of land.
- Set `matrixAutoUpdate = false` on what stands still.
- `info.render.calls` counts on and on; `drawCalls` is one frame. Indirect draws are not in it.

## Card

- Real `If` around work that would be multiplied by zero. `mix` and `select` work out both sides. Inside, read textures with `.grad()` or `.level()`; take `dFdx` and `dFdy` outside.
- Noise from a small repeating texture instead of worked out.
- The material with the dearest shader last among the solid things, by `renderOrder`.
- No triangles smaller than a pixel or two.
- Lower the resolution of the scene, not of the canvas.
- A depth pass first often saves nothing. Measure before you keep it.

## Uploads

- `needsUpdate` sends the whole buffer. Call `clearUpdateRanges()`, then `addUpdateRange(start, count)` in numbers, not copies.
- Ranges stay after the first upload. Clear them always.
- Don't use `setUsage(DynamicDrawUsage)` on what uses `needsUpdate`: it is sent every frame.
- `watchUploads` in `meter.js` counts bytes. A still scene should send close to nothing.

## Long frames

- `await renderer.compileAsync(thing, camera, scene)` before adding a new thing. Without the scene, lights and fog are missing and another shader is made.
- While loading, draw everything once, also what is hidden or out of sight, with shadows.
- Lights stay in the scene with intensity 0. A new light changes the shader of every lit material.
- Build the world in pieces, one per frame.
- No new objects in the frame loop.

## Check before you finish

- The same scene, before and after, on the same computer. Report both numbers.
- Undo a change that saved nothing.
- The picture looks the same: compare screenshots.
- Longest frame as well as the median.
- Both backends, if the game supports both.
