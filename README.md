# three.js game guides

Hands-on guides to graphics techniques for three.js games, with WebGPU and TSL. Each has a live demo, its source and a skill for coding agents.

**Read them at https://borcioo.github.io/threejs-game-guides/**

| Guide | Demo source | Skill |
|---|---|---|
| [A realistic sea](https://borcioo.github.io/threejs-game-guides/guides/realistic-sea/) | [`src/demos/sea`](src/demos/sea) | [`skills/threejs-realistic-sea`](skills/threejs-realistic-sea/SKILL.md) |

## Work on it

```sh
npm install
npm run dev
```

To add a guide, put an `.mdx` file into `src/content/docs/guides/`. It shows up in the sidebar by itself. Its demo goes into `src/demos/<name>/`, its skill into `skills/<name>/`; name the demo in `scripts/pack-skills.mjs` to pack its code along. A push to `main` publishes the site.

Code is under the [MIT license](LICENSE).
