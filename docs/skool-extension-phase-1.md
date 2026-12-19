# TK System · Skool companion implementation plan

**Planning baseline** — This document describes the original Phase 1 proposal at `05acee0`. See the [pilot guide](../extension/README.md) for current setup, release gates and operating limits. TK is independent of Skool.

## Product decision

Build a Chrome side panel students can open beside a Skool Classroom lesson. The creator supplies the teaching material and adds an optional TK resource link to a lesson. The student can also select that lesson directly in the panel. TK handles identity, access, retrieval and conversations. Skool remains the place where the student watches the lesson.

**First demonstration** — A student watches lesson 2, opens TK, selects lesson 2 and asks “Why use the second method?” The answer explains the method using lesson 2, cites a passage and accepts feedback. Switching to lesson 3 starts a separate thread. The student never needs to paste a transcript. If the question depends on a particular moment, the student must supply a timestamp or phrase. The panel cannot see the video.

**First decision gate** — Can an enrolled student sign in once, use the panel, and get a trustworthy answer without leaving the lesson to configure the tutor? Test this on one real course before automating creator setup.

### What the pilot deliberately excludes

- No access to Skool cookies, page content, tab URLs, private APIs or network traffic. No content scripts, automatic page detection, overlay injection, video monitoring or automated posting.
- No claims of automatic enrollment, revocation, transcript import, playback awareness, official affiliation or mobile extension support.
- No new course hosting, new AI provider, organization system, voice mode, analytics dashboard or generalized connector framework.
- Pilot courses must give every enrolled TK student access to the same materials. Module focus is a retrieval boundary. It cannot enforce Skool drip schedules, paid tiers or lesson unlocks. Exclude restricted content until corresponding entitlements exist.

Skool documents [external lesson resources](https://help.skool.com/article/166-what-is-classroom). Its [terms](https://www.skool.com/legal?t=terms) and [platform policy](https://help.skool.com/article/179-platform-policy) restrict monitoring and scraping. Seek written clarification before adding automatic context capture. Creator permission to use original files does not settle platform permissions.

## Experience to ship

### Creator setup in the existing web dashboard

1. Create a TK course. Mirror only the pilot material. Represent a Skool folder with a parent module and a lesson with a leaf module. Allow a single top-level leaf. Keep the existing table and labels for other courses.
2. Upload a creator-owned TXT or Markdown transcript to the leaf. Preserve speaker labels and timestamps as text. Existing PDF and DOCX support stays available. Show ready, processing, failed and empty states beside each lesson.
3. Preview a strict lesson conversation. Test a question covered here and one covered only by a sibling. The second should decline. Block copying a lesson link if there is no ready material. Allow owner previews while unpublished.
4. Copy a TK link such as `https://<tk-host>/kb/<courseId>?lesson=<moduleId>` into the Skool lesson's resource links. It contains no credential, student identifier or access grant. One link per lesson is optional. Manual selection works without links.
5. Ask pilot students to sign in to TK once, then enroll verified accounts from the dashboard and publish. Give the creator a roster checklist for additions and removals. Removing someone from Skool alone will not remove TK access. For the pilot, require the creator to reconcile access on every roster change. Do not promise paid membership sync.

### Student experience

- **First use** — Install, click the toolbar icon, select “Sign in to TK”, complete Clerk sign-in on the TK site, then reopen the panel if needed. The web landing page must initialize a profile. Show a clear waiting-for-enrollment message when the course list is empty.
- **Normal use** — Choose course → module → lesson. If only one course is available, preselect it. Keep the full current lesson path and “Change” visible. Show “Selected manually” so changing browser tabs never implies TK has followed the student. Require selection on a fresh session unless the student explicitly resumes.
- **From a resource link** — Open the existing TK web tutor in the correct authorized scope. Offer “Continue in extension” and “Stay here”. The first creates a short-lived selection for the signed-in user. Instruct them to return to Skool and click the TK icon. The panel offers “Open lesson 2?” and never silently replaces a draft. Keep the web route fully usable on mobile and without an extension.
- **Chat** — Start with “Explain the main idea” and “Give me an example”. Show sending, searching, answered, insufficient evidence, failed and retry states. Keep text on failure. Prevent duplicate sends. Show a short excerpt, module path and heading for each verified source number. Preserve transcript timestamps when present. Do not invent timestamps or promise playback links.
- **Feedback** — Offer Helpful and Didn't help on assistant messages. For negative feedback allow wrong answer, unclear, wrong lesson or missing material. Allow changing or removing a vote. Hide feedback on system errors. Keep creator access to private conversations out of scope.
- **Exit and recovery** — Closing the panel does not delete a conversation. Reopen from server history. On sign-out, account change, revoked access or stale lesson, clear protected content and pending selection. Never silently fall back to the whole course.

## Current project and required changes

The original PageHeader syntax failure has been fixed. At this revision lint finishes with five warnings, typecheck and production build pass, and 13 tests pass. These tests cover helper behavior, not an installed extension or authenticated end-to-end retrieval.

| Existing implementation | Keep | Change for Phase 1 |
| --- | --- | --- |
| [Student page](../app/kb/[id]/page.tsx) | Conversation creation, history, sources and web fallback | Separate reusable presentation from Next navigation, Clerk hooks and desktop layout. Parse and validate lesson links. Keep the current full-page interface. |
| [Creator page](../app/dashboard/kb/[id]/page.tsx) | Upload queue, retry, publishing, roster | Add leaf readiness, strict preview, copy link and clear roster instructions. |
| [Providers](../components/providers.tsx), [Clerk bridge](../hooks/use-convex-auth.ts), [issuer config](../convex/auth.config.ts) | Existing Clerk instance, Convex JWT template and token identity | Add a Chrome-specific auth adapter. Replace hardcoded development issuer with deployment configuration, validating the existing identity mapping before switching. |
| [Profiles](../convex/auth.ts), [enrollment](../convex/knowledgeBases.ts), [access helpers](../convex/lib/authz.ts) | Owner or published-and-enrolled authorization | Stop trusting client email and role. Initialize profile on web sign-in. Resolve verified email server-side, reject ambiguous matches and retain explicit creator provisioning. |
| [Schema](../convex/schema.ts), [modules](../convex/modules.ts) | Course, module, document, conversation and message IDs | Validate parent ownership. Handle rename, deletion and stale paths. Add optional scope mode, feedback and short-lived lesson handoff. |
| [Processing](../convex/processDocumentAction.ts), [chunk storage](../convex/processDocument.ts) | Existing parsers, embeddings and module association | Accept plain transcripts via existing formats. Verify timestamp preservation and use current module metadata when resolving sources. |
| [Chat](../convex/chat.ts), [internal queries](../convex/chatInternal.ts) | Retrieval, generation and existing conversation APIs | Enforce strict scope before answer generation, use recent context, distinguish provider failure from refusal and validate citations. |
| [Stable query hook](../hooks/use-stable-query.ts) | Existing web loading behavior where safe | Cache keys currently reflect arguments alone. Never reuse results across users. Reset on identity/access change or use direct Convex queries in the panel. |
| [Package](../package.json), [TypeScript](../tsconfig.json) | pnpm, React, TypeScript, Vitest | Add a separate MV3 build. Root TS currently includes every TS/TSX file. Isolate extension entry points and generated output, then explicitly check both projects in CI. |

## Build sequence and acceptance gates

Each work item should be a reviewable change. Deliver a narrow working path before adding conveniences.

### 1. Prove Chrome, Clerk and Convex work together

**Dependencies** — A development Clerk instance, Convex deployment, stable extension ID and a test account enrolled in a disposable course. Use a staging web origin for the packaged test.

- Create `extension/` with a small Vite React build, its own tsconfig, Manifest V3, local panel HTML and a service worker. Keep a single pnpm lockfile and avoid a repo-wide monorepo conversion. Emit a loadable directory with the manifest at its root. Use the existing generated Convex API and one compatible React/Convex client version.
- Configure the toolbar action to open the side panel using [Chrome's Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel). Target Chrome 116+ initially and verify the actual minimum against SDK requirements. Keep chat/network state in the panel. The worker can stop between events.
- Use `@clerk/chrome-extension` with [Clerk Sync Host](https://clerk.com/docs/guides/sessions/sync-host). Register the exact extension origin in Clerk. Scope cookie access to the TK sync host and Clerk frontend API. Clerk documents a panel refresh limitation. Explicitly test closing and reopening after login, logout and account switching.
- Adapt the existing Convex auth hook to the Chrome SDK. Verify the `convex` template yields the same issuer and token identifier as web. Test forced token refresh. Never send a token through a URL or copy a Skool session. Verify the identity by comparing profile IDs without logging JWTs.
- Start with `sidePanel`, Clerk-required `cookies` and `storage`, and only the exact necessary host permissions. Test Convex HTTPS/WSS connectivity and narrow CSP. No wildcard browsing, tabs, scripting or Skool permissions. Bundle all executable code. Keep AI keys on Convex.
- Add proposed commands `pnpm extension:build` and `pnpm extension:typecheck`. Document loading the output at chrome://extensions and setting public environment values for development and staging.

**Pass when** a clean Chrome profile signs in, lists only its authorized courses and reads a saved conversation. Restart Chrome, refresh an expired session, sign out on web and switch accounts with the panel open. Verify old content disappears and requests use the new identity. If sync cannot reliably clear stale sessions, test direct Clerk sign-in in an extension page with explicit logout. Block pilot release until tested. Keep the hosted tutor available.

### 2. Make identity and enrollment dependable

**Dependencies** — Start alongside the extension proof. Complete before exposing real course material.

- In `auth.getOrCreateProfile`, derive identity from authenticated claims. Confirm the deployed JWT supplies verified email or resolve it through a server-only Clerk lookup. Fail closed when verification is unavailable. Keep `tokenIdentifier` as the account key. Audit existing duplicate or unverified email records before relying on them for enrollment.
- Update callers on the home, dashboard and student routes. A dashboard visit currently requests coach status while a student visit requests student status. Preserve existing owners. Provision pilot coaches explicitly on the server, independent of which page they visited first.
- Use the existing access helper on every new read/write. Recheck ownership and enrollment before returning delayed AI results. Do not rely on the UI hiding a course. Clear client state on denial.
- Add Convex integration tests with two students, two owners, a draft course, a removed enrollment and an ambiguous email. Verify forged IDs, cross-course modules, cross-user messages and role overrides are rejected.

**Pass when** a new student can sign in on the landing page, be enrolled once, open the same course on web and Chrome, and lose access when the creator revokes it. Verify existing creator access survives deployment.

### 3. Make lesson scope reliable

**Dependencies** — Existing module and chat APIs. Read [Convex guidelines](../convex/_generated/ai/guidelines.md) before changes.

- Add optional `scopeMode` to conversations. Absent means legacy behavior. New modes are `lesson` (exact module), `module` (selected subtree) and `course` (explicit whole course). The panel defaults to lesson. Keep legacy focused conversations visibly separate and never silently reuse their message history in strict mode.
- Validate course, mode and pinned module together when creating and sending. Resolve scope from the stored conversation. Reject deleted or mismatched modules. Changing scope starts or resumes a matching thread. Filter history by exact mode and target before limiting results.
- Today `isInPinnedScope` is calculated but ranking still allows other modules. Apply a shared eligibility check to indexed hits, fallback scans, query expansion, reranking, neighbors, final prompt and source cards. Use ready documents and authoritative course/module relationships. Ignore stale stored paths. Never send excluded excerpts to a reranker.
- Course-wide top hits can crowd out the lesson. For the first pilot use the existing course/module chunk index for bounded strict searches and score eligible chunks with the current helpers. Set and test a safe budget by bytes and candidate count. If exceeded, report incomplete search and narrow scope or add a module-filtered index. Avoid silent truncation and unbounded scans. Keep the legacy course search path.
- Prefer current module names and repair stale search metadata after renames. Prevent deleting a populated subtree until safe cleanup exists or implement batched descendant cleanup. Deleted lessons must never broaden existing conversations.
- Fetch the most recent turns in descending order, reverse to chronological order and exclude the current message by ID. Use a bounded prior turn to resolve follow-ups before retrieval. History is conversational context, never evidence. Fix the earliest-100 behavior in both history and generation.
- In real-provider mode return a retryable error on embedding or generation failure. Keep mock behavior explicitly for development. Remove fallback evidence cards for invalid citations. Validate citation numbers against the final prompt, distinguish uncited output from supported claims, and never equate number matching with factual correctness.

**Pass when** the same question in two lessons with conflicting facts yields only each lesson's evidence. Test an empty lesson, sibling-only answer, nested subtree, course-level file, deleted lesson, old thread, long conversation, provider outage and unrelated high-scoring hits. Inspect the actual model inputs in tests using a stub.

### 4. Ship the first usable panel

**Dependencies** — Steps 1–3. This is the first internal demo.

| Proposed location | Responsibility |
| --- | --- |
| `extension/manifest.json`, `extension/src/background.ts` | Toolbar action and packaged side panel |
| `extension/src/panel/` | Chrome auth, course picker, lesson selector, conversation and error states |
| `components/tutor/` | Framework-independent message, composer, source and feedback components shared with web |
| `hooks/tutor/` | Typed Convex operations and conversation transitions, with auth supplied by each host |
| `extension/test/` | Installed-extension smoke tests and manual release checklist |

- Reuse `knowledgeBases.listPublished`, `modules.getTree`, `chat.createConversation`, `listConversations`, `getMessages` and `sendMessage`. Use the panel's own authenticated Convex client. No duplicate AI route or embedded remote Next.js app.
- Extract message rendering and sources first. Avoid importing Next routing, Next Clerk components or the entire web page. Bundle shared styles locally. Test a 320px panel, keyboard operation, readable markdown, wrapping of long excerpts and visible focus. Disable raw HTML, remote images and unsafe link schemes in answers.
- Separate pending requests by conversation. Give each send a client request ID, deduplicate server-side per conversation and make retry explicit. Closing the panel during generation must not duplicate the question on reopen. Ignore late replies from another scope in the displayed thread.
- Keep messages in Convex. Avoid persisting transcripts, draft questions or authentication tokens in custom extension storage. Clear protected UI when identity is unknown. Show offline/reconnecting states and revalidate before enabling sends.
- Set server-side question length, concurrency and pilot usage limits. Track duration, error category and scope mode without raw question text or JWTs in diagnostics.

**Pass when** a student can select, ask, follow up, inspect a citation, change lessons and resume their original conversation from either interface. A tab switch cannot silently change scope. Test panel close during send, reconnect, double-click and provider failure.

### 5. Connect creator lesson links and hosted fallback

**Dependencies** — Steps 2–4. Manual selection remains independently usable.

- In the dashboard, show preview and copy actions per ready leaf. Construct links from the configured TK origin and IDs. A rename preserves the link. Deleted or unpublished targets show unavailable to students. Do not place source material in query parameters.
- In the hosted route preserve validated relative lesson context through sign-in. Resolve the target after authentication and validate course membership and module relationship in Convex. Reject malformed or cross-course IDs with a generic unavailable state.
- For “Continue in extension”, propose a small `pendingTutorSelections` table keyed by profile with course ID, module ID, creation time and expiry. Keep only the latest selection per user. Use a five-minute lifetime and an indexed cleanup job. This is an account-level suggestion visible to the same account on other devices. Make that clear in the UI.
- Only create a selection on explicit click. A signed-in panel queries its own pending suggestion. Confirming it atomically checks the record ID, owner, expiry and current access, consumes the record and returns the validated target. Dismissal removes it. Never transmit sessions between tabs or depend on an external page opening Chrome UI. If handoff proves unnecessary, ship link-to-web and manual selection first.
- Pilot setup guide should show where to paste the link, how to update transcripts, and how to remove access. Verify replacing a file does not leave both obsolete and current versions searchable.

**Pass when** a copied link works signed in and signed out, without the extension, and on a mobile browser. Test expired, replayed, superseded, revoked and wrong-account selections. With the panel already open confirm the student can decline a new selection without losing a draft.

### 6. Collect feedback and release a limited pilot

**Dependencies** — Working student flow and access tests.

- Add `convex/feedback.ts` and a `messageFeedback` table indexed by message and profile. Store message ID, authenticated profile ID, authorized course/module attribution, vote, optional reason and update time. Verify the message belongs to this student's conversation and is an assistant reply. Upsert one vote per student/message. Delete feedback with its conversation or course and test cleanup.
- Show creators aggregate counts by lesson for their own courses only. Start with a small summary on the existing dashboard. Suppress small-group breakdowns where individuals could be identified. Avoid transcript access. Postpone free-text reports and creator review queues until consent and retention rules are designed.
- Before collecting pilot data, define retention and deletion for conversations, feedback and diagnostics. Explain what goes to Convex and the selected AI provider, what creators see, and how students can delete data. Publish a privacy notice and match the [Chrome Web Store disclosures](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) to actual permissions and data flows.
- Test unpacked locally, then prepare a versioned ZIP with manifest at root for a limited Chrome Web Store distribution. Inspect the artifact for secrets, development hosts and remotely loaded code. Confirm the packaged ID works with Clerk. Store review and approval are external dependencies.
- Use a server-controlled pilot allowlist and a way to disable new extension handoffs and AI sends for pilot courses during incidents. Retain the web fallback for extension-only outages. Deploy additive backend changes first, keep older clients working and test rollback without deleting user data.

**Pass when** student A cannot vote on student B's answer, inaccessible content disappears, the package works on a clean browser, creator counts reflect edits, and the pilot owner can disable the rollout.

## Verification and pilot decision

Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` for each change. Once introduced, require extension typecheck, production bundle and installed-browser smoke tests separately. Use Convex tests for authorization and scope, deterministic model stubs for failure cases, and a small creator-reviewed real-provider evaluation before onboarding students.

| Pilot check | Proposed decision rule |
| --- | --- |
| Access and strict retrieval | Zero unauthorized results or out-of-scope evidence in the test matrix. Any failure blocks release. |
| First-use friction | Observe five desktop students. At least four should reach a cited answer within three minutes of starting installation, without coaching. Record sign-in and enrollment delays separately. |
| Answer quality | Have the creator grade 30 questions covering direct answers, follow-ups, conflicts and unsupported questions. Aim for 27 correct answers or appropriate refusals. Check that citations genuinely support the claims. |
| Creator overhead | Time the first five lesson imports and one transcript replacement. Record manual roster work separately. Ask whether the creator would maintain it for the entire course. |
| Repeat use and value | Over two weeks compare invited students, successful first questions, repeat users and vote counts. Ask creators to compare weekly support time against a pre-pilot baseline. Do not treat a missing vote as success. |

These are proposed thresholds. Begin with one creator and one small course. Expand to three to five communities only after access and answer quality pass. If installation is the main obstacle, compare the same lessons using the hosted link before building more extension features. If creator maintenance dominates, prioritize bulk transcript mapping and corrections.

## Future scope and dependencies

| Phase | Candidate work | Evidence or permission needed |
| --- | --- | --- |
| 2 · Creator workflow | Bulk transcript mapping, versioned replacement, unresolved topics and creator-approved clarifications | Repeated setup pain or recurring unanswered questions. Define consent before exposing individual reports. |
| 3 · Authorized context | Ask Skool for stable lesson IDs, opt-in lesson detection, membership changes and supported playback events. Start with one permission at a time. | Written platform guidance and a supported mechanism. Validate cancellation, locked lessons and revoked access before automating enrollment. |
| 4 · Native distribution | Propose a creator-enabled Classroom tutor, mobile access and authorized course sync | Pilot evidence of repeat use, creator time saved and extension installation loss. No public partnership path is assumed. |

If Skool never provides deeper access, keep the manual side panel and hosted tutor viable. Retain TK course and module IDs as the internal model. Add external references only once a supported integration supplies stable identifiers. Do not tie tutoring logic to Skool's page structure.
