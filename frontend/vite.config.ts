import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    global: "window",
  },
  server: {
    port: 8098,
    host: "0.0.0.0",
    strictPort: false,
    fs: {
      allow: [".."],
    },
  },
});