export type AiProvider = "mock" | "openai" | "gemini"
export type EmbeddingTask = "document" | "query"

export const MOCK_EMBEDDING_DIMENSIONS = 64
export const MOCK_EMBEDDING_MODEL = "mock-hash-64"
export const OPENAI_EMBEDDING_MODEL = "text-embedding-3-small"
export const OPENAI_CHAT_MODEL = "gpt-4o-mini"
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001"
export const GEMINI_CHAT_MODEL = "gemini-2.5-flash"
export const DEFAULT_CHAT_MAX_OUTPUT_TOKENS = 1024
export const TUTOR_CHAT_MAX_OUTPUT_TOKENS = 4096
export const TUTOR_CHAT_MAX_CONTINUATIONS = 2

type ResolveProviderArgs = {
  requestedProvider?: string
  mockAi?: string
  openAiApiKey?: string
  geminiApiKey?: string
}

type ChatMessage = {
  role: "system" | "user" | "assistant"
  content: string
}

type ChatReplyOptions = {
  maxOutputTokens?: number
  continueOnLength?: boolean
  maxContinuations?: number
}

export function resolveAiProvider(args: ResolveProviderArgs): AiProvider {
  if (args.mockAi === "true") return "mock"
  if (args.mockAi !== "false")
    throw new Error("Configure MOCK_AI before sending course data.")

  const requestedProvider = args.requestedProvider?.toLowerCase()
  if (requestedProvider === "gemini" && args.geminiApiKey) return "gemini"
  if (
    (!requestedProvider || requestedProvider === "openai") &&
    args.openAiApiKey
  )
    return "openai"
  throw new Error("AI provider unavailable. Try again later.")
}

export function getEmbeddingModel(provider: AiProvider): string {
  if (provider === "gemini") return GEMINI_EMBEDDING_MODEL
  if (provider === "openai") return OPENAI_EMBEDDING_MODEL
  return MOCK_EMBEDDING_MODEL
}

export function generateMockEmbedding(text: string): number[] {
  const embedding = Array.from({ length: MOCK_EMBEDDING_DIMENSIONS }, () => 0)
  for (const word of tokenizeForEmbedding(text)) {
    let hash = 0
    for (let i = 0; i < word.length; i++) {
      hash = (hash * 31 + word.charCodeAt(i)) | 0
    }
    embedding[Math.abs(hash) % MOCK_EMBEDDING_DIMENSIONS] += 1
  }
  const norm = Math.hypot(...embedding) || 1
  return embedding.map((value) => value / norm)
}

export async function generateEmbedding(args: {
  text: string
  provider: AiProvider
  task: EmbeddingTask
  openAiApiKey?: string
  geminiApiKey?: string
}): Promise<{ embedding: number[]; embeddingModel: string }> {
  if (args.provider === "mock") {
    return {
      embedding: generateMockEmbedding(args.text),
      embeddingModel: MOCK_EMBEDDING_MODEL,
    }
  }

  if (args.provider === "gemini") {
    return await generateGeminiEmbedding(
      args.text,
      args.task,
      args.geminiApiKey
    )
  }

  return await generateOpenAiEmbedding(args.text, args.openAiApiKey)
}

export async function generateChatReply(args: {
  messages: ChatMessage[]
  provider: AiProvider
  openAiApiKey?: string
  geminiApiKey?: string
  options?: ChatReplyOptions
}): Promise<string> {
  if (args.provider === "gemini") {
    return await generateGeminiChatReply(
      args.messages,
      args.geminiApiKey,
      args.options
    )
  }

  return await generateOpenAiChatReply(
    args.messages,
    args.openAiApiKey,
    args.options
  )
}

async function generateOpenAiEmbedding(
  text: string,
  apiKey: string | undefined
): Promise<{ embedding: number[]; embeddingModel: string }> {
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured")

  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: OPENAI_EMBEDDING_MODEL,
      input: text,
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`OpenAI embedding failed: ${err}`)
  }

  const data = await res.json()
  return {
    embedding: data.data[0].embedding,
    embeddingModel: OPENAI_EMBEDDING_MODEL,
  }
}

async function generateGeminiEmbedding(
  text: string,
  task: EmbeddingTask,
  apiKey: string | undefined
): Promise<{ embedding: number[]; embeddingModel: string }> {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured")

  const taskType = task === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT"
  const key = encodeURIComponent(apiKey)
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBEDDING_MODEL}:embedContent?key=${key}`
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: `models/${GEMINI_EMBEDDING_MODEL}`,
      content: { parts: [{ text }] },
      taskType,
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Gemini embedding failed: ${err}`)
  }

  const data = await res.json()
  return {
    embedding: data.embedding.values,
    embeddingModel: GEMINI_EMBEDDING_MODEL,
  }
}

async function generateOpenAiChatReply(
  messages: ChatMessage[],
  apiKey: string | undefined,
  options: ChatReplyOptions | undefined
): Promise<string> {
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured")

  const maxOutputTokens =
    options?.maxOutputTokens ?? DEFAULT_CHAT_MAX_OUTPUT_TOKENS
  const maxContinuations = options?.continueOnLength
    ? (options.maxContinuations ?? 0)
    : 0
  const replies: string[] = []
  let requestMessages = messages
  let finishReason: string | undefined

  for (let attempt = 0; attempt <= maxContinuations; attempt++) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: OPENAI_CHAT_MODEL,
        messages: requestMessages,
        temperature: 0.3,
        max_tokens: maxOutputTokens,
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      throw new Error(`OpenAI chat failed: ${err}`)
    }

    const data = await res.json()
    const choice = data.choices?.[0]
    const content = choice?.message?.content
    finishReason = choice?.finish_reason

    if (typeof content !== "string" || content.trim().length === 0) {
      throw new Error("OpenAI chat returned an empty response")
    }

    replies.push(content)
    if (finishReason !== "length") return joinContinuedReplies(replies)

    requestMessages = buildContinuationMessages(messages, replies)
  }

  throw new Error(
    `OpenAI chat hit the output token limit before completing after ${
      maxContinuations + 1
    } attempt${maxContinuations === 0 ? "" : "s"}`
  )
}

async function generateGeminiChatReply(
  messages: ChatMessage[],
  apiKey: string | undefined,
  options: ChatReplyOptions | undefined
): Promise<string> {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured")

  const maxOutputTokens =
    options?.maxOutputTokens ?? DEFAULT_CHAT_MAX_OUTPUT_TOKENS
  const maxContinuations = options?.continueOnLength
    ? (options.maxContinuations ?? 0)
    : 0
  const replies: string[] = []
  let requestMessages = messages
  let finishReason: string | undefined

  for (let attempt = 0; attempt <= maxContinuations; attempt++) {
    const systemInstruction = requestMessages.find(
      (message) => message.role === "system"
    )
    const contents = requestMessages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      }))

    const key = encodeURIComponent(apiKey)
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_CHAT_MODEL}:generateContent?key=${key}`
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: systemInstruction
          ? { parts: [{ text: systemInstruction.content }] }
          : undefined,
        contents,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens,
        },
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      throw new Error(`Gemini chat failed: ${err}`)
    }

    const data = await res.json()
    const candidate = data.candidates?.[0]
    const parts = candidate?.content?.parts ?? []
    const text = parts
      .map((part: { text?: string }) => part.text ?? "")
      .join("")
      .trim()
    if (!text) throw new Error("Gemini chat returned an empty response")

    replies.push(text)
    finishReason = candidate?.finishReason
    if (finishReason !== "MAX_TOKENS") return joinContinuedReplies(replies)

    requestMessages = buildContinuationMessages(messages, replies)
  }

  throw new Error(
    `Gemini chat hit the output token limit before completing after ${
      maxContinuations + 1
    } attempt${maxContinuations === 0 ? "" : "s"}`
  )
}

function buildContinuationMessages(
  originalMessages: ChatMessage[],
  replies: string[]
): ChatMessage[] {
  return [
    ...originalMessages,
    { role: "assistant", content: joinContinuedReplies(replies) },
    {
      role: "user",
      content:
        "Continue exactly where you left off. Do not repeat earlier text.",
    },
  ]
}

function joinContinuedReplies(replies: string[]): string {
  return replies
    .map((reply) => reply.trim())
    .filter(Boolean)
    .join("\n\n")
}

function tokenizeForEmbedding(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2)
}
