import { resolve } from "node:path"
import { chromium, test, expect, type Page } from "@playwright/test"
import { clerk, clerkSetup } from "@clerk/testing/playwright"

test("signed-out workspace offers sign-in", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await expect(
    page.getByRole("button", { name: "Sign in for dashboard" })
  ).toBeVisible()
})

test("coach publishes a document, student asks and loses access after removal", async ({
  page: coach,
  browser,
}) => {
  await clerkSetup({
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  })
  const errors: string[] = []
  async function login(page: Page, role: string) {
    page.on("pageerror", (err) => errors.push(err.name + ": " + err.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const request = msg.text().match(/\[Request ID: [a-f0-9]+\]/i)
        errors.push(
          role + " console error " + (request?.[0] ?? msg.location().lineNumber)
        )
      }
    })
    await page.goto("/")
    await clerk.signIn({
      page,
      emailAddress: "tk-e2e-" + role + "+clerk_test@example.com",
    })
  }
  await login(coach, "coach")
  await coach.goto("/dashboard")
  await coach.getByPlaceholder("Course title...").fill("Biology")
  await coach.getByRole("button", { name: "Create", exact: true }).click()
  await coach.getByPlaceholder("Module name...").fill("Foundations")
  await coach.getByRole("button", { name: "Add", exact: true }).click()
  await coach.getByRole("combobox").selectOption({ label: "Foundations" })
  await coach
    .locator('input[type="file"]')
    .setInputFiles("test/module-a-direct-facts.md")
  await coach.getByRole("button", { name: "Publish", exact: true }).click()
  await expect(coach.getByRole("button", { name: "Unpublish" })).toBeVisible()
  const dir = resolve(".next/extension-test")
  const profile = process.env.TK_SYNC_TEST
    ? await chromium.launchPersistentContext("", {
        channel: "chromium",
        baseURL: "http://localhost:3188",
        args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
      })
    : null
  const student = profile ? await profile.newPage() : await browser.newPage()
  try {
    await login(student, "student")
    await student.goto(coach.url().replace("/dashboard/", "/"))
    const denied = student.getByText("Knowledge base not found", {
      exact: true,
    })
    await expect(denied).toBeVisible()
    await coach
      .getByPlaceholder("student@example.com")
      .fill("tk-e2e-student+clerk_test@example.com")
    await coach.getByRole("button", { name: "Enroll", exact: true }).click()
    await expect(coach.getByText("Student enrolled.")).toBeVisible()
    await student
      .getByPlaceholder("Ask a question about the course material...")
      .fill("What are the inputs and outputs of photosynthesis?")
    await student.getByRole("button", { name: "Send", exact: true }).click()
    await expect(student.getByText("Course Sources")).toBeVisible()
    await expect(
      student.getByText(/Direct answer:.*glucose and oxygen.*\[1\]/)
    ).toBeVisible()
    await student.reload()
    await student.getByRole("button", { name: /Chat with Biology/ }).click()
    await expect(student.getByText("Course Sources")).toBeVisible()
    const lesson = await coach
      .getByRole("link", { name: "Preview lesson" })
      .getAttribute("href")
    const guest = await browser.newPage()
    try {
      await guest.goto(new URL(lesson!, coach.url()).href)
      await expect(
        guest.getByRole("button", { name: "Sign in to open this lesson" })
      ).toBeVisible()
    } finally {
      await guest.close()
    }
    const hosted = await student.context().newPage()
    await hosted.setViewportSize({ width: 360, height: 760 })
    await hosted.goto(new URL(lesson!, coach.url()).href)
    await expect(hosted.getByText("Foundations · Lesson link")).toBeVisible()
    await hosted
      .getByLabel("Your question")
      .fill("What are the inputs and outputs of photosynthesis?")
    await hosted.getByRole("button", { name: "Send", exact: true }).click()
    await expect(hosted.locator("summary")).toContainText("Foundations")
    await hosted.getByText("Helpful", { exact: true }).click()
    await expect(hosted.getByText("Helpful", { exact: true })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    await hosted.getByText("Continue in extension").click()
    await expect(hosted.getByText(/within five minutes/)).toBeVisible()
    expect(
      await hosted.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(360)
    const panel = profile ? await profile.newPage() : null
    if (panel && profile) {
      await panel.setViewportSize({ width: 320, height: 760 })
      panel.on("pageerror", (err) =>
        console.error(err.name, err.message.slice(0, 90))
      )
      panel.on("response", (r) => {
        if (r.status() >= 400)
          console.log(new URL(r.url()).hostname, r.status())
      })
      const worker =
        profile.serviceWorkers()[0] ??
        (await profile.waitForEvent("serviceworker"))
      await panel.goto(new URL("panel.html", worker.url()).href)
      await panel.getByRole("button", { name: "Open lesson" }).click()
      await expect(panel.locator("summary")).toContainText("Foundations")
      await panel.getByLabel("Your question").fill("Why is that important?")
      await hosted.getByText("Continue in extension").click()
      await panel.getByRole("button", { name: "Dismiss" }).click()
      await expect(panel.getByLabel("Your question")).toHaveValue(
        "Why is that important?"
      )
      await panel.getByRole("button", { name: "Send", exact: true }).click()
      await expect(hosted.locator("article")).toHaveCount(2)
      await panel.reload()
      await panel
        .getByLabel("Change lesson")
        .selectOption({ label: "Foundations" })
      await expect(panel.locator("article")).toHaveCount(2)
      await clerk.signOut({ page: student })
      await expect(panel.getByText("Study alongside your lesson")).toBeVisible()
      await login(student, "outsider")
      await expect(panel.getByText(/No courses yet/)).toBeVisible()
      await expect(panel.locator("article")).toHaveCount(0)
      await clerk.signOut({ page: student })
      await login(student, "student")
      await student.goto(coach.url().replace("/dashboard/", "/"))
      await hosted.reload()
      await expect(hosted.locator("article")).toHaveCount(2)
      await panel
        .getByLabel("Change lesson")
        .selectOption({ label: "Foundations" })
      await expect(panel.locator("article")).toHaveCount(2)
      expect(
        await panel.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(320)
    }
    await coach
      .getByRole("complementary")
      .getByRole("button", { name: "Remove", exact: true })
      .click()
    await expect(denied).toBeVisible()
    await expect(hosted.getByText("Lesson unavailable.")).toBeVisible()
    if (panel) await expect(panel.locator("summary")).toHaveCount(0)
    await student.reload()
    await expect(denied).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await student.unrouteAll({ behavior: "wait" })
    await coach.unrouteAll({ behavior: "wait" })
    await student.close()
    await profile?.close()
  }
})
