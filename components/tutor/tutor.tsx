"use client"

import { useState, useEffect, useRef } from "react"
import {
  useAction,
  useMutation,
  useQuery,
  useConvexConnectionState,
} from "convex/react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { api } from "../../convex/_generated/api"
import type { Doc, Id } from "../../convex/_generated/dataModel"
import "./tutor.css"

type Mode = NonNullable<Doc<"conversations">["scopeMode"]>
type Target = { course: string; lesson?: string }
type Node = Doc<"modules"> & { children: Node[] }
function flatten(
  tree: Node[],
  prefix = ""
): { id: Id<"modules">; path: string }[] {
  return tree.flatMap((m) => [
    { id: m._id, path: prefix + m.name },
    ...flatten(m.children, prefix + m.name + " / "),
  ])
}

export function Tutor({ initial }: { initial?: Target }) {
  const { isWebSocketConnected } = useConvexConnectionState()
  const courses = useQuery(
    api.knowledgeBases.listPublished,
    initial ? "skip" : { pilotOnly: true }
  )
  const [selection, setSelection] = useState<Target>()
  const target =
    initial ??
    selection ??
    (courses?.length === 1 ? { course: courses[0]._id } : undefined)
  const selected = useQuery(api.selections.target, target ?? "skip")
  const pending = useQuery(api.selections.pending, initial ? "skip" : {})
  const consume = useMutation(api.selections.consume)
  const [error, setError] = useState("")
  async function respond(accept: boolean) {
    if (!pending) return
    try {
      const result = await consume({ id: pending.id, accept })
      if (accept && result?.moduleId)
        setSelection({
          course: result.knowledgeBaseId,
          lesson: result.moduleId,
        })
      else if (accept) setError("Lesson unavailable.")
    } catch {
      setError("Could not open this lesson.")
    }
  }
  return (
    <section className="tk-tutor">
      {!isWebSocketConnected && (
        <p role="status">Reconnecting… Sending is paused.</p>
      )}
      {pending && (
        <aside>
          Open {pending.title} / {pending.lesson}?
          <div>
            <button onClick={() => respond(true)}>Open lesson</button>
            <button onClick={() => respond(false)}>Dismiss</button>
          </div>
        </aside>
      )}
      {error && <p role="alert">{error}</p>}
      {!initial &&
        courses &&
        (!courses.length ? (
          <p>
            No courses yet. Ask your coach to enroll your verified TK email.
          </p>
        ) : (
          <label>
            Course
            <select
              value={target?.course ?? ""}
              onChange={(e) =>
                setSelection(
                  e.target.value ? { course: e.target.value } : undefined
                )
              }
            >
              <option value="">Choose a course</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        ))}
      {target &&
        (selected === undefined ? (
          <p>Loading lesson…</p>
        ) : !selected ? (
          <p>Lesson unavailable.</p>
        ) : (
          <Course
            key={selected.knowledgeBaseId + (selected.moduleId ?? "")}
            id={selected.knowledgeBaseId}
            lesson={selected.moduleId}
            title={selected.title}
            hosted={!!initial}
            online={isWebSocketConnected}
          />
        ))}
    </section>
  )
}

function Course({
  id,
  lesson,
  title,
  hosted,
  online,
}: {
  id: Id<"knowledgeBases">
  lesson?: Id<"modules">
  title: string
  hosted: boolean
  online: boolean
}) {
  const tree = useQuery(api.modules.getTree, { knowledgeBaseId: id })
  const [mode, setMode] = useState<Mode>("lesson")
  const [pin, setPin] = useState(lesson)
  const [notice, setNotice] = useState("")
  const suggest = useMutation(api.selections.suggest)
  const choices = flatten(tree ?? [])
  const current = choices.find((m) => m.id === pin)
  const scope = {
    knowledgeBaseId: id,
    scopeMode: mode,
    pinnedModuleId: mode === "course" ? undefined : pin,
  }
  async function handoff() {
    if (!pin) return
    try {
      await suggest({ course: id, lesson: pin })
      setNotice(
        "Open TK from the Chrome toolbar within five minutes. This suggestion appears on your signed-in devices."
      )
    } catch {
      setNotice("Could not send the lesson. You can keep studying here.")
    }
  }
  return (
    <>
      {hosted && <h2>{title}</h2>}
      <div className="tk-controls">
        <label>
          Search in
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as Mode)
              setNotice("")
            }}
          >
            <option value="lesson">This lesson only</option>
            <option value="module">Module and submodules</option>
            <option value="course">Entire course</option>
          </select>
        </label>
        {mode !== "course" && (
          <label>
            Change {mode}
            <select
              value={pin ?? ""}
              onChange={(e) => {
                setPin((e.target.value as Id<"modules">) || undefined)
                setNotice("")
              }}
            >
              <option value="">Select a {mode}</option>
              {choices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.path}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {mode !== "course" && pin && tree && !current ? (
        <p>Lesson unavailable.</p>
      ) : mode === "course" || current ? (
        <>
          <p className="tk-path">
            {mode === "course" ? title : current?.path} ·{" "}
            {lesson === pin && pin ? "Lesson link" : "Selected manually"}
          </p>
          {hosted && mode === "lesson" && (
            <aside>
              <button onClick={handoff}>Continue in extension</button>
              <button onClick={() => setNotice("Continue below.")}>
                Stay here
              </button>
              <p role="status">{notice}</p>
            </aside>
          )}
          <Thread key={mode + pin} {...scope} online={online} />
        </>
      ) : null}
    </>
  )
}

function Thread({
  online,
  ...scope
}: {
  knowledgeBaseId: Id<"knowledgeBases">
  pinnedModuleId?: Id<"modules">
  scopeMode: Mode
  online: boolean
}) {
  const threads = useQuery(api.chat.listConversations, scope)
  const create = useMutation(api.chat.createConversation)
  const remove = useMutation(api.chat.deleteConversation)
  const send = useAction(api.chat.sendMessage)
  const [chosen, choose] = useState<Id<"conversations"> | null>()
  const current =
    chosen === undefined ? threads?.[0] : threads?.find((t) => t._id === chosen)
  const messages = useQuery(
    api.chat.getMessages,
    current ? { conversationId: current._id } : "skip"
  )
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const lock = useRef(false)
  const attempt = useRef<{
    thread: string
    content: string
    id: string
  } | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (messages?.length) end.current?.scrollIntoView({ block: "nearest" })
  }, [messages])
  async function ask(content: string, requestId?: string) {
    if (!online || lock.current || !content.trim()) return
    lock.current = true
    setBusy(true)
    setError("")
    try {
      const thread =
        current ?? (await create({ ...scope, title: content.slice(0, 65) }))
      if (!thread) throw new Error()
      choose(thread._id)
      const prior = attempt.current
      const id =
        requestId ??
        (prior?.thread === thread._id && prior.content === content
          ? prior.id
          : crypto.randomUUID())
      attempt.current = { thread: thread._id, content, id }
      await send({ conversationId: thread._id, content, requestId: id })
      attempt.current = null
      setDraft("")
    } catch (e) {
      setError(
        String(e).includes("Search incomplete")
          ? "Search incomplete. Choose a smaller lesson."
          : "Could not answer. Check your connection or try again later."
      )
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  const waiting = busy || !!current?.pending
  const last = messages?.at(-1)
  if (!threads) return <p>Loading history…</p>
  return (
    <>
      <div className="tk-controls">
        <label>
          History
          <select
            disabled={waiting}
            value={current?._id ?? ""}
            onChange={(e) => {
              choose((e.target.value as Id<"conversations">) || null)
              setDraft("")
              setError("")
            }}
          >
            <option value="">New conversation</option>
            {threads.map((t) => (
              <option key={t._id} value={t._id}>
                {t.title}
              </option>
            ))}
          </select>
        </label>
        {current && (
          <button
            disabled={waiting}
            onClick={async () => {
              if (confirm("Delete this conversation and its feedback?")) {
                try {
                  await remove({ id: current._id })
                  choose(null)
                  setDraft("")
                  setError("")
                } catch {
                  setError("Could not delete conversation.")
                }
              }
            }}
          >
            Delete
          </button>
        )}
      </div>
      <div className="tk-messages">
        {!current && (
          <>
            <h2>What would you like to understand?</h2>
            {["Explain the main idea", "Give me an example"].map((text) => (
              <button key={text} onClick={() => setDraft(text)}>
                {text}
              </button>
            ))}
          </>
        )}
        {messages?.map((m) =>
          m.role === "user" ? (
            <p className="tk-question" key={m._id}>
              {m.content}
              {m.failed && " · Failed"}
            </p>
          ) : (
            <Answer key={m._id} message={m} />
          )
        )}
        {waiting && <p role="status">Searching course material…</p>}
        {error && <p role="alert">{error}</p>}
        <div ref={end} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const text = draft.trim()
          void ask(
            text,
            last?.failed && last.content === text ? last.requestId : undefined
          )
        }}
      >
        <textarea
          aria-label="Your question"
          rows={3}
          disabled={waiting}
          value={draft}
          placeholder="Ask about the material…"
          maxLength={3000}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div>
          {last?.failed && (
            <button
              type="button"
              disabled={!online || waiting}
              onClick={() => ask(last.content, last.requestId)}
            >
              Retry
            </button>
          )}
          <button
            className="tk-primary"
            disabled={waiting || !online || !draft.trim()}
          >
            Send
          </button>
        </div>
      </form>
    </>
  )
}

const reasons = [
  "Wrong answer",
  "Unclear",
  "Wrong lesson",
  "Missing material",
] as const
function Answer({ message: m }: { message: Doc<"messages"> }) {
  const mine = useQuery(api.feedback.mine, { messageId: m._id })
  const vote = useMutation(api.feedback.vote)
  const [failed, setFailed] = useState(false)
  async function rate(
    helpful: boolean | null,
    reason?: (typeof reasons)[number]
  ) {
    try {
      await vote({ messageId: m._id, helpful, reason })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  return (
    <article>
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img", "a"]}
        unwrapDisallowed
      >
        {m.content}
      </Markdown>
      {m.sourceChunks?.length ? (
        m.sourceChunks.map((s) => (
          <details key={s.chunkId}>
            <summary>
              [{s.sourceNumber}]{" "}
              {s.modulePath?.join(" / ") || "Course material"}
            </summary>
            <strong>{s.headingPath?.join(" / ")}</strong>
            <p>{s.content}</p>
          </details>
        ))
      ) : (
        <small>No cited evidence</small>
      )}
      <div>
        {[true, false].map((value) => (
          <button
            key={String(value)}
            aria-pressed={mine?.helpful === value}
            onClick={() => rate(mine?.helpful === value ? null : value)}
          >
            {value ? "Helpful" : "Didn't help"}
          </button>
        ))}
      </div>
      {mine?.helpful === false && (
        <select
          aria-label="Reason"
          value={mine.reason ?? ""}
          onChange={(e) =>
            rate(
              false,
              (e.target.value as (typeof reasons)[number]) || undefined
            )
          }
        >
          <option value="">Optional reason</option>
          {reasons.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      )}
      {failed && <small>Feedback could not be saved.</small>}
    </article>
  )
}
