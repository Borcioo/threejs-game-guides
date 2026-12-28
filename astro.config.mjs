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
      sidebar: [{ label: "Guides", items: [{ autogenerate: { directory: "guides" } }] }],
    }),
  ],
  vite: { build: { chunkSizeWarningLimit: 2000 } },
});
