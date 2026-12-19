import { chromium, expect } from "@playwright/test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { execFileSync } from "node:child_process"
const profile = mkdtempSync(join(tmpdir(), "tk-mv3-"))
const dir = resolve("extension/dist")
execFileSync(process.execPath, ["extension/build.mjs"], { stdio: "inherit" })
try {
  for (let run = 0; run < 2; run++) {
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
    })
    try {
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker", { timeout: 15000 }))
      expect(
        await worker.evaluate(() => chrome.sidePanel.getOptions({}))
      ).toMatchObject({ enabled: true, path: "panel.html" })
      expect(
        await worker.evaluate(() => chrome.sidePanel.getPanelBehavior())
      ).toMatchObject({ openPanelOnActionClick: true })
      const page = await context.newPage()
      page.on("pageerror", (e) => console.error(e.message.slice(0, 150)))
      page.on("console", (m) => {
        if (m.type() === "error") console.error(m.text().slice(0, 140))
      })
      await page.setViewportSize({ width: 320, height: 700 })
      await page.goto(new URL("panel.html", worker.url()).href)
      await expect(
        page.getByRole("link", { name: "Sign in to TK" })
      ).toBeVisible({ timeout: 15000 })
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(320)
      if (!run) {
        await page.evaluate(async () => {
          const { id } = await chrome.windows.getCurrent()
          await chrome.sidePanel.open({ windowId: id })
        })
        await expect
          .poll(() =>
            worker.evaluate(
              async () =>
                (
                  await chrome.runtime.getContexts({
                    contextTypes: ["SIDE_PANEL"],
                  })
                ).length
            )
          )
          .toBeGreaterThan(0)
      }
      console.log(
        "TK panel loaded",
        worker.url(),
        run ? "after restart" : "on install"
      )
    } finally {
      await context.close()
    }
  }
} finally {
  rmSync(profile, { recursive: true, force: true })
}
