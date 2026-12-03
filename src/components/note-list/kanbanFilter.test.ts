import { describe, expect, it } from 'vitest'
import { makeEntry } from '../../test-utils/noteListTestUtils'
import type { VaultEntry } from '../../types'
import {
  EMPTY_KANBAN_FILTER,
  entryMatchesKanbanFilter,
  isKanbanFilterActive,
  kanbanFilterOptions,
  type KanbanFilter,
  toggleKanbanFilterValue,
} from './kanbanFilter'

const NOW = new Date(2026, 10, 10, 12, 0, 0) // 10 Nov 2026
const PROPS = ['area', 'due']

const task = (title: string, properties: VaultEntry['properties'] = {}) =>
  makeEntry({ path: `/v/${title}.md`, title, properties })

const filter = (overrides: Partial<KanbanFilter> = {}): KanbanFilter => ({ ...EMPTY_KANBAN_FILTER, ...overrides })
const matches = (entry: VaultEntry, f: KanbanFilter) => entryMatchesKanbanFilter(entry, f, PROPS, NOW)

describe('isKanbanFilterActive', () => {
  it('is off for the empty filter', () => {
    expect(isKanbanFilterActive(EMPTY_KANBAN_FILTER)).toBe(false)
  })

  it('is on for a chosen value or a due shortcut', () => {
    expect(isKanbanFilterActive(filter({ values: { area: ['ops'] } }))).toBe(true)
    expect(isKanbanFilterActive(filter({ due: 'overdue' }))).toBe(true)
  })
})

describe('entryMatchesKanbanFilter', () => {
  it('matches everything when the filter is empty', () => {
    expect(matches(task('a'), EMPTY_KANBAN_FILTER)).toBe(true)
  })

  it('matches any chosen value of a property, ignoring case, and all properties together', () => {
    const entry = task('a', { area: 'Ops', team: 'x' })
    expect(matches(entry, filter({ values: { area: ['ops', 'strategy'] } }))).toBe(true)
    expect(matches(entry, filter({ values: { area: ['strategy'] } }))).toBe(false)
    expect(matches(entry, filter({ values: { area: ['ops'], team: ['y'] } }))).toBe(false)
    expect(matches(task('b'), filter({ values: { area: ['ops'] } }))).toBe(false)
  })

  it('filters by due date: overdue, or due within the coming week', () => {
    const overdue = task('late', { due: '2026-11-08' })
    const today = task('today', { due: '2026-11-10' })
    const inFive = task('soon', { due: '2026-11-15' })
    const later = task('far', { due: '2026-12-25' })
    const none = task('none')
    const all = [overdue, today, inFive, later, none]

    expect(all.map((entry) => matches(entry, filter({ due: 'overdue' })))).toEqual([true, false, false, false, false])
    expect(all.map((entry) => matches(entry, filter({ due: 'week' })))).toEqual([false, true, true, false, false])
  })

  it('never matches a due shortcut when the board shows no due property', () => {
    expect(entryMatchesKanbanFilter(task('x', { due: '2026-11-01' }), filter({ due: 'overdue' }), ['area'], NOW)).toBe(false)
  })
})

describe('toggleKanbanFilterValue', () => {
  it('adds a value, keeps others, and removes it again', () => {
    const one = toggleKanbanFilterValue(EMPTY_KANBAN_FILTER, 'Area', 'Ops')
    expect(one.values).toEqual({ area: ['ops'] })
    const two = toggleKanbanFilterValue(one, 'area', 'team')
    expect(two.values).toEqual({ area: ['ops', 'team'] })
    expect(toggleKanbanFilterValue(two, 'area', 'OPS').values).toEqual({ area: ['team'] })
  })

  it('drops a property with no chosen values left', () => {
    const one = toggleKanbanFilterValue(EMPTY_KANBAN_FILTER, 'area', 'ops')
    expect(toggleKanbanFilterValue(one, 'area', 'ops').values).toEqual({})
  })
})

describe('kanbanFilterOptions', () => {
  it('lists each shown property’s values by frequency with their original spelling', () => {
    const entries = [task('a', { area: 'Ops' }), task('b', { area: 'ops' }), task('c', { area: 'Team' }), task('d', { area: 'Team' }), task('e', { area: 'Team' }), task('f', { area: 'jc' })]
    expect(kanbanFilterOptions(entries, ['area'])).toEqual([
      { property: 'area', values: [{ value: 'team', label: 'Team', count: 3 }, { value: 'ops', label: 'Ops', count: 2 }, { value: 'jc', label: 'jc', count: 1 }] },
    ])
  })

  it('skips due-like properties, properties with fewer than two distinct values, and non-scalar values', () => {
    const entries = [task('a', { area: 'ops', kind: 'x', due: '2026-11-01', tags: ['a', 'b'] }), task('b', { area: 'team', kind: 'x', due: '2026-11-02', tags: ['c'] })]
    expect(kanbanFilterOptions(entries, ['area', 'kind', 'due', 'tags']).map((group) => group.property)).toEqual(['area'])
  })

  it('caps the values per property at the most frequent ones', () => {
    const entries = Array.from({ length: 12 }, (_, index) => task(`n${index}`, { area: `v${index}` }))
    expect(kanbanFilterOptions(entries, ['area'])[0].values).toHaveLength(8)
  })
})
