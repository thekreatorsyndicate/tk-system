import { v } from "convex/values"
import { mutation, query } from "./_generated/server"

function normalizeEmail(email: string | undefined) {
  return email?.trim().toLowerCase() ?? ""
}

export const getMe = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return null
    return await ctx.db
      .query("profiles")
      .withIndex("by_tokenIdentifier", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier)
      )
      .unique()
  },
})

export const getOrCreateProfile = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) throw new Error("Not authenticated")
    const email = normalizeEmail(identity.email)
    if (!email || identity.emailVerified !== true)
      throw new Error("Verify your primary email before continuing")
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_tokenIdentifier", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier)
      )
      .unique()
    const coach = process.env.COACH_EMAILS?.split(",")
      .map(normalizeEmail)
      .includes(email)
    const fields = {
      email,
      verified: true,
      role: coach
        ? ("coach" as const)
        : (existing?.role ?? ("student" as const)),
    }
    if (existing) {
      if (
        existing.email !== email ||
        !existing.verified ||
        existing.role !== fields.role
      )
        await ctx.db.patch(existing._id, fields)
      return ctx.db.get(existing._id)
    }
    const id = await ctx.db.insert("profiles", {
      ...fields,
      name: identity.name || email,
      tokenIdentifier: identity.tokenIdentifier,
      imageUrl: identity.pictureUrl,
    })
    return ctx.db.get(id)
  },
})

export const updateProfile = mutation({
  args: {
    name: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) throw new Error("Not authenticated")

    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_tokenIdentifier", (q) =>
        q.eq("tokenIdentifier", identity.tokenIdentifier)
      )
      .unique()

    if (!profile) throw new Error("Profile not found")

    const patch: Record<string, string> = {}
    if (args.name !== undefined) patch.name = args.name
    if (args.imageUrl !== undefined) patch.imageUrl = args.imageUrl

    await ctx.db.patch("profiles", profile._id, patch)
    return await ctx.db.get("profiles", profile._id)
  },
})
