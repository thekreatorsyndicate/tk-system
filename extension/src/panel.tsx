import { ClerkProvider, useAuth } from "@clerk/chrome-extension"
import {
  ConvexProviderWithAuth,
  ConvexReactClient,
  useConvexAuth,
} from "convex/react"
import { useCallback, useMemo } from "react"
import { createRoot } from "react-dom/client"
import { Tutor } from "../../components/tutor/tutor"
import { useTutorProfile } from "../../components/tutor/profile"
import "./panel.css"

declare const TK_ORIGIN: string, CONVEX_URL: string, CLERK_KEY: string
const client = new ConvexReactClient(CONVEX_URL)
const root = createRoot(document.getElementById("root")!)
document.getElementById("privacy")?.setAttribute("href", TK_ORIGIN + "/privacy")

// Clerk's sync listener alone may miss web sign-out with an open side panel.
// Compare only the web activity timestamp, never read or copy session JWTs.
async function activity() {
  const cookie = await chrome.cookies.get({
    url: TK_ORIGIN,
    name: "__client_uat",
  })
  return cookie?.value || "0"
}
const initial = await activity().catch(() => "0")
let closing = false
async function checkSession() {
  const current = await activity().catch(() => "0")
  if (closing || current === initial) return
  closing = true
  root.unmount()
  window.setTimeout(() => location.reload(), 250)
}
chrome.cookies.onChanged.addListener(({ cookie }) => {
  if (cookie.name === "__client_uat") void checkSession()
})
// Chrome can omit cookie change events for localhost with an explicit port.
window.setInterval(checkSession, 1500)
window.addEventListener("focus", checkSession)
function usePanelAuth() {
  const { isSignedIn, isLoaded, getToken } = useAuth()
  const fetchAccessToken = useCallback(
    ({ forceRefreshToken }: { forceRefreshToken: boolean }) =>
      getToken({ template: "convex", skipCache: forceRefreshToken }),
    [getToken]
  )
  return useMemo(
    () => ({
      isLoading: !isLoaded,
      isAuthenticated: !!isSignedIn,
      fetchAccessToken,
    }),
    [isLoaded, isSignedIn, fetchAccessToken]
  )
}
function Session() {
  const { isLoaded, userId } = useAuth()
  const { isLoading } = useConvexAuth()
  const ready = useTutorProfile(userId)
  if (isLoaded && userId && ready) return <Tutor key={userId} />
  return <Welcome connecting={!isLoaded || isLoading} account={!!userId} />
}
function Welcome({
  connecting = false,
  account = false,
}: {
  connecting?: boolean
  account?: boolean
}) {
  return (
    <section className="welcome">
      <h1>
        {connecting
          ? "Connecting…"
          : account
            ? "Check your TK account"
            : "Study alongside your lesson"}
      </h1>
      <p>
        {account
          ? "Verify your email and reopen the panel if you cannot connect."
          : "Sign in on the TK website, then return here to choose a course and lesson."}
      </p>
      <a href={TK_ORIGIN} target="_blank" rel="noopener">
        Sign in to TK
      </a>{" "}
      <button onClick={() => location.reload()}>Reconnect</button>
    </section>
  )
}
root.render(
  initial === "0" ? (
    <Welcome />
  ) : (
    <ClerkProvider
      publishableKey={CLERK_KEY}
      syncHost={TK_ORIGIN}
      __experimental_syncHostListener
    >
      <ConvexProviderWithAuth client={client} useAuth={usePanelAuth}>
        <Session />
      </ConvexProviderWithAuth>
    </ClerkProvider>
  )
)
