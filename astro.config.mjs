import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://borcioo.github.io",
  base: "/threejs-game-guides",
  integrations: [
    starlight({
      title: "three.js game guides",
      description: "Hands-on guides to graphics techniques for three.js games, with WebGPU and TSL.",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/Borcioo/threejs-game-guides" }],
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        { label: "All guides", link: "/" },
        { label: "Make it fast", items: ["guides/what-slows-a-game-down", "guides/graphics-settings", "guides/msaa-fxaa-or-taau", "guides/level-of-detail", "guides/many-lamps", "guides/tricks-and-limits", "guides/test-without-a-card"] },
        { label: "Build a world", items: ["guides/map-as-a-miniature", "guides/rivers-and-roads", "guides/far-terrain", "guides/grass-to-the-horizon"] },
        { label: "Make it look good", items: ["guides/realistic-sea", "guides/clouds-and-haze", "guides/texture-depth", "guides/draw-order"] },
        { label: "Tools", items: [{ label: "Engine sound maker", link: "/engine-sound/" }] },
      ],
    }),
  ],
  vite: { build: { chunkSizeWarningLimit: 2000 } },
});
