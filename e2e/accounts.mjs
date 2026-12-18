import { randomBytes } from "node:crypto"

process.loadEnvFile(".env.local")
const key = process.env.CLERK_SECRET_KEY
if (!key?.startsWith("sk_test_"))
  throw new Error("Development Clerk key required")
async function clerk(path, body) {
  const response = await fetch("https://api.clerk.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok)
    throw new Error(
      "Clerk " +
        response.status +
        " " +
        result.errors?.map((e) => e.code).join(",")
    )
  return result
}
if ((await clerk("instance")).environment_type !== "development")
  throw new Error("Development only")
for (const role of ["coach", "student", "other-coach", "outsider"]) {
  const email = "tk-e2e-" + role + "+clerk_test@example.com"
  const users = await clerk("users?email_address=" + encodeURIComponent(email))
  if (!users.length)
    await clerk("users", {
      email_address: [email],
      password: randomBytes(32).toString("base64url") + "!aA1",
      private_metadata: { tkE2E: true },
    })
  else if (users.length !== 1 || !users[0].private_metadata?.tkE2E)
    throw new Error("Test address already occupied")
  console.log(role + " ready")
}
