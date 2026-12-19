/// <reference types="vite/client" />
import { convexTest } from "convex-test"
import { expect, test, vi } from "vitest"
import { api, internal } from "./_generated/api"
import schema from "./schema"
import facts from "../test/module-a-direct-facts.md?raw"
import distractor from "../test/module-d-respiration-distractor.md?raw"

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"])

async function course() {
  vi.stubEnv("COACH_EMAILS", "coach@example.com,other@example.com")
  const t = convexTest(schema, modules)
  async function account(subject: string, role: "coach" | "student") {
    const email = subject + "@example.com"
    const user = t.withIdentity({ subject, email, emailVerified: true })
    expect((await user.mutation(api.auth.getOrCreateProfile, {}))?.role).toBe(
      role
    )
    return user
  }
  const coach = await account("coach", "coach")
  const other = await account("other", "coach")
  const student = await account("student", "student")
  const outsider = await account("outsider", "student")
  const kb = await coach.mutation(api.knowledgeBases.create, {
    title: "Biology",
  })
  const id = kb!._id
  const lesson = await coach.mutation(api.modules.create, {
    knowledgeBaseId: id,
    name: "Foundations",
  })
  const enrollment = await coach.mutation(
    api.knowledgeBases.enrollStudentByEmail,
    { knowledgeBaseId: id, email: "student@example.com" }
  )
  return {
    t,
    coach,
    other,
    student,
    outsider,
    id,
    moduleId: lesson!._id,
    enrollmentId: enrollment!._id,
  }
}

test("drafts require ownership and a ready document before publication", async () => {
  const { t, coach, other, student, id } = await course()
  for (const user of [t, other, student]) {
    expect(await user.query(api.knowledgeBases.get, { id })).toBeNull()
  }
  await expect(
    other.mutation(api.knowledgeBases.update, { id, title: "Changed" })
  ).rejects.toThrow("Not authorized")
  await expect(
    student.mutation(api.knowledgeBases.create, { title: "Test" })
  ).rejects.toThrow("Only coaches")
  await expect(
    coach.mutation(api.knowledgeBases.update, { id, isPublished: true })
  ).rejects.toThrow("Cannot publish")
})

test("processed course supports cited chat, private history and immediate revocation", async () => {
  vi.stubEnv("MOCK_AI", "true")
  const { t, coach, student, outsider, id, moduleId, enrollmentId } =
    await course()
  const upload = async (
    text: string,
    filename: string,
    lessonId: typeof moduleId
  ) => {
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob([text], { type: "text/markdown" }))
    )
    const storageUrl = await t.run((ctx) => ctx.storage.getUrl(storageId))
    vi.useFakeTimers()
    try {
      vi.stubGlobal("fetch", async (url: string) => {
        if (url !== storageUrl) throw new Error("Unexpected external request")
        return new Response(text)
      })
      const doc = await coach.mutation(api.documents.createRecord, {
        knowledgeBaseId: id,
        moduleId: lessonId,
        storageId,
        filename,
        contentType: "text/markdown",
      })
      await t.finishAllScheduledFunctions(vi.runAllTimers)
      expect(
        await t.run((ctx) => ctx.db.get("documents", doc!._id))
      ).toMatchObject({ status: "ready", chunkCount: 1 })
    } finally {
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  }
  await upload(facts, "facts.md", moduleId)
  const otherLesson = await coach.mutation(api.modules.create, {
    knowledgeBaseId: id,
    name: "Respiration",
  })
  await upload(distractor, "respiration.md", otherLesson!._id)
  await coach.mutation(api.knowledgeBases.update, { id, isPublished: true })
  expect(await outsider.query(api.knowledgeBases.get, { id })).toBeNull()
  const treeArgs = { knowledgeBaseId: id }
  expect(await outsider.query(api.modules.getTree, treeArgs)).toEqual([])
  expect(await student.query(api.modules.getTree, treeArgs)).toHaveLength(2)
  const args = { knowledgeBaseId: id, pinnedModuleId: moduleId }
  await expect(
    outsider.mutation(api.chat.createConversation, args)
  ).rejects.toThrow("Knowledge base not found")
  const conversation = await student.mutation(api.chat.createConversation, args)
  const conversationId = conversation!._id
  const question = {
    conversationId,
    content: "What are the inputs and outputs of photosynthesis?",
  }
  const reply = await student.action(api.chat.sendMessage, question)
  expect(reply.content).toContain("glucose and oxygen")
  expect(reply.content).toContain("[1]")
  expect(reply.sources[0]).toMatchObject({ moduleId })
  expect(
    await student.query(api.chat.getMessages, { conversationId })
  ).toHaveLength(2)
  expect(await coach.query(api.chat.getMessages, { conversationId })).toEqual(
    []
  )
  const unsupported = await student.action(api.chat.sendMessage, {
    conversationId,
    content: "Who won the 2022 FIFA World Cup?",
  })
  expect(unsupported.sources).toEqual([])
  expect(unsupported.content).toContain("I can only answer")
  await coach.mutation(api.knowledgeBases.removeEnrollment, {
    id: enrollmentId,
  })
  expect(await student.query(api.chat.getMessages, { conversationId })).toEqual(
    []
  )
  expect(await student.query(api.modules.getTree, treeArgs)).toEqual([])
  expect(
    await student.query(api.chat.getConversation, { id: conversationId })
  ).toBeNull()
  await expect(student.action(api.chat.sendMessage, question)).rejects.toThrow(
    "Not authorized"
  )
})

test("identity comes from verified claims and enrollment rejects duplicate addresses", async () => {
  const { t, coach, id } = await course()
  const user = t.withIdentity({ subject: "fake", email: "coach@example.com" })
  await expect(user.mutation(api.auth.getOrCreateProfile, {})).rejects.toThrow(
    "Verify"
  )
  // Exercise a stale or forged client payload at the validator boundary.
  await expect(
    user.mutation(api.auth.getOrCreateProfile, { role: "coach" } as never)
  ).rejects.toThrow()
  await t
    .withIdentity({
      subject: "duplicate",
      email: "STUDENT@example.com",
      emailVerified: true,
    })
    .mutation(api.auth.getOrCreateProfile, {})
  await expect(
    coach.mutation(api.knowledgeBases.enrollStudentByEmail, {
      knowledgeBaseId: id,
      email: "student@example.com",
    })
  ).rejects.toThrow("Multiple")
})

async function pilotCourse() {
  const fixture = await course()
  const { t, coach, id, moduleId } = fixture
  vi.stubEnv("PILOT_COURSES", id)
  vi.stubEnv("MOCK_AI", "true")
  const child = (await coach.mutation(api.modules.create, {
    knowledgeBaseId: id,
    parentId: moduleId,
    name: "Detail",
  }))!._id
  const empty = (await coach.mutation(api.modules.create, {
    knowledgeBaseId: id,
    name: "Empty",
  }))!._id
  const seed = async (module: typeof moduleId | undefined, day: string) => {
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([day])))
    return t.run(async (ctx) => {
      const documentId = await ctx.db.insert("documents", {
        storageId,
        knowledgeBaseId: id,
        moduleId: module,
        status: "ready",
        filename: "lesson.txt",
        contentType: "text/plain",
      })
      return ctx.db.insert("documentChunks", {
        knowledgeBaseId: id,
        moduleId: module,
        documentId,
        content: "The final project submission deadline is " + day + ".",
        embedding: Array(64).fill(0),
        embeddingModel: "mock-hash-64",
        embeddingDimensions: 64,
        chunkIndex: 0,
        tokenCount: 10,
        modulePath: ["stale"],
      })
    })
  }
  const chunk = await seed(moduleId, "Monday")
  await seed(child, "Friday")
  await seed(undefined, "Saturday")
  await coach.mutation(api.knowledgeBases.update, { id, isPublished: true })
  return { ...fixture, child, empty, chunk, seed }
}

const deadline = "What is the final project submission deadline?"
test("exact lesson, subtree and course isolate conflicts and never broaden deleted targets", async () => {
  const { student, coach, id, moduleId, child, empty, other } =
    await pilotCourse()
  const args = { knowledgeBaseId: id, pinnedModuleId: moduleId }
  const foreign = (await other.mutation(api.knowledgeBases.create, {
    title: "Other",
  }))!
  const mod = await other.mutation(api.modules.create, {
    knowledgeBaseId: foreign._id,
    name: "Foreign",
  })
  for (const invalid of [
    { scopeMode: "lesson" as const, pinnedModuleId: mod!._id },
    { scopeMode: "course" as const, pinnedModuleId: child },
    { scopeMode: "module" as const },
  ]) {
    await expect(
      student.mutation(api.chat.createConversation, {
        knowledgeBaseId: id,
        ...invalid,
      })
    ).rejects.toThrow("Invalid scope")
  }
  await coach.mutation(api.modules.update, { id: moduleId, name: "Current" })
  for (const [mode, pin, count] of [
    ["lesson", moduleId, 1],
    ["lesson", child, 1],
    ["module", moduleId, 2],
    ["course", undefined, 3],
    ["lesson", empty, 0],
  ] as const) {
    const scope = { ...args, scopeMode: mode, pinnedModuleId: pin }
    const thread = await student.mutation(api.chat.createConversation, scope)
    const request = {
      conversationId: thread!._id,
      content: deadline,
      requestId: "one",
    }
    const result = await student.action(api.chat.sendMessage, request)
    expect(
      await student.query(internal.chatInternal.strictCandidates, {
        conversationId: thread!._id,
      })
    ).toHaveLength(count)
    // The deterministic reply cites only its first match.
    expect(result.sources).toHaveLength(count ? 1 : 0)
    if (count === 1) {
      expect(result.sources[0].moduleId).toBe(pin)
      expect(result.sources[0].modulePath?.[0]).toBe("Current")
      expect(result.content).toContain(pin === child ? "Friday" : "Monday")
    }
    await expect(student.action(api.chat.sendMessage, request)).rejects.toThrow(
      "Already sent"
    )
    expect(await student.query(api.chat.listConversations, scope)).toHaveLength(
      1
    )
    if (pin === empty) {
      await coach.mutation(api.modules.remove, { id: empty })
      await expect(
        student.action(api.chat.sendMessage, request)
      ).rejects.toThrow()
      expect(
        await student.query(api.chat.getMessages, {
          conversationId: thread!._id,
        })
      ).toEqual([])
    }
  }
  expect(
    await student.query(api.chat.listConversations, { knowledgeBaseId: id })
  ).toEqual([])
  await expect(
    coach.mutation(api.modules.remove, { id: moduleId })
  ).rejects.toThrow("Remove")
})

test("feedback is private, editable and deleted with the thread", async () => {
  const { student, coach, outsider, id, moduleId, t } = await pilotCourse()
  const thread = await student.mutation(api.chat.createConversation, {
    knowledgeBaseId: id,
    pinnedModuleId: moduleId,
    scopeMode: "lesson",
  })
  const conversationId = thread!._id
  await student.action(api.chat.sendMessage, {
    conversationId,
    content: deadline,
  })
  const [question, answer] = await student.query(api.chat.getMessages, {
    conversationId,
  })
  const vote = { messageId: answer._id, helpful: true }
  await expect(
    student.mutation(api.feedback.vote, { ...vote, messageId: question._id })
  ).rejects.toThrow()
  await expect(outsider.mutation(api.feedback.vote, vote)).rejects.toThrow()
  await student.mutation(api.feedback.vote, vote)
  await student.mutation(api.feedback.vote, {
    ...vote,
    helpful: false,
    reason: "Unclear",
  })
  const all = () => t.run((ctx) => ctx.db.query("messageFeedback").take(10))
  expect(await all()).toMatchObject([{ helpful: false, reason: "Unclear" }])
  expect(
    await coach.query(api.feedback.summary, { knowledgeBaseId: id })
  ).toEqual([])
  await student.mutation(api.chat.deleteConversation, { id: conversationId })
  expect(await all()).toEqual([])
})

test("suggestions are account-bound, expiring, single-use and revocable", async () => {
  const { student, outsider, coach, id, moduleId, enrollmentId } =
    await pilotCourse()
  const suggest = async () => {
    await student.mutation(api.selections.suggest, {
      course: id,
      lesson: moduleId,
    })
    return {
      id: (await student.query(api.selections.pending, {}))!.id,
      accept: true,
    }
  }
  const a = await suggest()
  const b = await suggest()
  await expect(outsider.mutation(api.selections.consume, b)).resolves.toBeNull()
  await expect(student.mutation(api.selections.consume, a)).resolves.toBeNull()
  await expect(
    student.mutation(api.selections.consume, b)
  ).resolves.toMatchObject({ moduleId })
  await expect(student.mutation(api.selections.consume, b)).resolves.toBeNull()
  const expired = await suggest()
  vi.useFakeTimers()
  try {
    vi.advanceTimersByTime(301000)
    expect(await student.mutation(api.selections.consume, expired)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
  const revoked = await suggest()
  await coach.mutation(api.knowledgeBases.removeEnrollment, {
    id: enrollmentId,
  })
  expect(await student.mutation(api.selections.consume, revoked)).toBeNull()
})

test("provider inputs exclude siblings and old turns, outages allow retry and invalid citations have no cards", async () => {
  const { student, t, id, moduleId, chunk } = await pilotCourse()
  const conversationId = (await student.mutation(api.chat.createConversation, {
    knowledgeBaseId: id,
    pinnedModuleId: moduleId,
    scopeMode: "lesson",
  }))!._id
  await t.run(async (ctx) => {
    await ctx.db.patch(chunk, {
      embeddingModel: "text-embedding-3-small",
      embeddingDimensions: 2,
      embedding: [1, 0],
    })
    for (let i = 0; i < 105; i++)
      await ctx.db.insert("messages", {
        conversationId,
        role: "user",
        content: "history-" + i + ".",
      })
  })
  vi.stubEnv("MOCK_AI", "false")
  vi.stubEnv("AI_PROVIDER", "openai")
  vi.stubEnv("OPENAI_API_KEY", "stub")
  const request = { conversationId, content: deadline, requestId: "retry" }
  try {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }))
    await expect(student.action(api.chat.sendMessage, request)).rejects.toThrow(
      "Embedding unavailable"
    )
    vi.stubGlobal("fetch", async (url: string) =>
      url.endsWith("/embeddings")
        ? Response.json({ data: [{ embedding: [1, 0] }] })
        : new Response("", { status: 503 })
    )
    await expect(student.action(api.chat.sendMessage, request)).rejects.toThrow(
      "Tutor unavailable"
    )
    const prompts: string[] = []
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith("/embeddings"))
        return Response.json({ data: [{ embedding: [1, 0] }] })
      prompts.push(String(init.body))
      return Response.json({
        choices: [
          {
            message: { content: "Unsupported range [29]" },
            finish_reason: "stop",
          },
        ],
      })
    })
    const reply = await student.action(api.chat.sendMessage, request)
    expect(reply.sources).toEqual([])
    expect(prompts.join("")).toContain("Monday")
    expect(prompts.join("")).not.toMatch(/Friday|Saturday|history-0\./)
    expect(prompts.at(-1)).toContain("history-104.")
    const history = await student.query(api.chat.getMessages, {
      conversationId,
    })
    expect(history).toHaveLength(100)
    expect(history.filter((m) => m.content === deadline)).toHaveLength(1)
    expect(history.at(-1)?.role).toBe("assistant")
    expect(prompts.at(-1)?.split(deadline)).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})

test("pending sends block duplicates and revocation prevents a late reply", async () => {
  const { student, coach, id, moduleId, enrollmentId } = await pilotCourse()
  const conversationId = (await student.mutation(api.chat.createConversation, {
    knowledgeBaseId: id,
    pinnedModuleId: moduleId,
    scopeMode: "lesson",
  }))!._id
  const args = { conversationId, content: deadline, requestId: "pending" }
  const { request } = await student.mutation(
    internal.chatInternal.beginSend,
    args
  )
  await expect(
    student.mutation(internal.chatInternal.beginSend, args)
  ).rejects.toThrow("Already answering")
  await coach.mutation(api.knowledgeBases.removeEnrollment, {
    id: enrollmentId,
  })
  await expect(
    student.mutation(internal.chatInternal.insertMessage, {
      ...request,
      role: "assistant",
      content: "Late reply",
    })
  ).rejects.toThrow("Not authorized")
})

test("oversized scope refuses incomplete retrieval and pilot switches block new sends", async () => {
  const { t, id, student, moduleId, chunk } = await pilotCourse()
  const conversationId = (await student.mutation(api.chat.createConversation, {
    knowledgeBaseId: id,
    pinnedModuleId: moduleId,
    scopeMode: "lesson",
  }))!._id
  await t.run(async (ctx) => {
    const original = await ctx.db.get(chunk)
    if (!original) throw new Error()
    const { documentId, knowledgeBaseId, moduleId, embedding, tokenCount } =
      original
    for (let i = 0; i < 250; i++)
      await ctx.db.insert("documentChunks", {
        documentId,
        knowledgeBaseId,
        moduleId,
        embedding,
        tokenCount,
        content: "Extra",
      })
  })
  const args = { conversationId, content: deadline }
  await expect(student.action(api.chat.sendMessage, args)).rejects.toThrow(
    "Search incomplete"
  )
  vi.stubEnv("PILOT_COURSES", "")
  await expect(student.action(api.chat.sendMessage, args)).rejects.toThrow(
    "Tutor paused"
  )
  expect(
    await student.query(api.selections.target, { course: id, lesson: moduleId })
  ).toBeNull()
})

test("only the owner sees five-student totals, edits and withdrawals update counts", async () => {
  const { t, id, student, coach, other, moduleId } = await pilotCourse()
  const voters = [student]
  for (let i = 1; i < 5; i++) {
    const email = "voter" + i + "@example.com"
    const voter = t.withIdentity({
      subject: "voter" + i,
      email,
      emailVerified: true,
    })
    await voter.mutation(api.auth.getOrCreateProfile, {})
    await coach.mutation(api.knowledgeBases.enrollStudentByEmail, {
      knowledgeBaseId: id,
      email,
    })
    voters.push(voter)
  }
  const args = { knowledgeBaseId: id }
  for (const voter of voters) {
    const conversationId = (await voter.mutation(api.chat.createConversation, {
      ...args,
      scopeMode: "lesson",
      pinnedModuleId: moduleId,
    }))!._id
    await voter.action(api.chat.sendMessage, {
      conversationId,
      content: deadline,
    })
    const messageId = (
      await voter.query(api.chat.getMessages, { conversationId })
    )[1]._id
    await voter.mutation(api.feedback.vote, { messageId, helpful: true })
  }
  await expect(other.query(api.feedback.summary, args)).rejects.toThrow()
  expect(await coach.query(api.feedback.summary, args)).toEqual([
    { id: moduleId, yes: 5, no: 0 },
  ])
  const conversationId = (
    await student.query(api.chat.listConversations, {
      ...args,
      scopeMode: "lesson",
      pinnedModuleId: moduleId,
    })
  )[0]._id
  const messageId = (
    await student.query(api.chat.getMessages, { conversationId })
  )[1]._id
  await student.mutation(api.feedback.vote, { messageId, helpful: false })
  expect(await coach.query(api.feedback.summary, args)).toEqual([
    { id: moduleId, yes: 4, no: 1 },
  ])
  await student.mutation(api.feedback.vote, { messageId, helpful: null })
  expect(await coach.query(api.feedback.summary, args)).toEqual([])
})

test("replacing the transcript leaves only the new lesson evidence searchable", async () => {
  const { t, student, coach, id, moduleId, chunk, seed } = await pilotCourse()
  const conversationId = (await student.mutation(api.chat.createConversation, {
    knowledgeBaseId: id,
    pinnedModuleId: moduleId,
    scopeMode: "lesson",
  }))!._id
  const doc = await t.run((ctx) => ctx.db.get(chunk))
  await coach.mutation(api.documents.remove, { id: doc!.documentId })
  await seed(moduleId, "Tuesday")
  const reply = await student.action(api.chat.sendMessage, {
    conversationId,
    content: deadline,
  })
  expect(reply.content).toContain("Tuesday")
  expect(reply.content).not.toMatch(/Monday|Friday|Saturday/)
  expect(
    await student.query(internal.chatInternal.strictCandidates, {
      conversationId,
    })
  ).toHaveLength(1)
})
