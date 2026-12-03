import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeEntry, renderNoteList } from '../../test-utils/noteListTestUtils'
import type { ViewFile } from '../../types'

const columnView = (filename: string, name: string, stage: string): ViewFile => ({
  filename,
  definition: { name, icon: null, color: null, sort: null, filters: { all: [{ field: 'Stage', op: 'equals', value: stage }] } },
})

const board: ViewFile = {
  filename: 'board.yml',
  definition: {
    name: 'Board',
    icon: null,
    color: null,
    sort: null,
    filters: { all: [{ field: 'Stage', op: 'is_not_empty' }] },
    presentation: { type: 'kanban', columns: [{ view: 'todo.yml' }, { view: 'done.yml' }] },
  },
}

const staged = (title: string, stage: string) => makeEntry({ path: `/vault/${title}.md`, title, properties: { Stage: stage } })

describe('NoteList search on a Kanban board with saved-View columns', () => {
  it('narrows the cards in every column to the notes matching the search', async () => {
    renderNoteList({
      entries: [staged('Plan launch', 'todo'), staged('Write docs', 'todo'), staged('Ship launch', 'done')],
      selection: { kind: 'view', filename: board.filename },
      views: [board, columnView('todo.yml', 'To do', 'todo'), columnView('done.yml', 'Done', 'done')],
    })
    expect(await screen.findByRole('region', { name: 'To do, 2 notes' })).toBeInTheDocument()

    fireEvent.click(screen.getByTitle('Search notes'))
    fireEvent.change(screen.getByPlaceholderText('Search notes...'), { target: { value: 'launch' } })

    await waitFor(() => expect(screen.getByRole('region', { name: 'To do, 1 note' })).toBeInTheDocument())
    expect(screen.getByRole('region', { name: 'Done, 1 note' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Write docs' })).not.toBeInTheDocument()
  })
})
