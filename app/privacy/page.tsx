export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-6 leading-7">
      <h1 className="text-2xl font-semibold">TK Tutor privacy</h1>
      <p>
        TK uses Clerk for sign-in. The Chrome panel needs cookie access for TK
        and Clerk to sync your account, local storage for Clerk session state
        and side panel access to display the tutor. It does not read Skool
        pages, videos or browsing history.
      </p>
      <p>
        Convex stores your account, enrollment, conversations, cited excerpts
        and optional votes. To answer a question, TK sends questions, recent
        discussion and relevant course material to the configured provider,
        OpenAI or Google Gemini. Avoid sharing sensitive information. Citations
        point to passages and do not guarantee accuracy.
      </p>
      <p>
        Coaches see enrollment information and aggregated feedback for groups of
        at least five voters. They cannot read your chats in the dashboard.
        Lesson suggestions are shared across your account for five minutes.
      </p>
      <p>
        Chats and feedback remain until you delete the conversation or its coach
        deletes the course. Select a conversation and choose Delete to remove it
        with its votes. Select a vote again to withdraw it. If you lose access,
        contact the pilot organizer for deletion. Enrollment removal hides the
        course and does not erase your history.
      </p>
      <p>
        Operational logs include duration, scope and outcome. Log retention and
        provider processing depend on the hosting and AI services used by your
        pilot. Contact your pilot organizer for details before participating.
      </p>
    </main>
  )
}
