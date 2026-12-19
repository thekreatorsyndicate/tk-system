import { writeFileSync } from "node:fs"
import { spawn, execFileSync } from "node:child_process"
process.loadEnvFile(".env.local")
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.NEXT_PUBLIC_CONVEX_URL))
  throw new Error("Local Convex required")
for (const [key, value] of Object.entries({
  COACH_EMAILS:
    "tk-e2e-coach+clerk_test@example.com,tk-e2e-other-coach+clerk_test@example.com",
  MOCK_AI: "true",
  PILOT_COURSES: "*",
}))
  execFileSync("../../node_modules/.bin/convex", ["env", "set", key, value])
if (process.env.TK_SYNC_TEST)
  execFileSync(process.execPath, ["extension/build.mjs"], {
    cwd: "../..",
    env: {
      ...process.env,
      NEXT_PUBLIC_TK_ORIGIN: "http://localhost:3188",
      TK_EXTENSION_OUT: ".next/extension-test",
    },
  })
const next = spawn(
  "../../node_modules/.bin/next",
  ["dev", "--turbopack", "--hostname", "localhost", "--port", "3188"],
  { stdio: "inherit", detached: true }
)
writeFileSync("next.pid", String(next.pid))
next.on("exit", (code) => process.exit(code ?? 1))
