import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, the API (wallet-passport/server) runs on :3002. In production the
// server serves this build from the same origin, so paths stay relative.
const api = { target: "http://localhost:3002", changeOrigin: true };

export default defineConfig({
  plugins: [react()],
  server: { port: 8082, proxy: { "/wrap": api, "/programmes": api, "/today": api } },
});
