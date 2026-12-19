import { v } from "convex/values"
import type { Doc, Id } from "../_generated/dataModel"
import type { QueryCtx, MutationCtx } from "../_generated/server"
import { getAccessibleKnowledgeBase, requireCurrentProfile } from "./authz"

export const scopeMode = v.union(
  v.literal("lesson"),
  v.literal("module"),
  v.literal("course")
)
export function pilot(id: Id<"knowledgeBases">) {
  const courses =
    process.env.PILOT_COURSES?.split(",").map((value) => value.trim()) ?? []
  return courses.includes(id) || courses.includes("*")
}
export async function validScope(
  ctx: QueryCtx,
  t: Pick<
    Doc<"conversations">,
    "pinnedModuleId" | "knowledgeBaseId" | "scopeMode"
  >
) {
  if (!t.pinnedModuleId) return !t.scopeMode || t.scopeMode === "course"
  return (
    t.scopeMode !== "course" &&
    (await ctx.db.get(t.pinnedModuleId))?.knowledgeBaseId === t.knowledgeBaseId
  )
}
export async function authorizeThread(ctx: QueryCtx, id: Id<"conversations">) {
  const profile = await requireCurrentProfile(ctx)
  const thread = await ctx.db.get(id)
  const kb =
    thread && thread.userId === profile._id
      ? await getAccessibleKnowledgeBase(ctx, thread.knowledgeBaseId)
      : null
  if (!thread || !kb || !(await validScope(ctx, thread)))
    throw new Error("Not authorized")
  return { profile, thread, kb }
}
export async function removeMessage(
  ctx: MutationCtx,
  message: Doc<"messages">
) {
  if (message.role === "assistant") {
    const vote = await ctx.db
      .query("messageFeedback")
      .withIndex("by_messageId_and_profileId", (q) =>
        q.eq("messageId", message._id)
      )
      .unique()
    if (vote) await ctx.db.delete(vote._id)
  }
  await ctx.db.delete(message._id)
}
