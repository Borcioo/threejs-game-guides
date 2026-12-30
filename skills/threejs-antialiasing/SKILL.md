---
name: threejs-antialiasing
description: Choose and tune anti-aliasing and upscaling in a three.js game with WebGPU and TSL (WebGL 2 fallback). Covers MSAA, FXAA, TAAU and FSR 1, why TAAU blurs or ghosts in motion and how to fix it, and how to compare them by time, error and flicker instead of by eye. Use when edges look jagged, wires break up, the picture shimmers, or TAA looks blurry.
---

# Anti-aliasing for a three.js game

Written and tested with three.js r188. Guide with pictures, our numbers and a live comparison: https://borcioo.github.io/threejs-game-guides/guides/msaa-fxaa-or-taau/

| File | Part |
|---|---|
| `reference/settings/picture.js` | one function that builds the pipeline for each way |
| `reference/settings/steady.js` | TAAU tuned for motion; all numbers to tune are in `tuning` |
| `reference/settings/world.js` | mip bias, wires that stay whole and get fainter |
| `reference/edges/compare.js` | two ways side by side, error and flicker against a true picture |
| `reference/edges/scene.js` | `weigh()`: fair measurement of all ways |

## Which one

1. The card has time to spare: MSAA 4x at full resolution.
2. It hardly manages: FXAA at full resolution. Thin things need the wire trick.
3. It doesn't manage, and pixels are expensive (layered materials, many lights, 4K): TAAU at 59 to 67 %.
4. Pixels are cheap: no upscaling. TAAU costs a fixed time for each pixel of the screen and can be slower than MSAA.
5. Never TAAU at 100 % for quality alone, unless the shaders themselves shimmer. MSAA is closer to the truth.

## TAAU

- `taau()` as it comes weighs the newest frame with 0.025. In motion that is a blur. Use `steady(node, velocity)`.
- Tune in this order, driving at 60 frames a second: weight where things move (0.2 to 0.3), sharpening (0 at 100 %, about 70 % at two thirds and below), mip bias (`log2(scale) - 0.7`).
- Everything that moves by itself needs velocity: skinned and instanced things, too. What has none smears.
- Transparent things leave the velocity of what is behind them. That is right for thin wires and wrong for large panes.
- One sample for each pixel: no MSAA below it.
- Reset or accept a few bad frames after a cut of the camera.

## Measure

- Error: root mean square of the difference in brightness to a picture with 2 x 2 pixels and 4 samples each, at the same moment of the same drive.
- Flicker: the change from the last frame to this one, minus the change in the true picture.
- Always in motion. A still picture flatters every way that joins frames.
- Fixed steps of time, all ways in turns, median, and the same load on the card for all: a card with little to do lowers its clock.
- `node_modules/three/examples/jsm/tsl/display/TAAUNode.js` has private parts that `steady.js` uses. After an update of three.js look there first.
