# TK Course Tutor pilot

The panel and the hosted tutor use the same Convex records. No Skool account,
cookies, browsing history, page access or automatic lesson detection are used.
Use only courses where all enrolled students may read all the material.

## Configure a development install

1. Use the same Clerk instance for the web app, Chrome and Convex. Check the
   issuer in `convex/auth.config.ts`. The Clerk JWT template named `convex`
   must provide audience `convex`, primary `email` and boolean `email_verified`.
   Enable Sync Host for your TK origin. Allow the exact extension origin
   `chrome-extension://ogibgbajfaejfefgekigipeikngaljld` in Clerk. The
   manifest contains a public key for a consistent unpacked ID.
2. Add `NEXT_PUBLIC_TK_ORIGIN=http://localhost:3000` to the web environment
   beside `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `NEXT_PUBLIC_CONVEX_URL`.
   The build reads only these public values. Use HTTPS for remote deployments.
3. Set `COACH_EMAILS` on Convex to comma-separated primary emails. Visit the
   TK home page after sign-in. Existing coaches retain their roles. Removing a
   provisioning address does not revoke a provisioned coach. Audit existing
   roles, enrollments and duplicate emails before a pilot. Returning students
   should visit home once to refresh old profile records before new enrollment.
4. Use `MOCK_AI=true` only for development. For live AI set `MOCK_AI=false`, configure the selected
   provider and reprocess files embedded with a different model. Create a
   course, then set `PILOT_COURSES` on Convex to its ID. Separate multiple IDs
   with commas. An empty list disables the pilot. Reserve `*` for isolated tests.
5. Run `pnpm extension:build`. In chrome://extensions turn on Developer mode,
   choose Load unpacked and select `extension/dist`. Pin TK. Sign in on the
   TK website, then click the toolbar icon. Reconnect if you changed accounts.

## Creator checklist

- Use folders as parent modules and lessons as leaves. Upload a creator-owned
  TXT or Markdown transcript to each leaf, retaining timestamps and speaker
  labels. To replace one, unpublish, delete the old file, upload its replacement,
  wait for Ready and retest in a new conversation. Old messages retain excerpts.
- Preview each lesson, including one question only a sibling can answer.
  Publish, copy its lesson link from Lesson resources and add it to that Skool
  lesson's resources. The link opens a usable mobile web tutor. Students may
  optionally send an account-wide suggestion to the panel for five minutes.
- Have students sign in with verified email, then enroll them in the dashboard.
  Reconcile every roster change manually. Remove TK enrollment on departure.
  Removing someone from Skool alone leaves TK access intact.
- Strict searches stop at 250 chunks, 250 target modules or an estimated 4 MB.
  Split large lessons if prompted. Sends are capped at 3,000 characters,
  one outstanding per thread and 60 attempts per profile per hour. History
  shows the latest 50 threads per scope and the latest 100 messages per thread.

## Release and rollback

Deploy the backend and matching web client before distributing Chrome builds.
Set `PAUSE_HANDOFF=true` to suspend suggestions while keeping manual selection
and web available. Set `PAUSE_AI=true` to stop all new sends. Clear
`PILOT_COURSES` to hide the new tutor without deleting history. Preserve the
additive schema when rolling back. Older clients that send role arguments
must reload the updated web app before creating a profile.

Run the checks in [the verification workflow](../test/README.md). With live
Clerk and production HTTPS origins, run `pnpm extension:package` to create
`extension/tk-tutor-0.1.0.zip`. Check the root manifest, packaged ID, CSP,
origins and absence of private keys. Register the actual store ID with Clerk.
Use a clean profile to verify the toolbar, browser restart, session expiry,
account changes, interrupted sends, reconnect and revocation on staging.
Confirm provider and log retention with the pilot operator, publish the hosted
/privacy notice and complete store disclosures before distribution. Do not
distribute the development build. Use the [pilot evaluation](../docs/skool-extension-phase-1.md)
for creator review and onboarding checks.
