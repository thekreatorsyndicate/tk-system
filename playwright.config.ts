import { defineConfig } from "@playwright/test"

process.loadEnvFile(".env.local")
const baseURL = "http://localhost:3188"
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 20000 },
  use: {
    baseURL,
    actionTimeout: 25000,
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node e2e/server.mjs",
    url: baseURL,
    timeout: 180000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 8000 },
  },
})
