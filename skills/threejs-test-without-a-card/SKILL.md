---
name: threejs-test-without-a-card
description: "Run and picture a three.js WebGPU scene without a graphics card, in headless Chromium with SwiftShader, on a server or in CI. Use to catch shader and binding errors, take before and after pictures, or check the WebGL 2 fallback."
---

# Test without a card

Written and tested with three.js r188. Guide with pictures: https://borcioo.github.io/threejs-game-guides/guides/test-without-a-card/

The page and the script stand complete in the guide.

## Rules

1. Flags: `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`.
2. Draw into a `RenderTarget` and use `readRenderTargetPixelsAsync`. Canvas screenshots can be empty. Width in steps of 64.
3. Fail if `renderer.backend.isWebGPUBackend` is not true. three.js falls back in silence.
4. Collect `console` errors and `pageerror`. Shader errors don't throw.
5. Hand in the time, seed all random numbers, few frames, small size.
6. One start with every option on, one with `forceWebGL: true`.
7. Look at the picture. Two black ones are equal, too.
8. Never judge speed by it. Drivers differ in undefined cases (roots of negative numbers, zero normals), so check on a real card before a release.
9. One heavy browser at a time.
