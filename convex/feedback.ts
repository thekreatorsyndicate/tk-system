import { v } from "convex/values"
import { query, mutation } from "./_generated/server"
import {
  getAccessibleKnowledgeBase,
  getCurrentProfile,
  requireOwnedKnowledgeBase,
} from "./lib/authz"
import { authorizeThread } from "./lib/tutor"

export const vote = mutation({
  args: {
    messageId: v.id("messages"),
    helpful: v.union(v.boolean(), v.null()),
    reason: v.optional(
      v.union(
        v.literal("Wrong answer"),
        v.literal("Unclear"),
        v.literal("Wrong lesson"),
        v.literal("Missing material")
      )
    ),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId)
    if (message?.role !== "assistant") throw new Error("Invalid answer")
    const { thread, profile } = await authorizeThread(
      ctx,
      message.conversationId
    )
    const existing = await ctx.db
      .query("messageFeedback")
      .withIndex("by_messageId_and_profileId", (q) =>
        q.eq("messageId", args.messageId).eq("profileId", profile._id)
      )
      .unique()
    if (args.helpful === null) {
      if (existing) await ctx.db.delete(existing._id)
      return
    }
    const fields = {
      helpful: args.helpful,
      reason: args.helpful ? undefined : args.reason,
      updatedAt: Date.now(),
    }
    if (existing) await ctx.db.patch(existing._id, fields)
    else
      await ctx.db.insert("messageFeedback", {
        ...fields,
        profileId: profile._id,
        messageId: args.messageId,
        knowledgeBaseId: thread.knowledgeBaseId,
        moduleId: thread.pinnedModuleId,
      })
  },
})

export const mine = query({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => {
    const profile = await getCurrentProfile(ctx)
    const message = await ctx.db.get(messageId)
    if (!profile || !message) return null
    const conversation = await ctx.db.get(message.conversationId)
    if (conversation?.userId !== profile._id) return null

    if (!(await getAccessibleKnowledgeBase(ctx, conversation.knowledgeBaseId)))
      return null
    return ctx.db
      .query("messageFeedback")
      .withIndex("by_messageId_and_profileId", (q) =>
        q.eq("messageId", messageId).eq("profileId", profile._id)
      )
      .unique()
  },
})

export const summary = query({
  args: { knowledgeBaseId: v.id("knowledgeBases") },
  handler: async (ctx, { knowledgeBaseId }) => {
    const { profile } = await requireOwnedKnowledgeBase(ctx, knowledgeBaseId)
    const votes = await ctx.db
      .query("messageFeedback")
      .withIndex("by_knowledgeBaseId", (q) =>
        q.eq("knowledgeBaseId", knowledgeBaseId)
      )
      .order("desc")
      .take(1000)
    const groups = new Map<
      string,
      { students: Set<string>; yes: number; no: number }
    >()
    for (const vote of votes) {
      if (vote.profileId === profile._id) continue
      const key = vote.moduleId ?? "course"
      const group = groups.get(key) ?? {
        students: new Set<string>(),
        yes: 0,
        no: 0,
      }
      group.students.add(vote.profileId)
      if (vote.helpful) group.yes++
      else group.no++
      groups.set(key, group)
    }
    return Array.from(groups).flatMap(([id, g]) =>
      g.students.size >= 5 ? [{ id, yes: g.yes, no: g.no }] : []
    )
  },
})
