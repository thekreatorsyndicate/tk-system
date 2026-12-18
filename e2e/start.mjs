import { writeFileSync } from "node:fs"
import { spawn } from "node:child_process"
process.loadEnvFile(".env.local")
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.NEXT_PUBLIC_CONVEX_URL))
  throw new Error("Local Convex required")
const next = spawn(
  "../../node_modules/.bin/next",
  ["dev", "--turbopack", "--hostname", "localhost", "--port", "3188"],
  { stdio: "inherit", detached: true }
)
writeFileSync("next.pid", String(next.pid))
next.on("exit", (code) => process.exit(code ?? 1))
