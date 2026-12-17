import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { makeEntry } from '../../test-utils/noteListTestUtils'
import type { ViewFile } from '../../types'
import { KanbanLayout } from './KanbanLayout'

const entries = [
  makeEntry({ path: '/vault/a.md', title: 'Alpha', status: 'Doing', properties: { owner: 'Ada' } }),
  makeEntry({ path: '/vault/b.md', title: 'Beta', status: null }),
]

function renderBoard(overrides: Partial<Parameters<typeof KanbanLayout>[0]> = {}) {
  const props = {
    entries,
    allEntries: entries,
    groupBy: 'status',
    properties: ['owner'],
    columnOrder: [],
    onColumnOrderChange: vi.fn(),
    onOpen: vi.fn(),
    onMove: vi.fn(),
    locale: 'en' as const,
    typeEntryMap: {},
    selectedNotePath: '/vault/a.md',
    ...overrides,
  }
  render(<KanbanLayout {...props} />)
  return props
}

describe('KanbanLayout', () => {
  it('shows every value as a column, including notes without a value', () => {
    renderBoard()
    const columns = screen.getAllByTestId('kanban-column')
    expect(columns.map((column) => column.dataset.kanbanColumn)).toEqual(['Doing', ''])
    expect(within(columns[1]).getByText('No value')).toBeInTheDocument()
    expect(within(columns[1]).getByText('Beta')).toBeInTheDocument()
  })

  it('renders card fields with the note-list property chips', () => {
    renderBoard()
    const alphaCard = screen.getByRole('button', { name: 'Alpha' })
    expect(within(alphaCard).getByText('Ada')).toBeInTheDocument()
    expect(alphaCard).toHaveAttribute('data-selected', 'true')
  })

  it('shows the note icon before the title and keeps iconless titles unchanged', () => {
    const withIcon = makeEntry({ path: '/vault/icon.md', title: 'Icon note', status: 'Doing', icon: '✨' })
    const withoutIcon = makeEntry({ path: '/vault/plain.md', title: 'Plain note', status: 'Doing' })
    renderBoard({ entries: [withIcon, withoutIcon], allEntries: [withIcon, withoutIcon] })

    const iconCard = screen.getByRole('button', { name: 'Icon note' })
    const icon = within(iconCard).getByTestId('kanban-card-title-icon')
    expect(icon).toHaveTextContent('✨')
    expect(iconCard.querySelector('[data-testid="kanban-card-title"]')?.firstElementChild).toContainElement(icon)
    expect(within(screen.getByRole('button', { name: 'Plain note' })).queryByTestId('kanban-card-title-icon')).not.toBeInTheDocument()
  })

  it('shows due dates as urgency chips and other plain values as coloured chips', () => {
    const iso = (offset: number) => {
      const day = new Date()
      day.setDate(day.getDate() + offset)
      return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
    }
    const late = makeEntry({ path: '/vault/late.md', title: 'Late', status: 'Doing', properties: { due: iso(-3), owner: 'Ada' } })
    const soon = makeEntry({ path: '/vault/soon.md', title: 'Soon', status: 'Doing', properties: { due: iso(1) } })
    renderBoard({ entries: [late, soon], allEntries: [late, soon], properties: ['due', 'owner'] })
    const lateCard = screen.getByRole('button', { name: 'Late' })
    expect(within(lateCard).getByText('3d overdue')).toHaveAttribute('data-urgency', 'overdue')
    expect(within(lateCard).getByText('Ada')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Soon' })).getByText('Due tomorrow')).toHaveAttribute('data-urgency', 'soon')
  })

  it('resolves linked card fields against the whole vault, like list rows', () => {
    const person = makeEntry({ path: '/vault/person-ada.md', filename: 'person-ada.md', title: 'Ada Lovelace', isA: 'Person' })
    const linked = makeEntry({ path: '/vault/c.md', title: 'Gamma', status: 'Doing', relationships: { owner: ['[[person-ada]]'] } })
    renderBoard({ entries: [linked], allEntries: [linked, person] })
    const chips = within(screen.getByRole('button', { name: 'Gamma' })).getByTestId('property-chips')
    expect(chips).toHaveTextContent('Ada Lovelace')
    expect(chips).not.toHaveTextContent('person-ada')
  })

  it('opens a card on click from a native, keyboard-focusable button', () => {
    const props = renderBoard()
    const alphaCard = screen.getByRole('button', { name: 'Alpha' })
    expect(alphaCard.tagName).toBe('BUTTON')
    fireEvent.click(alphaCard)
    expect(props.onOpen).toHaveBeenCalledWith(entries[0], expect.anything())
    expect(screen.getByRole('button', { name: 'No value' }).tagName).toBe('BUTTON')
  })

  it('hides board and column scrollbars without disabling scrolling', () => {
    renderBoard({ columnOrder: ['', 'Doing'] })
    const board = screen.getByTestId('kanban-board')
    expect(board).toHaveClass('kanban-scroll', 'overflow-x-auto')
    expect(screen.getAllByTestId('kanban-column').map((column) => column.dataset.kanbanColumn)).toEqual(['', 'Doing'])
  })

  it('announces the board, columns and cards in English with note counts', () => {
    const twoDoing = [...entries, makeEntry({ path: '/vault/c.md', title: 'Gamma', status: 'Doing' })]
    renderBoard({ entries: twoDoing, allEntries: twoDoing })
    expect(screen.getByTestId('kanban-board')).toHaveAccessibleName('Kanban grouped by status')
    expect(screen.getByRole('region', { name: 'Doing, 2 notes' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'No value, 1 note' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Doing' })).toHaveAttribute('aria-roledescription', 'column')
    expect(screen.getByRole('button', { name: 'Gamma' })).toHaveAttribute('aria-roledescription', 'card')
  })

  it('announces the board, columns and cards in the active locale', () => {
    renderBoard({ locale: 'it-IT' })
    expect(screen.getByTestId('kanban-board')).toHaveAccessibleName('Kanban raggruppato per status')
    expect(screen.getByRole('region', { name: 'Doing, 1 nota' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Nessun valore, 1 nota' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Doing' })).toHaveAttribute('aria-roledescription', 'colonna')
    expect(screen.getByRole('button', { name: 'Alpha' })).toHaveAttribute('aria-roledescription', 'scheda')
  })

  describe('quick filter', () => {
    const iso = (offset: number) => {
      const date = new Date()
      date.setDate(date.getDate() + offset)
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }
    const owned = [
      makeEntry({ path: '/vault/a.md', title: 'Alpha', status: 'Doing', properties: { owner: 'Ada', due: iso(-3) } }),
      makeEntry({ path: '/vault/b.md', title: 'Beta', status: 'Doing', properties: { owner: 'Bob', due: iso(2) } }),
      makeEntry({ path: '/vault/c.md', title: 'Gamma', status: 'Done', properties: { owner: 'Ada', due: iso(40) } }),
    ]
    const renderFiltered = () => renderBoard({ entries: owned, allEntries: owned, properties: ['owner', 'due'], selectedNotePath: null })
    const bar = () => screen.getByTestId('kanban-filter-bar')

    it('offers one chip per value of a shown property and narrows the cards to the chosen value', () => {
      renderFiltered()
      fireEvent.click(within(bar()).getByRole('button', { name: 'Ada' }))
      expect(screen.getByRole('button', { name: 'Alpha' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Gamma' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Beta' })).not.toBeInTheDocument()
      expect(within(bar()).getByRole('button', { name: 'Ada' })).toHaveAttribute('aria-pressed', 'true')
      expect(within(bar()).getByText('2 of 3 cards')).toBeInTheDocument()
    })

    it('narrows to overdue cards, then to cards due this week', () => {
      renderFiltered()
      fireEvent.click(within(bar()).getByRole('button', { name: 'Overdue' }))
      expect(screen.getByRole('button', { name: 'Alpha' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Beta' })).not.toBeInTheDocument()
      fireEvent.click(within(bar()).getByRole('button', { name: 'Due this week' }))
      expect(screen.getByRole('button', { name: 'Beta' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Alpha' })).not.toBeInTheDocument()
    })

    it('clears every chip at once', () => {
      renderFiltered()
      fireEvent.click(within(bar()).getByRole('button', { name: 'Ada' }))
      fireEvent.click(within(bar()).getByRole('button', { name: 'Clear filters' }))
      expect(screen.getAllByRole('button', { name: /^(Alpha|Beta|Gamma)$/ })).toHaveLength(3)
      expect(within(bar()).queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
    })

    it('shows no filter bar when no shown property has two values', () => {
      renderBoard()
      expect(screen.queryByTestId('kanban-filter-bar')).not.toBeInTheDocument()
    })
  })

  describe('with saved-View columns', () => {
    const stageIs = (value: string): ViewFile['definition']['filters'] => ({ all: [{ field: 'Stage', op: 'equals', value }] })
    const savedView = (filename: string, name: string, value: string, extra: Partial<ViewFile['definition']> = {}): ViewFile => ({
      filename, definition: { name, icon: null, color: null, sort: null, filters: stageIs(value), ...extra },
    })
    const staged = (title: string, stage: string) => makeEntry({ path: `/vault/${title}.md`, title, properties: { Stage: stage } })
    const views = [savedView('todo.yml', 'To do', 'todo'), savedView('done.yml', 'Done', 'done')]
    const col = (view: string, extra = {}) => ({ view, wipLimit: null, show: null, stamp: null, ...extra })
    const cards = [staged('a', 'todo'), staged('b', 'todo'), staged('c', 'todo'), staged('d', 'done'), staged('e', 'mystery')]

    function renderViewBoard(overrides: Partial<Parameters<typeof KanbanLayout>[0]> = {}) {
      return renderBoard({ entries: cards, allEntries: cards, columns: [col('todo.yml'), col('done.yml')], views, selectedNotePath: null, ...overrides })
    }

    it('narrows saved-View columns with the note list search', () => {
      renderViewBoard({ searchEntries: (list) => list.filter((entry) => entry.title !== 'a') })
      expect(screen.getByRole('region', { name: 'To do, 2 notes' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'a' })).not.toBeInTheDocument()
    })

    it('applies the quick filter to saved-View columns', () => {
      const withArea = [staged('a', 'todo'), staged('b', 'todo'), staged('d', 'done')].map((entry, index) => ({ ...entry, properties: { ...entry.properties, Area: index === 0 ? 'ops' : 'team' } }))
      renderViewBoard({ entries: withArea, allEntries: withArea, properties: ['Area'] })
      fireEvent.click(within(screen.getByTestId('kanban-filter-bar')).getByRole('button', { name: 'ops' }))
      expect(screen.getByRole('region', { name: 'To do, 1 note' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Done, 0 notes' })).toBeInTheDocument()
    })

    it('renders one column per View and no catch-all column', () => {
      renderViewBoard()
      const columns = screen.getAllByTestId('kanban-column')
      expect(columns.map((column) => column.dataset.kanbanColumn)).toEqual(['todo.yml', 'done.yml'])
      expect(screen.getByRole('region', { name: 'To do, 3 notes' })).toBeInTheDocument()
      expect(screen.getByTestId('kanban-board')).toHaveAccessibleName('Kanban with saved View columns')
    })

    it('follows the configured column order, not alphabetical order', () => {
      renderViewBoard({ columns: [col('done.yml'), col('todo.yml')] })
      expect(screen.getAllByTestId('kanban-column').map((column) => column.dataset.kanbanColumn)).toEqual(['done.yml', 'todo.yml'])
    })

    it('shows a WIP count against the limit and a "+N more" footer for capped columns', () => {
      renderViewBoard({ columns: [col('todo.yml', { show: 2, wipLimit: 2 })] })
      const todo = screen.getByRole('region', { name: 'To do, 3 notes' })
      expect(within(todo).getByText('3/2')).toHaveAttribute('data-over-limit', 'true')
      expect(within(todo).getByTestId('kanban-more-cards')).toHaveTextContent('+1 more')
      expect(within(todo).getAllByTestId('kanban-card').length).toBeGreaterThan(0)
      expect(within(todo).queryByText('c')).not.toBeInTheDocument()
    })

    it('keeps a column whose View is missing, labelled as such', () => {
      renderViewBoard({ columns: [col('gone.yml'), col('todo.yml')] })
      expect(screen.getByRole('region', { name: 'gone (View not found), 0 notes' })).toBeInTheDocument()
    })

    it('lets a column View that asks for archived notes show them, and hides them from the other columns', () => {
      const archivedDone = { ...staged('f', 'done'), archived: true }
      const doneView = savedView('done.yml', 'Done', 'done', { filters: { all: [{ field: 'Stage', op: 'equals', value: 'done' }, { field: 'archived', op: 'equals', value: true }] } })
      const all = [...cards, archivedDone]
      renderViewBoard({ entries: all, allEntries: all, views: [views[0], doneView] })
      expect(screen.getByRole('region', { name: 'Done, 1 note' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'To do, 3 notes' })).toBeInTheDocument()
    })

    it('shows a note in every column whose View it matches', () => {
      const both = [savedView('todo.yml', 'To do', 'todo'), savedView('any.yml', 'Everything', 'todo')]
      renderViewBoard({ entries: [cards[0]], allEntries: [cards[0]], views: both, columns: [col('todo.yml'), col('any.yml')] })
      expect(screen.getAllByRole('button', { name: 'a' })).toHaveLength(2)
    })

    describe('board scope', () => {
      const outside = staged('outside', 'done')
      const board = { filename: 'board.yml', definition: { name: 'Board', icon: null, color: null, sort: null, filters: { all: [{ field: 'Stage', op: 'contains' as const, value: 'o' }] } } }

      it('fills columns from every note a column View matches, not only the board View result', () => {
        renderViewBoard({ entries: [cards[0]], allEntries: [...cards, outside], boardView: board, columns: [col('done.yml')] })
        const done = screen.getByRole('region', { name: 'Done, 2 notes' })
        expect(within(done).getByText('outside')).toBeInTheDocument()
      })

      it('does not let the board View filter block new cards', () => {
        renderViewBoard({ entries: [], allEntries: cards, boardView: board, columns: [col('todo.yml')], onCreateCard: vi.fn() })
        expect(screen.getByRole('button', { name: 'Add card to To do' })).toBeInTheDocument()
      })
    })

    describe('new cards', () => {
      it('offers a new-card button on columns a card can be written into, not missing ones', () => {
        renderViewBoard({ columns: [col('gone.yml'), col('todo.yml'), col('done.yml')], onCreateCard: vi.fn() })
        expect(screen.getByRole('button', { name: 'Add card to To do' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Add card to Done' })).toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: /^Add card to/ })).toHaveLength(2)
      })

      it('offers nothing when the board cannot create notes', () => {
        renderViewBoard()
        expect(screen.queryByRole('button', { name: /^Add card to/ })).not.toBeInTheDocument()
      })

      it('creates a card with what the column View requires once a title is entered', () => {
        const props = renderViewBoard({ onCreateCard: vi.fn() })
        fireEvent.click(screen.getByRole('button', { name: 'Add card to Done' }))
        const input = screen.getByRole('textbox', { name: 'Card title' })
        fireEvent.change(input, { target: { value: 'Ship it' } })
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(props.onCreateCard).toHaveBeenCalledWith('Ship it', { type: 'Note', properties: { Stage: 'done' } })
        expect(screen.queryByRole('textbox', { name: 'Card title' })).not.toBeInTheDocument()
      })

      it('ignores a blank title and closes the composer on Escape', () => {
        const props = renderViewBoard({ onCreateCard: vi.fn() })
        fireEvent.click(screen.getByRole('button', { name: 'Add card to To do' }))
        const input = screen.getByRole('textbox', { name: 'Card title' })
        fireEvent.change(input, { target: { value: '   ' } })
        fireEvent.keyDown(input, { key: 'Enter' })
        expect(props.onCreateCard).not.toHaveBeenCalled()
        fireEvent.keyDown(input, { key: 'Escape' })
        expect(screen.queryByRole('textbox', { name: 'Card title' })).not.toBeInTheDocument()
      })
    })
  })
})
