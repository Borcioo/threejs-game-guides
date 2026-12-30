---
name: threejs-draw-order
description: "Fix wrong order of transparent things in three.js: a road, water or light that shines through dark glass, arrows or dust that vanish, hard cuts where particles meet the ground. Explains how the renderer sorts and gives a fixed order by layers."
---

# Draw order

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/draw-order/

| File | Part |
|---|---|
| `reference/scene.js` | `ORDER`, and `tell()`, which lists the order that comes out |
| `reference/parts.js` | road, water, soft dust, arrows, glass |

## Rules

1. three.js r188 sorts by the center of `geometry.boundingSphere`, not by `position`. Useless for long or flat things.
2. `renderOrder` by layer: things on the ground below 0 (road, markings, water), things in the air 0, the player's own windows above 0. One file holds the numbers.
3. See-through things don't write depth. Turning it on hides what comes later.
4. Leaves and fences: `alphaTest` or `alphaHash`, drawn with solid things.
5. Copies of an `InstancedMesh` are not sorted. Fine for thin or additive ones.
6. Soft particles: fade by the distance to what is behind, from `viewportDepthTexture`.

## Find the fault

Hide things one by one until it is gone. Then set `renderOrder` of one to 100 in the console. If the picture changes, it is order. Check through dark glass, at night, and from inside a vehicle.
