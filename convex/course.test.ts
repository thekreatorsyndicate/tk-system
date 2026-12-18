/// <reference types="vite/client" />
import { convexTest } from "convex-test"
import { expect, test, vi } from "vitest"
import { api } from "./_generated/api"
import schema from "./schema"
import facts from "../test/module-a-direct-facts.md?raw"
import distractor from "../test/module-d-respiration-distractor.md?raw"

const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"])

async function course() {
  const t = convexTest(schema, modules)
  async function account(subject: string, role: "coach" | "student") {
    const email = subject + "@example.com"
    const user = t.withIdentity({ subject, email })
    await user.mutation(api.auth.getOrCreateProfile, { role })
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
