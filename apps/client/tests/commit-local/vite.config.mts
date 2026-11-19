import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
if (process.env["LOCAL_RECOVERY_BROWSER"] !== "1")
  throw Error("local_recovery_test_only");
export default defineConfig({
  root: process.cwd() + "/apps/client",
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:4278" },
  },
});
