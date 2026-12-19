import { test, expect, chromium } from "@playwright/test"
import { clerk, clerkSetup } from "@clerk/testing/playwright"
import { resolve, join } from "node:path"
import { tmpdir } from "node:os"
import { mkdtempSync, rmSync } from "node:fs"

test("the signed-in panel survives browser restart and clears on web logout", async () => {
  test.skip(!process.env.TK_SYNC_TEST)
  await clerkSetup({
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  })
  const dir = resolve(".next/extension-test")
  const path = mkdtempSync(join(tmpdir(), "tk-restart-"))
  try {
    for (const restart of [false, true]) {
      const profile = await chromium.launchPersistentContext(path, {
        channel: "chromium",
        baseURL: "http://localhost:3188",
        args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
      })
      try {
        const web = await profile.newPage()
        await web.goto("/")
        if (!restart)
          await clerk.signIn({
            page: web,
            emailAddress: "tk-e2e-outsider+clerk_test@example.com",
          })
        const panel = await profile.newPage()
        const worker =
          profile.serviceWorkers()[0] ??
          (await profile.waitForEvent("serviceworker"))
        await panel.goto(new URL("panel.html", worker.url()).href)
        await expect(panel.getByText(/No courses yet/)).toBeVisible()
        if (restart) {
          await clerk.signOut({ page: web })
          await expect(
            panel.getByText("Study alongside your lesson")
          ).toBeVisible({ timeout: 8000 })
        }
      } finally {
        // Let Clerk finish intercepted token requests before closing Chromium.
        for (const page of profile.pages())
          await page.unrouteAll({ behavior: "wait" })
        await profile.unrouteAll({ behavior: "wait" })
        await profile.close()
      }
    }
  } finally {
    rmSync(path, { recursive: true, force: true })
  }
})
