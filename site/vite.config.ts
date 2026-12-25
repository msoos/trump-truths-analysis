import { defineConfig } from "vite";

// Relative base so the build works from any subfolder.
export default defineConfig({ base: "./", build: { chunkSizeWarningLimit: 800, rolldownOptions: { input: ["index.html", "demo.html"] } } });
