# TK System

TK System is an AI tutor platform for creating course knowledge bases and
letting students chat with course material. Coaches can organize modules,
upload source documents, publish courses, and preview the student experience.

## Stack

- Next.js 16 with React 19 and Tailwind CSS
- Convex for backend functions, database, file storage, and scheduled document processing
- Clerk for authentication
- OpenAI embeddings and chat by default, optional Gemini test provider, and explicit mock AI for local development
- shadcn/ui-compatible components and app styling

## Features

- Coach dashboard for creating and publishing knowledge bases
- Nested course modules and submodules
- PDF, DOCX, Markdown, and text document uploads
- Document extraction, chunking, and embedding storage in Convex
- Student chat experience scoped to the whole course or a selected module
- Conversation history with archive and delete controls
- Source snippets shown alongside assistant answers

See the [Chrome pilot guide](extension/README.md) for setup, lesson links and rollout.
New accounts are students unless their verified address is in the Convex
`COACH_EMAILS` provisioning list.

## Getting Started

Install dependencies:

```bash
pnpm install
```

Create `.env.local` with the required Next.js configuration:

```bash
NEXT_PUBLIC_CONVEX_URL=
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
```

Configure Convex environment variables for document embeddings and chat:

```bash
npx convex env set MOCK_AI true
npx convex env set OPENAI_API_KEY your_openai_key
```

Set `MOCK_AI=true` explicitly to work without provider keys. An unset value
pauses processing and chat to prevent unintended provider requests.
OpenAI remains the default real provider when `MOCK_AI=false`.

To test real AI calls with Gemini's free tier, create a Gemini API key in
Google AI Studio and set:

```bash
npx convex env set MOCK_AI false
npx convex env set AI_PROVIDER gemini
npx convex env set GEMINI_API_KEY your_gemini_key
```

Switch back to OpenAI with:

```bash
npx convex env set AI_PROVIDER openai
```

Run the frontend:

```bash
pnpm dev
```

Run Convex in a separate terminal:

```bash
npx convex dev
```

Open `http://localhost:3000`.

## Development

See the [testing guide](test/README.md) for the isolated browser environment,
Clerk accounts, Convex integration tests and Chromium extension check.

Useful commands:

```bash
pnpm lint
pnpm typecheck
pnpm format
pnpm build
```

Convex functions live in `convex/`. Before changing Convex code, read
`convex/_generated/ai/guidelines.md`; this repo uses generated Convex AI
guidelines that override generic Convex assumptions.

Generated Convex API files are imported from `convex/_generated/`. Regenerate
them with `npx convex dev` after backend function or schema changes.

## AI Modes

By default, local development can run with `MOCK_AI=true`, which uses
deterministic mock embeddings and replies so the app works without paid model
calls. Set `MOCK_AI=false` and provide `OPENAI_API_KEY` to use OpenAI for
embeddings and chat responses.

Set `AI_PROVIDER=gemini` with `GEMINI_API_KEY` to use Gemini instead. Gemini
uses `gemini-embedding-001` for document/query embeddings and `gemini-2.5-flash`
for chat. Existing OpenAI-indexed documents are not embedding-compatible with
Gemini queries, so reprocess uploaded documents after switching providers.
