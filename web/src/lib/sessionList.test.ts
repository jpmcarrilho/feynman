import { describe, it, expect } from 'vitest'
import { isListableSession, questionsLeft } from './sessionList'

describe('isListableSession', () => {
  it('lists a session that has answers, whatever its status', () => {
    expect(isListableSession({ status: 'completed', logCount: 3 })).toBe(true)
    expect(isListableSession({ status: 'active', logCount: 1 })).toBe(true)
  })

  it('lists a running session and a cancelled exam without answers', () => {
    expect(isListableSession({ status: 'active', logCount: 0 })).toBe(true)
    expect(isListableSession({ status: 'cancelled', logCount: 0 })).toBe(true)
  })

  it('hides a finished session that has no answers', () => {
    expect(isListableSession({ status: 'completed', logCount: 0 })).toBe(false)
  })
})

describe('questionsLeft', () => {
  const base = { mode: 'study', status: 'completed', targetCount: 10, itemCount: 10, unansweredCount: 0 }

  it('counts unanswered questions and questions that were never generated', () => {
    expect(questionsLeft({ ...base, unansweredCount: 3 })).toBe(3)
    expect(questionsLeft({ ...base, itemCount: 7, unansweredCount: 0 })).toBe(3)
    expect(questionsLeft({ ...base, itemCount: 7, unansweredCount: 2 })).toBe(5)
  })

  it('is 0 when everything is answered, and when the target is unknown or below the question count', () => {
    expect(questionsLeft(base)).toBe(0)
    expect(questionsLeft({ ...base, targetCount: null, unansweredCount: 0 })).toBe(0)
    expect(questionsLeft({ ...base, targetCount: 5, itemCount: 8, unansweredCount: 1 })).toBe(1)
  })

  it('is 0 for exams, active sessions and cancelled sessions, whatever is unanswered', () => {
    expect(questionsLeft({ ...base, mode: 'exam', unansweredCount: 4 })).toBe(0)
    expect(questionsLeft({ ...base, mode: 'global_diagnosis', unansweredCount: 4 })).toBe(0)
    expect(questionsLeft({ ...base, status: 'active', unansweredCount: 4 })).toBe(0)
    expect(questionsLeft({ ...base, status: 'cancelled', unansweredCount: 4 })).toBe(0)
  })
})
