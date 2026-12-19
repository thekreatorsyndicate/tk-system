import { v } from "convex/values"
import {
  query,
  mutation,
  internalMutation,
  type QueryCtx,
} from "./_generated/server"
import type { Id } from "./_generated/dataModel"
import {
  getAccessibleKnowledgeBase,
  getCurrentProfile,
  requireCurrentProfile,
} from "./lib/authz"
import { pilot } from "./lib/tutor"

async function resolve(ctx: QueryCtx, course: string, lesson?: string) {
  const knowledgeBaseId = ctx.db.normalizeId("knowledgeBases", course)
  if (!knowledgeBaseId || !pilot(knowledgeBaseId)) return null
  const kb = await getAccessibleKnowledgeBase(ctx, knowledgeBaseId)
  if (!kb) return null
  if (lesson === undefined) return { knowledgeBaseId, title: kb.title }
  const moduleId = ctx.db.normalizeId("modules", lesson)
  const mod = moduleId && (await ctx.db.get(moduleId))
  if (!mod || mod.knowledgeBaseId !== knowledgeBaseId) return null
  return {
    knowledgeBaseId,
    moduleId: mod._id,
    title: kb.title,
    lesson: mod.name,
  }
}
export const target = query({
  args: { course: v.string(), lesson: v.optional(v.string()) },
  handler: (ctx, args) => resolve(ctx, args.course, args.lesson),
})
function latest(ctx: QueryCtx, id: Id<"profiles">) {
  return ctx.db
    .query("pendingTutorSelections")
    .withIndex("by_profileId", (q) => q.eq("profileId", id))
    .unique()
}
export const suggest = mutation({
  args: { course: v.string(), lesson: v.string() },
  handler: async (ctx, args) => {
    const profile = await requireCurrentProfile(ctx)
    const target = await resolve(ctx, args.course, args.lesson)
    if (!target?.moduleId || process.env.PAUSE_HANDOFF === "true")
      throw new Error("Lesson unavailable")
    const previous = await latest(ctx, profile._id)
    if (previous) await ctx.db.delete(previous._id)
    await ctx.db.insert("pendingTutorSelections", {
      profileId: profile._id,
      knowledgeBaseId: target.knowledgeBaseId,
      moduleId: target.moduleId,
      expires: Date.now() + 300000,
    })
  },
})
export const pending = query({
  args: {},
  handler: async (ctx) => {
    const profile = await getCurrentProfile(ctx)
    const row = profile && (await latest(ctx, profile._id))
    if (
      !row ||
      row.expires <= Date.now() ||
      process.env.PAUSE_HANDOFF === "true"
    )
      return null
    const target = await resolve(ctx, row.knowledgeBaseId, row.moduleId)
    return target ? { id: row._id, ...target } : null
  },
})
export const consume = mutation({
  args: { id: v.id("pendingTutorSelections"), accept: v.boolean() },
  handler: async (ctx, args) => {
    const profile = await requireCurrentProfile(ctx)
    const row = await latest(ctx, profile._id)
    if (!row || row._id !== args.id) return null
    await ctx.db.delete(row._id)
    if (
      !args.accept ||
      row.expires <= Date.now() ||
      process.env.PAUSE_HANDOFF === "true"
    )
      return null
    return resolve(ctx, row.knowledgeBaseId, row.moduleId)
  },
})
export const cleanup = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("pendingTutorSelections")
      .withIndex("by_expires", (q) => q.lte("expires", Date.now()))
      .take(200)
    for (const row of rows) await ctx.db.delete(row._id)
  },
})
