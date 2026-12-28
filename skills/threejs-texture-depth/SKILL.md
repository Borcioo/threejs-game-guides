---
name: threejs-texture-depth
description: Give flat textures real-looking depth in three.js with WebGPU and TSL (WebGL 2 fallback) through parallax occlusion mapping, including self-shadows. For stones, gravel, cracked ground, bricks, rock walls and terrain that look painted on.
---

# Depth in flat textures in three.js

Parallax occlusion mapping: each pixel follows the look into a height map and draws the place where it lands. No extra geometry, no extra pass. Written and tested with three.js r188.

`reference/` holds a complete working version. Read the file for the part you are working on before you write code; adapt it, don't retype it from memory. Guide with pictures and a live demo: https://borcioo.github.io/threejs-game-guides/guides/texture-depth/

| File | Part |
|---|---|
| `reference/depth.js` | the march along the look, the march to the sun, the material; numbers to tune stand at its top |
| `reference/surfaces.js` | makes height, color, normal, roughness and occlusion of stones, mud and rock from nothing |
| `reference/bake.worker.js` | runs that in the background |
| `reference/scene.js` | puts it together: ground, wall, sun, comparison |

## Before you start

1. Check that this fits. Sand, plaster and fabric need only a normal map. Outlines against the sky and anything that physics touches need geometry.
2. Check the three.js version and the renderer. This needs `three/webgpu` and `WebGPURenderer` (its WebGL 2 backend is fine). With the old `WebGLRenderer`, port the ideas to GLSL. Look whether the installed version already has `three/addons/tsl/utils/parallaxOcclusionMapping.js`; it covers the march, not shadows or fading.
3. Look for a height map. Without one, make it together with the normals; don't guess a height from the color's brightness.
4. Find out how the project maps its textures (UVs, world position, triplanar) and how the sun casts shadows.
5. Measure the frame time first, at full quality.

## Order of work

Look at a rendered picture after each step, from low above the ground.

1. Height in a texture, with `tile` and `relief` in meters.
2. The march, with the crossing point between the last two steps. Show only the color.
3. Mip level and gradients from the unshifted place.
4. Normal, roughness and occlusion from the found place.
5. Fade with distance, limit at flat angles.
6. Shadows toward the sun.
7. Measure again.

## Rules

- White is at the polygon, black is `relief` below it. The surface only goes down.
- Height, normals and occlusion come from one source.
- In the loop, read with `.level()`, worked out before the loop. After it, read with `.grad()` from the derivatives of the unshifted place.
- Limit the shift to 2 to 3 times the depth.
- 16 to 24 steps for gravel and shallow cracks, 32 or more for deep rock.
- Put the march behind an `If` on depth and distance, so that far pixels pay nothing.
- With blended textures, march only into the one with the largest share, and fade the depth where two shares are close.
- Shadows in the hollows dim the sun, not the sky light: `receivedShadowNode`. It needs `castShadow` on the light and `receiveShadow` on the mesh.
- `receivedShadowPositionNode` with the found place makes shadows of other objects bend over the stones.
- If the material moves its picture against repeats, march with the same shift.

## Traps

- Thin seams around stones: mip level taken from the shifted place.
- Terraces: missing crossing point, too few steps, or a height that uses only a part of 0 to 255 or was compressed with loss.
- Depth points outward: inverted height, or a flipped y in the normals.
- Swimming when the camera turns: use `positionWorld.sub(cameraPosition)`, not the camera's forward direction.
- Stretched color on steep sides: soften the height, avoid jumps between neighboring pixels.
- Objects on the polygon stand on the level of the highest stones. Sink them a little.

## Check before you finish

- Low above the ground, straight down, and along a wall. High sun and low sun.
- Move the camera slowly: nothing swims, and nothing pops where the depth fades out.
- The bright side of a stone faces the sun, its shadow lies on the other side.
- Both backends: WebGPU, and WebGL 2 with `forceWebGL: true`.
- Frame time against the measurement from the start.
