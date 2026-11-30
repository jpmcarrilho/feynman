import { describe, it, expect } from 'vitest'
import { groupContext, expandGroupSelection, problemContextOf, problemSummary, type GroupedExercise, type PartState } from './exerciseGroups'

const g = { id: 'g1', title: 'Tax collector model', stem: 'A citizen pays a bribe $b$.' }
const ex = (id: string, groupId: string | null = null, groupPosition: number | null = null): GroupedExercise =>
  ({ id, groupId, groupPosition, group: groupId ? { ...g, id: groupId } : null })

describe('groupContext', () => {
  it('numbers the parts that are in the session', () => {
    const items = [ex('a'), ex('b', 'g1', 0), ex('c', 'g1', 1), ex('d', 'g1', 2)]
    expect(groupContext(items, 2)).toEqual({ title: g.title, stem: g.stem, part: 2, total: 3 })
  })
  it('is null for a standalone question or a group without a stem', () => {
    expect(groupContext([ex('a')], 0)).toBeNull()
    const noStem = { ...ex('b', 'g1', 0), group: { id: 'g1', title: 't', stem: '  ' } }
    expect(groupContext([noStem], 0)).toBeNull()
  })
})

describe('expandGroupSelection', () => {
  const members = [ex('g1-2', 'g1', 2), ex('g1-0', 'g1', 0), ex('g1-1', 'g1', 1)]
  const siblings = new Map([['g1', members]])
  it('brings the whole group, in order, where its first drawn member was', () => {
    const out = expandGroupSelection([ex('x'), ex('g1-1', 'g1', 1), ex('y')], siblings, 10)
    expect(out.map((e) => e.id)).toEqual(['x', 'g1-0', 'g1-1', 'g1-2', 'y'])
  })
  it('draws a group once even when several of its members were drawn', () => {
    const out = expandGroupSelection([ex('g1-0', 'g1', 0), ex('g1-2', 'g1', 2)], siblings, 10)
    expect(out.map((e) => e.id)).toEqual(['g1-0', 'g1-1', 'g1-2'])
  })
  it('keeps a standalone question that appears twice only once', () => {
    expect(expandGroupSelection([ex('x'), ex('x')], new Map(), 10).map((e) => e.id)).toEqual(['x'])
  })
  it('drops standalone questions from the end first when the group makes the session too long', () => {
    const out = expandGroupSelection([ex('x'), ex('g1-0', 'g1', 0), ex('y'), ex('z')], siblings, 4)
    expect(out.map((e) => e.id)).toEqual(['x', 'g1-0', 'g1-1', 'g1-2'])
  })
  it('never splits a group and always keeps the first slot', () => {
    const out = expandGroupSelection([ex('g1-0', 'g1', 0)], siblings, 1)
    expect(out.map((e) => e.id)).toEqual(['g1-0', 'g1-1', 'g1-2'])
  })
  it('drops whole groups from the end only after the standalone questions', () => {
    const s2 = new Map([['g1', members], ['g2', [ex('g2-0', 'g2', 0), ex('g2-1', 'g2', 1)]]])
    const out = expandGroupSelection([ex('g1-0', 'g1', 0), ex('g2-0', 'g2', 0)], s2, 4)
    expect(out.map((e) => e.id)).toEqual(['g1-0', 'g1-1', 'g1-2'])
  })
  it('leaves a selection without groups unchanged', () => {
    expect(expandGroupSelection([ex('a'), ex('b')], new Map(), 5).map((e) => e.id)).toEqual(['a', 'b'])
  })
})

describe('problemSummary', () => {
  const items = [ex('a'), ex('b', 'g1', 0), ex('c', 'g1', 1), ex('d', 'g1', 2), ex('e')]
  const states: Record<string, PartState> = { b: 'correct', c: 'incorrect', d: 'open' }
  const summarize = (index: number) => problemSummary(items, index, (i) => states[i.id] ?? 'open', (i) => i.id === 'd', (i) => (i.id === 'b' ? 1 : 0))
  it('lists the parts of the problem with their state, number and the current one', () => {
    const s = summarize(2)!
    expect(s.parts.map((p) => [p.index, p.number, p.state, p.current, p.flagged])).toEqual([[1, 1, 'correct', false, false], [2, 2, 'incorrect', true, false], [3, 3, 'open', false, true]])
    expect(s).toMatchObject({ answered: 2, total: 3, points: 1 })
  })
  it('is null for a standalone question and for a group with a single item in the session', () => {
    expect(summarize(0)).toBeNull()
    expect(problemSummary([ex('x', 'g9', 0)], 0, () => 'open', () => false, () => 0)).toBeNull()
  })
})

describe('problemContextOf', () => {
  const part = (id: string, position: number, extra: Record<string, unknown> = {}) => ({
    ...ex(id, 'g1', position),
    questionText: `Question ${id}`,
    exerciseType: 'single_choice',
    choices: JSON.stringify(['one', 'two', 'three']),
    correctAnswer: 'two',
    explanation: `Because ${id}.`,
    ...extra,
  })
  const items: any[] = [part('p0', 0), part('p1', 1, { exerciseType: 'numeric', choices: '[]', correctAnswer: '34' }), part('p2', 2)]

  it('gives the setup and the parts before the current one, with their keys', () => {
    const ctx = problemContextOf(items, 2, true)
    expect(ctx).toMatchObject({ title: g.title, stem: g.stem, part: 3, total: 3 })
    expect(ctx?.earlier.map((e) => e.part)).toEqual([1, 2])
    expect(ctx?.earlier[0]).toMatchObject({ questionText: 'Question p0', choices: ['one', 'two', 'three'], key: 'two', explanation: 'Because p0.' })
    expect(ctx?.earlier[1]).toMatchObject({ key: '34' })
  })

  it('leaves out the keys and explanations in an exam, and never shows a later part', () => {
    const ctx = problemContextOf(items, 1, false)
    expect(ctx?.earlier).toEqual([{ part: 1, questionText: 'Question p0', choices: ['one', 'two', 'three'] }])
  })

  it('has no earlier parts for the first part, and is null for a standalone question', () => {
    expect(problemContextOf(items, 0, true)?.earlier).toEqual([])
    expect(problemContextOf([{ ...ex('a'), questionText: 'q' }], 0, true)).toBeNull()
  })

  it('writes a check-all key as the list of options', () => {
    const multi = [part('m0', 0, { exerciseType: 'multiple_choice', correctAnswer: JSON.stringify(['one', 'three']) }), part('m1', 1)]
    expect(problemContextOf(multi, 1, true)?.earlier[0].key).toBe('one; three')
  })
})
