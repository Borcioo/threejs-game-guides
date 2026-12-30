---
name: threejs-miniature-map
description: Build a 3D map of a game's world that looks like a small model, in three.js with WebGPU and TSL (WebGL 2 fallback), with baked light and shadows, oversized trees and houses, blur by distance, a route that shows through mountains, HTML labels and map controls. For world maps, level selection and route previews.
---

# A 3D map as a miniature

A small scene of its own, made from the heights and places that the game already has. One mesh for the land, two textures, few instanced meshes. Written and tested with three.js r188.

`reference/` holds a complete working version. Read the file for the part you are working on before you write code; adapt it. Guide with a live demo: https://borcioo.github.io/threejs-game-guides/guides/map-as-a-miniature/

| File | Part |
|---|---|
| `reference/island.js` | made-up heights, places and route; replace it with the game's own |
| `reference/bake.js`, `bake.worker.js` | shadows, sky light, slopes and colors as textures |
| `reference/ground.js` | mesh and material of the land |
| `reference/things.js` | trees and houses, far too large |
| `reference/route.js` | the line, its edge, and dashes where it is hidden |
| `reference/view.js` | camera: flights, dragging, zoom toward the pointer |
| `reference/lens.js` | blur by distance |
| `reference/labels.js` | names as HTML |
| `reference/scene.js` | puts it together, and draws only when needed |

## Before you start

1. Find the game's heights, their spacing and their unit, and the lists of places and routes.
2. Find out where the map opens: own page, menu, or above a running game. Pause the drawing of the game below it.
3. Ask what players do with it: look, choose a place, or follow a route. Leave out the rest.

## Order of work

Look at a rendered picture after each step.

1. Heights into one mesh with 256 to 512 squares per side, colors from a texture.
2. Baked light. Compare with the sun of the game: shadows fall to the same side.
3. Camera and controls. Try them by hand before you go on.
4. Trees and houses from real places, thinned out, 5 to 10 times too large.
5. Route, then labels.
6. Blur, with a way to switch it off.
7. Draw only when something changes.

## Rules

- Raise heights by a factor of 1.5 to 2 in the vertex shader. Keep slopes, not normals, so that the factor can be applied later.
- Shadows by one sweep over the grid away from the sun, not by rays. Blur them by one cell.
- Sun from the bake goes into `receivedShadowNode`, sky into `aoNode`.
- Slopes in 8 bits: store the signed square root.
- The first texel's middle is the first height: `(place / cell + 0.5) / count`.
- A narrow lens (about 24 degrees). A wide one makes near things large and destroys the impression of a model.
- Blur by the ratio of distance to focus, so that it looks alike at every zoom.
- Hidden part of the route: a second line with `depthFunc: GreaterDepth`, dashed, `depthWrite: false`.
- Interpolate the logarithm of the distance in zooms and flights.
- When a drag starts, remember the point on the land and keep it below the pointer, at its own height.
- Move near and far planes with the distance.
- Work in a worker; take the newest result only.

## Traps

- Land vanishes at the edge of the screen: `frustumCulled` knows nothing of `positionNode`.
- Route dips into the ground: lift it by an amount that grows with the distance.
- Shadows stay behind when the height factor changes: bake again.
- Sharp things bleed into the blur: count a sample only if its own blur reaches this far.
- Labels tremble: round to whole pixels.
- `Line2` for WebGPU is in `three/addons/lines/webgpu/Line2.js`; the other one is for the old renderer.

## Check before you finish

- Whole world, a mountain from near, a village, and the far side of a mountain with the route behind it.
- Drag, wheel and two fingers: the ground stays under the pointer.
- Nothing is drawn while nothing moves.
- Both backends: WebGPU, and WebGL 2 with `forceWebGL: true`.
