import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"

export default defineSchema({
  profiles: defineTable({
    name: v.string(),
    email: v.string(),
    verified: v.optional(v.boolean()),
    sendWindow: v.optional(v.number()),
    sendCount: v.optional(v.number()),
    tokenIdentifier: v.string(),
    imageUrl: v.optional(v.string()),
    role: v.union(v.literal("coach"), v.literal("student")),
  })
    .index("by_tokenIdentifier", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  knowledgeBases: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    coachId: v.id("profiles"),
    isPublished: v.boolean(),
  })
    .index("by_coachId", ["coachId"])
    .index("by_published", ["isPublished"]),

  enrollments: defineTable({
    profileId: v.id("profiles"),
    knowledgeBaseId: v.id("knowledgeBases"),
    enrolledByProfileId: v.id("profiles"),
    createdAt: v.number(),
  })
    .index("by_profileId", ["profileId"])
    .index("by_knowledgeBaseId", ["knowledgeBaseId"])
    .index("by_profileId_and_knowledgeBaseId", [
      "profileId",
      "knowledgeBaseId",
    ]),

  modules: defineTable({
    knowledgeBaseId: v.id("knowledgeBases"),
    name: v.string(),
    description: v.optional(v.string()),
    parentId: v.optional(v.id("modules")),
    order: v.number(),
  })
    .index("by_knowledgeBaseId", ["knowledgeBaseId"])
    .index("by_knowledgeBaseId_parentId", ["knowledgeBaseId", "parentId"]),

  documents: defineTable({
    knowledgeBaseId: v.id("knowledgeBases"),
    moduleId: v.optional(v.id("modules")),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    documentType: v.optional(
      v.union(
        v.literal("pdf"),
        v.literal("docx"),
        v.literal("txt"),
        v.literal("md")
      )
    ),
    fileSize: v.optional(v.number()),
    parserVersion: v.optional(v.string()),
    embeddingModel: v.optional(v.string()),
    embeddingDimensions: v.optional(v.number()),
    chunkCount: v.optional(v.number()),
    processedAt: v.optional(v.number()),
    status: v.union(
      v.literal("uploading"),
      v.literal("processing"),
      v.literal("ready"),
      v.literal("error")
    ),
    errorMessage: v.optional(v.string()),
  })
    .index("by_knowledgeBaseId", ["knowledgeBaseId"])
    .index("by_moduleId", ["moduleId"])
    .index("by_status", ["status"]),

  documentChunks: defineTable({
    documentId: v.id("documents"),
    knowledgeBaseId: v.id("knowledgeBases"),
    moduleId: v.optional(v.id("modules")),
    content: v.string(),
    embedding: v.array(v.number()),
    tokenCount: v.number(),
    chunkIndex: v.optional(v.number()),
    sourceStart: v.optional(v.number()),
    sourceEnd: v.optional(v.number()),
    parserVersion: v.optional(v.string()),
    embeddingModel: v.optional(v.string()),
    embeddingDimensions: v.optional(v.number()),
    searchText: v.optional(v.string()),
    searchVersion: v.optional(v.string()),
    embeddingOpenAi1536: v.optional(v.array(v.float64())),
    modulePath: v.optional(v.array(v.string())),
    modulePathText: v.optional(v.string()),
    scopeIds: v.optional(v.array(v.string())),
    documentTitle: v.optional(v.string()),
    headingPath: v.optional(v.array(v.string())),
    pageStart: v.optional(v.number()),
    pageEnd: v.optional(v.number()),
  })
    .index("by_documentId", ["documentId"])
    .index("by_documentId_and_chunkIndex", ["documentId", "chunkIndex"])
    .index("by_knowledgeBaseId", ["knowledgeBaseId"])
    .index("by_knowledgeBaseId_and_moduleId", ["knowledgeBaseId", "moduleId"])
    .index("by_moduleId", ["moduleId"])
    .searchIndex("by_searchText", {
      searchField: "searchText",
      filterFields: ["knowledgeBaseId"],
    })
    .vectorIndex("by_embeddingOpenAi1536", {
      vectorField: "embeddingOpenAi1536",
      dimensions: 1536,
      filterFields: ["knowledgeBaseId", "embeddingModel"],
    }),

  pendingTutorSelections: defineTable({
    profileId: v.id("profiles"),
    knowledgeBaseId: v.id("knowledgeBases"),
    moduleId: v.id("modules"),
    expires: v.number(),
  })
    .index("by_profileId", ["profileId"])
    .index("by_expires", ["expires"]),
  messageFeedback: defineTable({
    messageId: v.id("messages"),
    profileId: v.id("profiles"),
    knowledgeBaseId: v.id("knowledgeBases"),
    moduleId: v.optional(v.id("modules")),
    helpful: v.boolean(),
    reason: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_messageId_and_profileId", ["messageId", "profileId"])
    .index("by_knowledgeBaseId", ["knowledgeBaseId"]),
  conversations: defineTable({
    scopeMode: v.optional(
      v.union(v.literal("lesson"), v.literal("module"), v.literal("course"))
    ),
    pending: v.optional(v.id("messages")),
    started: v.optional(v.number()),
    knowledgeBaseId: v.id("knowledgeBases"),
    userId: v.id("profiles"),
    title: v.string(),
    isActive: v.boolean(),
    pinnedModuleId: v.optional(v.id("modules")),
  })
    .index("by_knowledgeBaseId", ["knowledgeBaseId"])
    .index("by_userId_and_knowledgeBaseId", ["userId", "knowledgeBaseId"])
    .index("by_userId_and_knowledgeBaseId_and_scopeMode_and_pinnedModuleId", [
      "userId",
      "knowledgeBaseId",
      "scopeMode",
      "pinnedModuleId",
    ])
    .index("by_userId", ["userId"]),

  messages: defineTable({
    requestId: v.optional(v.string()),
    failed: v.optional(v.boolean()),
    conversationId: v.id("conversations"),
    role: v.union(v.literal("user"), v.literal("assistant")),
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
  })
    .index("by_conversationId_and_requestId", ["conversationId", "requestId"])
    .index("by_conversationId", ["conversationId"]),
})
