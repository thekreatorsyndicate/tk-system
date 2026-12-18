import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts", "convex/**/*.test.ts"],
    environment: "edge-runtime",
    unstubEnvs: true,
  },
})
