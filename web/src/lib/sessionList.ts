/**
 * Which sessions appear in the History list. A session with no answers that is no longer running is a leftover
 * (a double click that started two sessions, a session ended immediately); it stays in the database but is not listed.
 * Running sessions are listed (a studyspace session the student can resume, a pre-created plan slot), and a cancelled
 * exam is listed as "Cancelled".
 */
export function isListableSession(session: { status: string; logCount: number }): boolean {
  return session.logCount > 0 || session.status === 'active' || session.status === 'cancelled'
}

/**
 * How many questions a finished study session can still be continued with: its questions without an answer, plus the
 * ones that were asked for (targetCount) but never generated. Only a completed study session can be continued: an exam
 * is graded and timed, an active session is already running, a cancelled one was thrown away. 0 for all of those.
 * One rule for the History list (which shows the count) and reopenSession (which refuses when it is 0).
 */
export function questionsLeft(session: {
  mode: string
  status: string
  targetCount: number | null
  itemCount: number
  unansweredCount: number
}): number {
  if (session.mode !== 'study' || session.status !== 'completed') return 0
  const notGenerated = Math.max(0, (session.targetCount ?? 0) - session.itemCount)
  return Math.max(0, session.unansweredCount) + notGenerated
}
