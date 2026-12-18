import { chromium, expect } from "@playwright/test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A disposable environment probe, independent of the future product bundle.
const dir = mkdtempSync(join(tmpdir(), "tk-mv3-"))
try {
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify({
      name: "TK side panel environment check",
      version: "1.0",
      manifest_version: 3,
      permissions: ["sidePanel"],
      side_panel: { default_path: "panel.html" },
      background: { service_worker: "worker.js" },
    })
  )
  writeFileSync(
    join(dir, "worker.js"),
    "chrome.runtime.onInstalled.addListener(() => {})"
  )
  writeFileSync(join(dir, "panel.html"), "<h1>TK test panel</h1>")
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  })
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker", { timeout: 15000 }))
    const options = await worker.evaluate(() => chrome.sidePanel.getOptions({}))
    expect(options).toMatchObject({ enabled: true, path: "panel.html" })
    const page = await context.newPage()
    await page.goto(new URL(options.path, worker.url()).href)
    await expect(page.getByRole("heading")).toHaveText("TK test panel")
    console.log(
      "Chromium loaded the MV3 worker, side panel configuration and panel document."
    )
  } finally {
    await context.close()
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
