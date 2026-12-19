import { cpSync, readFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"

import { join, resolve } from "node:path"
import { spawn } from "node:child_process"

process.loadEnvFile(".env.local")
const { CLERK_SECRET_KEY, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY } = process.env
if (
  !CLERK_SECRET_KEY?.startsWith("sk_test_") ||
  !NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_")
)
  throw new Error("Use development Clerk keys only")

// Keep the CLI, its local database and the Next build away from the developer's deployment.
mkdirSync(".next", { recursive: true })
const dir = mkdtempSync(resolve(".next/tk-e2e-"))
process.on("exit", () => rmSync(dir, { recursive: true, force: true }))
for (const file of [
  ".gitignore",
  "app",
  "components",
  "hooks",
  "lib",
  "convex",
  "public",
  "package.json",
  "tsconfig.json",
  "postcss.config.mjs",
  "proxy.ts",
  "next.config.mjs",
]) {
  cpSync(file, join(dir, file), {
    recursive: true,
    filter: (path) => !path.endsWith(".test.ts"),
  })
}
cpSync("e2e/start.mjs", join(dir, "start.mjs"))
const server = spawn(
  resolve("node_modules/.bin/convex"),
  [
    "dev",
    "--typecheck",
    "disable",
    "--codegen",
    "disable",
    "--start",
    "node start.mjs",
  ],
  {
    cwd: dir,
    stdio: "inherit",
    env: {
      TK_SYNC_TEST: process.env.TK_SYNC_TEST,
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      TMPDIR: process.env.TMPDIR,
      CLERK_SECRET_KEY,
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
      CONVEX_AGENT_MODE: "anonymous",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  }
)
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => server.kill(signal))
server.on("exit", (code) => {
  try {
    // Convex starts its command in a separate process group.
    const pid = Number(readFileSync(join(dir, "next.pid"), "utf8"))
    if (Number.isSafeInteger(pid) && pid > 1) process.kill(-pid, "SIGTERM")
  } catch (error) {
    if (!["ENOENT", "ESRCH"].includes(error.code)) throw error
  }
  process.exit(code ?? 1)
})
