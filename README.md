# three.js game guides

Hands-on guides to graphics techniques for three.js games, with WebGPU and TSL. Each has a skill for coding agents, and most have a live demo with its source.

**Read them at https://borcioo.github.io/threejs-game-guides/**

| Guide | Demo source | Skill |
|---|---|---|
| [A realistic sea](https://borcioo.github.io/threejs-game-guides/guides/realistic-sea/) | [`src/demos/sea`](src/demos/sea) | [`skills/threejs-realistic-sea`](skills/threejs-realistic-sea/SKILL.md) |
| [Clouds and haze](https://borcioo.github.io/threejs-game-guides/guides/clouds-and-haze/) | [`src/demos/clouds`](src/demos/clouds) | [`skills/threejs-clouds-and-haze`](skills/threejs-clouds-and-haze/SKILL.md) |
| [Rivers and roads](https://borcioo.github.io/threejs-game-guides/guides/rivers-and-roads/) | [`src/demos/laying`](src/demos/laying) | [`skills/threejs-rivers-and-roads`](skills/threejs-rivers-and-roads/SKILL.md) |
| [Depth in flat textures](https://borcioo.github.io/threejs-game-guides/guides/texture-depth/) | [`src/demos/depth`](src/demos/depth) | [`skills/threejs-texture-depth`](skills/threejs-texture-depth/SKILL.md) |
| [What slows a game down](https://borcioo.github.io/threejs-game-guides/guides/what-slows-a-game-down/) | [`src/demos/frames`](src/demos/frames) | [`skills/threejs-frame-time`](skills/threejs-frame-time/SKILL.md) |
| [A 3D map as a miniature](https://borcioo.github.io/threejs-game-guides/guides/map-as-a-miniature/) | [`src/demos/map`](src/demos/map) | [`skills/threejs-miniature-map`](skills/threejs-miniature-map/SKILL.md) |
| [Graphics settings](https://borcioo.github.io/threejs-game-guides/guides/graphics-settings/) | [`src/demos/settings`](src/demos/settings) | [`skills/threejs-graphics-settings`](skills/threejs-graphics-settings/SKILL.md) |
| [MSAA, FXAA or TAAU?](https://borcioo.github.io/threejs-game-guides/guides/msaa-fxaa-or-taau/) | [`src/demos/edges`](src/demos/edges) | [`skills/threejs-antialiasing`](skills/threejs-antialiasing/SKILL.md) |
| [Level of detail without popping](https://borcioo.github.io/threejs-game-guides/guides/level-of-detail/) | [`src/demos/detail`](src/demos/detail) | [`skills/threejs-level-of-detail`](skills/threejs-level-of-detail/SKILL.md) |
| [Hundreds of lamps at night](https://borcioo.github.io/threejs-game-guides/guides/many-lamps/) | [`src/demos/lamps`](src/demos/lamps) | [`skills/threejs-many-lamps`](skills/threejs-many-lamps/SKILL.md) |
| [Big terrain, cheap far away](https://borcioo.github.io/threejs-game-guides/guides/far-terrain/) | [`src/demos/farland`](src/demos/farland) | [`skills/threejs-far-terrain`](skills/threejs-far-terrain/SKILL.md) |
| [Grass to the horizon](https://borcioo.github.io/threejs-game-guides/guides/grass-to-the-horizon/) | [`src/demos/grass`](src/demos/grass) | [`skills/threejs-grass`](skills/threejs-grass/SKILL.md) |
| [Glass, water, dust: who comes first](https://borcioo.github.io/threejs-game-guides/guides/draw-order/) | [`src/demos/order`](src/demos/order) | [`skills/threejs-draw-order`](skills/threejs-draw-order/SKILL.md) |
| [Short tricks and hard limits](https://borcioo.github.io/threejs-game-guides/guides/tricks-and-limits/) | none | [`skills/threejs-tricks-and-limits`](skills/threejs-tricks-and-limits/SKILL.md) |
| [Test WebGPU without a graphics card](https://borcioo.github.io/threejs-game-guides/guides/test-without-a-card/) | none | [`skills/threejs-test-without-a-card`](skills/threejs-test-without-a-card/SKILL.md) |

## Tools

- [Engine sound maker](https://borcioo.github.io/threejs-game-guides/engine-sound/): engine sounds made in the browser, nothing recorded. One built page, [`public/engine-sound`](public/engine-sound/index.html); its source is not in this repository.

## Work on it

```sh
npm install
npm run dev
```

To add a guide, put an `.mdx` file into `src/content/docs/guides/`, name it in the menu (`sidebar` in `astro.config.mjs`) and give it a section on the start page (`src/content/docs/index.mdx`). Its demo goes into `src/demos/<name>/` and gets a loader in `src/components/Demo.astro`, its skill into `skills/<name>/`; name the demo in `scripts/pack-skills.mjs` to pack its code along. A push to `main` publishes the site.

Code is under the [MIT license](LICENSE).
