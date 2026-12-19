import { internal } from "./_generated/api"
import { authorizeThread, pilot } from "./lib/tutor"
import { v } from "convex/values"
import { internalMutation, internalQuery } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import type { QueryCtx } from "./_generated/server"

async function getModuleContext(
  ctx: QueryCtx,
  knowledgeBaseId: Id<"knowledgeBases">,
  pinnedModuleId: Id<"modules"> | undefined
) {
  const modules = await ctx.db
    .query("modules")
    .withIndex("by_knowledgeBaseId", (q) =>
      q.eq("knowledgeBaseId", knowledgeBaseId)
    )
    .take(5001)
  if (modules.length > 5000)
    throw new Error("Search incomplete. Too many modules.")
  const moduleById = new Map(modules.map((mod) => [mod._id, mod]))

  function getModulePath(moduleId: Id<"modules"> | undefined): string[] {
    if (!moduleId) return []
    const path: string[] = []
    let current = moduleById.get(moduleId)
    while (current) {
      path.unshift(current.name)
      current = current.parentId ? moduleById.get(current.parentId) : undefined
    }
    return path
  }

  function getScopeIds(moduleId: Id<"modules"> | undefined): string[] {
    if (!moduleId) return []
    const ids: string[] = []
    let current = moduleById.get(moduleId)
    while (current) {
      ids.push(current._id)
      current = current.parentId ? moduleById.get(current.parentId) : undefined
    }
    return ids
  }

  function getDescendantModuleIds(moduleId: Id<"modules">): Id<"modules">[] {
    const descendants = [moduleId]
    for (const courseModule of modules) {
      let current = courseModule.parentId
        ? moduleById.get(courseModule.parentId)
        : undefined
      while (current) {
        if (current._id === moduleId) {
          descendants.push(courseModule._id)
          break
        }
        current = current.parentId
          ? moduleById.get(current.parentId)
          : undefined
      }
    }
    return descendants
  }

  return {
    getModulePath,
    getScopeIds,
    selectedScopeIds: getScopeIds(pinnedModuleId),
    descendantModuleIds: pinnedModuleId
      ? new Set(getDescendantModuleIds(pinnedModuleId))
      : undefined,
  }
}

async function attachChunkContext(
  ctx: QueryCtx,
  chunks: Doc<"documentChunks">[],
  knowledgeBaseId: Id<"knowledgeBases">,
  pinnedModuleId: Id<"modules"> | undefined,
  context?: Awaited<ReturnType<typeof getModuleContext>>
) {
  const documents = new Map<Id<"documents">, Doc<"documents">>()
  for (const chunk of chunks) {
    if (documents.has(chunk.documentId)) continue
    const document = await ctx.db.get(chunk.documentId)
    if (document) documents.set(chunk.documentId, document)
  }

  const moduleContext =
    context ?? (await getModuleContext(ctx, knowledgeBaseId, pinnedModuleId))

  return chunks.flatMap((chunk) => {
    const document = documents.get(chunk.documentId)
    if (!document || document.status !== "ready") return []
    if (document.knowledgeBaseId !== knowledgeBaseId) return []

    if (
      chunk.knowledgeBaseId !== knowledgeBaseId ||
      chunk.moduleId !== document.moduleId
    )
      return []
    const modulePath = moduleContext.getModulePath(chunk.moduleId)
    if (chunk.moduleId && !modulePath.length) return []
    const scopeIds = moduleContext.getScopeIds(chunk.moduleId)
    return {
      ...chunk,
      documentTitle: document.filename,
      modulePathText: modulePath.join(" "),
      documentEmbeddingModel: document.embeddingModel,
      documentEmbeddingDimensions: document.embeddingDimensions,
      modulePath,
      scopeIds,
      selectedScopeIds: moduleContext.selectedScopeIds,
      isInPinnedScope:
        !moduleContext.descendantModuleIds ||
        (chunk.moduleId !== undefined &&
          moduleContext.descendantModuleIds.has(chunk.moduleId)),
    }
  })
}

export const getCandidateChunks = internalQuery({
  args: {
    knowledgeBaseId: v.id("knowledgeBases"),
    pinnedModuleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, args) => {
    const chunks: Doc<"documentChunks">[] = await ctx.db
      .query("documentChunks")
      .withIndex("by_knowledgeBaseId", (q) =>
        q.eq("knowledgeBaseId", args.knowledgeBaseId)
      )
      .take(5000)

    return attachChunkContext(
      ctx,
      chunks,
      args.knowledgeBaseId,
      args.pinnedModuleId
    )
  },
})

export const getReadyChunkContextByIds = internalQuery({
  args: {
    knowledgeBaseId: v.id("knowledgeBases"),
    pinnedModuleId: v.optional(v.id("modules")),
    ids: v.array(v.id("documentChunks")),
  },
  handler: async (ctx, args) => {
    const chunks = []
    const seenIds = new Set<string>()
    for (const id of args.ids) {
      if (seenIds.has(id)) continue
      seenIds.add(id)
      const chunk = await ctx.db.get(id)
      if (chunk) chunks.push(chunk)
    }

    return await attachChunkContext(
      ctx,
      chunks,
      args.knowledgeBaseId,
      args.pinnedModuleId
    )
  },
})

export const getAdjacentChunksForMatches = internalQuery({
  args: {
    knowledgeBaseId: v.id("knowledgeBases"),
    pinnedModuleId: v.optional(v.id("modules")),
    queryEmbeddingModel: v.string(),
    queryEmbeddingDimensions: v.number(),
    matches: v.array(
      v.object({
        documentId: v.id("documents"),
        chunkIndex: v.number(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const chunksById = new Map<string, Doc<"documentChunks">>()

    for (const match of args.matches) {
      for (let offset = -1; offset <= 1; offset++) {
        const chunk = await ctx.db
          .query("documentChunks")
          .withIndex("by_documentId_and_chunkIndex", (q) =>
            q
              .eq("documentId", match.documentId)
              .eq("chunkIndex", match.chunkIndex + offset)
          )
          .unique()

        if (!chunk) continue
        if (chunk.knowledgeBaseId !== args.knowledgeBaseId) continue
        if (chunk.embeddingModel !== args.queryEmbeddingModel) continue
        if (chunk.embeddingDimensions !== args.queryEmbeddingDimensions) {
          continue
        }
        chunksById.set(chunk._id, chunk)
      }
    }

    return await attachChunkContext(
      ctx,
      Array.from(chunksById.values()),
      args.knowledgeBaseId,
      args.pinnedModuleId
    )
  },
})

export const searchChunksByText = internalQuery({
  args: {
    knowledgeBaseId: v.id("knowledgeBases"),
    query: v.string(),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("documentChunks")
      .withSearchIndex("by_searchText", (q) =>
        q
          .search("searchText", args.query)
          .eq("knowledgeBaseId", args.knowledgeBaseId)
      )
      .take(args.limit)
  },
})

export const getChunksByIds = internalQuery({
  args: { ids: v.array(v.id("documentChunks")) },
  handler: async (ctx, args) => {
    const chunks = []
    for (const id of args.ids) {
      const chunk = await ctx.db.get(id)
      if (chunk) chunks.push(chunk)
    }
    return chunks
  },
})

export const strictCandidates = internalQuery({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, { conversationId }) => {
    const { thread } = await authorizeThread(ctx, conversationId)
    const { knowledgeBaseId, pinnedModuleId, scopeMode } = thread
    const context = await getModuleContext(ctx, knowledgeBaseId, pinnedModuleId)
    const targets =
      scopeMode === "module"
        ? [...context.descendantModuleIds!]
        : [pinnedModuleId]
    if (targets.length > 250)
      throw new Error("Search incomplete. Choose a smaller module.")
    const chunks: Doc<"documentChunks">[] = []
    // Bound the data crossing the query/action boundary, including stored vectors.
    let bytes = 0
    for (const target of targets) {
      const rows = target
        ? ctx.db
            .query("documentChunks")
            .withIndex("by_knowledgeBaseId_and_moduleId", (q) =>
              q.eq("knowledgeBaseId", knowledgeBaseId).eq("moduleId", target)
            )
        : ctx.db
            .query("documentChunks")
            .withIndex("by_knowledgeBaseId", (q) =>
              q.eq("knowledgeBaseId", knowledgeBaseId)
            )
      for await (const row of rows) {
        bytes +=
          (row.content.length + (row.searchText?.length ?? 0)) * 4 +
          (row.embedding.length + (row.embeddingOpenAi1536?.length ?? 0)) * 8 +
          2048
        if (bytes > 4_000_000 || chunks.length >= 250)
          throw new Error("Search incomplete. Choose a smaller lesson.")
        chunks.push(row)
      }
    }
    return (
      await attachChunkContext(
        ctx,
        chunks,
        knowledgeBaseId,
        pinnedModuleId,
        context
      )
    ).map((chunk) => ({
      ...chunk,
      embeddingOpenAi1536: undefined,
      searchText: undefined,
      modulePathText: chunk.modulePath.join(" "),
    }))
  },
})

export const beginSend = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    content: v.string(),
    requestId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { profile, thread, kb } = await authorizeThread(
      ctx,
      args.conversationId
    )
    if (
      process.env.PAUSE_AI === "true" ||
      (thread.scopeMode && !pilot(thread.knowledgeBaseId))
    )
      throw new Error("Tutor paused")
    if (
      !args.content.trim() ||
      args.content.length > 3000 ||
      (args.requestId !== undefined &&
        (!args.requestId || args.requestId.length > 100))
    )
      throw new Error("Invalid question")
    const now = Date.now()
    if (thread.pending && now - (thread.started ?? 0) < 300000)
      throw new Error("Already answering")
    const previous = args.requestId
      ? await ctx.db
          .query("messages")
          .withIndex("by_conversationId_and_requestId", (q) =>
            q.eq("conversationId", thread._id).eq("requestId", args.requestId)
          )
          .unique()
      : null
    if (
      previous &&
      ((!previous.failed && previous._id !== thread.pending) ||
        previous.content !== args.content)
    )
      throw new Error("Already sent")
    const reset = !profile.sendWindow || now - profile.sendWindow >= 3600000
    const count = reset ? 0 : (profile.sendCount ?? 0)
    if (count >= 60) throw new Error("Hourly question limit reached")
    await ctx.db.patch(profile._id, {
      sendWindow: reset ? now : profile.sendWindow,
      sendCount: count + 1,
    })
    if (thread.pending && (await ctx.db.get(thread.pending)))
      await ctx.db.patch(thread.pending, { failed: true })
    if (previous) await ctx.db.patch(previous._id, { failed: false })
    const id =
      previous?._id ??
      (await ctx.db.insert("messages", { ...args, role: "user" }))
    await ctx.db.patch(thread._id, { pending: id, started: now })
    // A terminated action cannot run its catch block. Release its lock on expiry.
    const request = { id, started: now, conversationId: thread._id }
    await ctx.scheduler.runAfter(
      300000,
      internal.chatInternal.failSend,
      request
    )
    return { request, conversation: thread, kb }
  },
})
export const failSend = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    id: v.id("messages"),
    started: v.number(),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get(args.conversationId)
    if (thread?.pending === args.id && thread.started === args.started) {
      await ctx.db.patch(args.id, { failed: true })
      await ctx.db.patch(thread._id, { pending: undefined, started: undefined })
    }
  },
})

export const getPreviousMessages = internalQuery({
  args: { conversationId: v.id("conversations") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("messages")
      .withIndex("by_conversationId", (q) =>
        q.eq("conversationId", args.conversationId)
      )
      .order("desc")
      .take(13)
  },
})

export const insertMessage = internalMutation({
  args: {
    conversationId: v.id("conversations"),
    id: v.id("messages"),
    started: v.number(),
    role: v.literal("assistant"),
    content: v.string(),
    sourceChunks: v.optional(
      v.array(
        v.object({
          sourceNumber: v.optional(v.number()),
          chunkId: v.id("documentChunks"),
          documentId: v.id("documents"),
          moduleId: v.optional(v.id("modules")),
          modulePath: v.optional(v.array(v.string())),
          headingPath: v.optional(v.array(v.string())),
          documentFilename: v.optional(v.string()),
          content: v.string(),
          score: v.number(),
          supportKind: v.optional(
            v.union(
              v.literal("direct"),
              v.literal("indirect"),
              v.literal("background"),
              v.literal("irrelevant")
            )
          ),
          supportReason: v.optional(v.string()),
          sourceKind: v.optional(
            v.union(v.literal("direct"), v.literal("adjacent"))
          ),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const { thread } = await authorizeThread(ctx, args.conversationId)
    if (thread.pending !== args.id || thread.started !== args.started)
      throw new Error("Request expired")
    for (const source of args.sourceChunks ?? []) {
      const doc = await ctx.db.get(source.documentId)
      if (
        doc?.status !== "ready" ||
        doc.knowledgeBaseId !== thread.knowledgeBaseId ||
        doc.moduleId !== source.moduleId ||
        !(await ctx.db.get(source.chunkId))
      )
        throw new Error("Material changed")
    }
    await ctx.db.patch(thread._id, { pending: undefined, started: undefined })
    await ctx.db.insert("messages", {
      conversationId: args.conversationId,
      role: args.role,
      content: args.content,
      sourceChunks: args.sourceChunks,
    })
  },
})
