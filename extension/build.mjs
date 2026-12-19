import { build, loadEnv } from "vite"
import { readFileSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { resolve } from "node:path"
const env = loadEnv("production", process.cwd(), "NEXT_PUBLIC_")
const origin = new URL(env.NEXT_PUBLIC_TK_ORIGIN || "http://localhost:3000")
  .origin
const convex = new URL(env.NEXT_PUBLIC_CONVEX_URL).origin
const key = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
const clerk = new URL(
  "https://" +
    Buffer.from(key.split("_")[2], "base64").toString().replace(/\$$/, "")
).origin
const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"))
manifest.host_permissions = [origin + "/*", clerk + "/*"]
manifest.content_security_policy = {
  extension_pages: `script-src 'self'; object-src 'none'; connect-src 'self' ${clerk} ${convex} ${convex.replace(/^http/, "ws")}; img-src 'self' data:; frame-src 'none'`,
}
const outDir = resolve(process.env.TK_EXTENSION_OUT || "extension/dist")
await build({
  root: "extension",
  configFile: false,
  define: {
    TK_ORIGIN: JSON.stringify(origin),
    CONVEX_URL: JSON.stringify(convex),
    CLERK_KEY: JSON.stringify(key),
  },
  build: {
    target: "chrome116",
    outDir,
    rolldownOptions: {
      onwarn(warning, warn) {
        // Client directives have no meaning in this browser-only build.
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning)
      },
      input: {
        panel: resolve("extension/panel.html"),
        background: resolve("extension/src/background.ts"),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
})
writeFileSync(
  resolve(outDir, "manifest.json"),
  JSON.stringify(manifest, null, 2)
)
const production = process.argv.includes("--zip")
if (production || process.argv.includes("--dev-zip")) {
  if (
    production &&
    (!key.startsWith("pk_live_") ||
      [origin, convex].some(
        (url) =>
          !url.startsWith("https://") || /localhost|127\.0\.0\.1/.test(url)
      ))
  )
    throw new Error(
      "Configure production origins and live Clerk before packaging"
    )
  execFileSync(
    "zip",
    [
      "-r",
      "-FS",
      "../tk-tutor-" + manifest.version + (production ? "" : "-dev") + ".zip",
      ".",
    ],
    { cwd: outDir }
  )
}
