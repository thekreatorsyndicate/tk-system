import { internal } from "./_generated/api"
import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import type { Doc, Id } from "./_generated/dataModel"
import type { QueryCtx } from "./_generated/server"
import {
  getOwnedKnowledgeBase,
  getAccessibleKnowledgeBase,
  requireCurrentProfile,
  requireOwnedKnowledgeBase,
} from "./lib/authz"

type ModuleNode = Doc<"modules"> & {
  children: ModuleNode[]
}

export const list = query({
  args: { knowledgeBaseId: v.id("knowledgeBases") },
  handler: async (ctx, args) => {
    const result = await getOwnedKnowledgeBase(ctx, args.knowledgeBaseId)
    if (!result) return []

    return await ctx.db
      .query("modules")
      .withIndex("by_knowledgeBaseId", (q) =>
        q.eq("knowledgeBaseId", args.knowledgeBaseId)
      )
      .order("asc")
      .collect()
  },
})

export const getTree = query({
  args: { knowledgeBaseId: v.id("knowledgeBases") },
  handler: async (ctx, args) => {
    if (!(await getAccessibleKnowledgeBase(ctx, args.knowledgeBaseId)))
      return []
    return await getModuleTree(ctx, args.knowledgeBaseId)
  },
})

export const getTreeForDashboard = query({
  args: { knowledgeBaseId: v.id("knowledgeBases") },
  handler: async (ctx, args) => {
    const result = await getOwnedKnowledgeBase(ctx, args.knowledgeBaseId)
    if (!result) return []

    return await getModuleTree(ctx, args.knowledgeBaseId)
  },
})

async function getModuleTree(
  ctx: QueryCtx,
  knowledgeBaseId: Id<"knowledgeBases">
) {
  const allModules = await ctx.db
    .query("modules")
    .withIndex("by_knowledgeBaseId", (q) =>
      q.eq("knowledgeBaseId", knowledgeBaseId)
    )
    .order("asc")
    .collect()

  const sorted = [...allModules].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order
    return a._creationTime - b._creationTime
  })

  function childrenOf(parentId: string | undefined): ModuleNode[] {
    return sorted
      .filter((m) => m.parentId === parentId)
      .map((m) => ({
        ...m,
        children: childrenOf(m._id),
      }))
  }

  return childrenOf(undefined)
}

export const create = mutation({
  args: {
    knowledgeBaseId: v.id("knowledgeBases"),
    name: v.string(),
    description: v.optional(v.string()),
    parentId: v.optional(v.id("modules")),
    order: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const profile = await requireCurrentProfile(ctx)

    if (!profile || profile.role !== "coach") throw new Error("Not authorized")

    await requireOwnedKnowledgeBase(ctx, args.knowledgeBaseId)

    if (
      args.parentId &&
      (await ctx.db.get(args.parentId))?.knowledgeBaseId !==
        args.knowledgeBaseId
    )
      throw new Error("Invalid parent")
    let order = args.order
    if (order === undefined) {
      const existing = await ctx.db
        .query("modules")
        .withIndex("by_knowledgeBaseId_parentId", (q) =>
          q
            .eq("knowledgeBaseId", args.knowledgeBaseId)
            .eq("parentId", args.parentId ?? undefined)
        )
        .collect()
      order = existing.length
    }

    const id = await ctx.db.insert("modules", {
      knowledgeBaseId: args.knowledgeBaseId,
      name: args.name,
      description: args.description,
      parentId: args.parentId,
      order,
    })

    return await ctx.db.get("modules", id)
  },
})

export const update = mutation({
  args: {
    id: v.id("modules"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    order: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const profile = await requireCurrentProfile(ctx)

    if (!profile || profile.role !== "coach") throw new Error("Not authorized")

    const mod = await ctx.db.get("modules", args.id)
    if (!mod) throw new Error("Module not found")

    const kb = await ctx.db.get("knowledgeBases", mod.knowledgeBaseId)
    if (!kb || kb.coachId !== profile._id) throw new Error("Not authorized")

    const patch: Record<string, string | number> = {}
    if (args.name !== undefined) patch.name = args.name
    if (args.description !== undefined) patch.description = args.description
    if (args.order !== undefined) patch.order = args.order

    await ctx.db.patch("modules", args.id, patch)
    if (args.name !== undefined && args.name !== mod.name)
      await ctx.scheduler.runAfter(
        0,
        internal.processDocument.backfillSearchFields,
        { knowledgeBaseId: mod.knowledgeBaseId }
      )
    return await ctx.db.get("modules", args.id)
  },
})

export const remove = mutation({
  args: { id: v.id("modules") },
  handler: async (ctx, args) => {
    const profile = await requireCurrentProfile(ctx)

    if (!profile || profile.role !== "coach") throw new Error("Not authorized")

    const mod = await ctx.db.get("modules", args.id)
    if (!mod) throw new Error("Module not found")

    const kb = await ctx.db.get("knowledgeBases", mod.knowledgeBaseId)
    if (!kb || kb.coachId !== profile._id) throw new Error("Not authorized")

    const child = await ctx.db
      .query("modules")
      .withIndex("by_knowledgeBaseId_parentId", (q) =>
        q.eq("knowledgeBaseId", mod.knowledgeBaseId).eq("parentId", args.id)
      )
      .first()
    const doc = await ctx.db
      .query("documents")
      .withIndex("by_moduleId", (q) => q.eq("moduleId", args.id))
      .first()
    if (child || doc) throw new Error("Remove documents and submodules first")
    await ctx.db.delete("modules", args.id)
  },
})
