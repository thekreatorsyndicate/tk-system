import { test, expect, type Page } from "@playwright/test"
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
  const student = await browser.newPage()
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
    await coach
      .getByRole("complementary")
      .getByRole("button", { name: "Remove", exact: true })
      .click()
    await expect(denied).toBeVisible()
    await student.reload()
    await expect(denied).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await student.close()
  }
})
