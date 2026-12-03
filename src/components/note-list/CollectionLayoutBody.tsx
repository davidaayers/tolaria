import type { MouseEvent, ReactNode } from 'react'
import { COLLECTION_PRESENTATION_KANBAN, COLLECTION_PRESENTATION_LIST } from '../../collections/collectionTypes'
import { type CollectionLayoutRendererProps, getCollectionLayout } from '../../collections/layoutRegistry'
import { type AppLocale, translate } from '../../lib/i18n'
import type { ViewColumnMovePlan } from '../../collections/kanbanViewColumnMove'
import type { VaultEntry, ViewFile } from '../../types'
import { Button } from '@/components/ui/button'
import { calendarBindings } from './calendar/calendarBindings'
import { isWritableGroupKey } from './collectionLayoutConfig'
import type { InitialNoteProperties } from './noteListCreate'
import type { CollectionLayoutState } from './useCollectionLayout'

/** Writes one frontmatter property; resolves once the write settled. */
export type WriteNoteProperty = (entry: VaultEntry, property: string, value: string | null) => unknown

interface CollectionLayoutBodyProps {
  layout: CollectionLayoutState
  listContent: ReactNode
  entries: VaultEntry[]
  allEntries: VaultEntry[]
  locale: AppLocale
  typeEntryMap: Record<string, VaultEntry>
  displayPropsOverride?: string[] | null
  selectedNotePath?: string | null
  onOpen: (entry: VaultEntry, event: MouseEvent) => void
  onMove: WriteNoteProperty
  views?: ViewFile[]
  boardView?: ViewFile | null
  onApplyMove?: (entry: VaultEntry, plan: ViewColumnMovePlan) => Promise<void>
  onCreateCard?: CollectionLayoutRendererProps['onCreateCard']
  /** Creates a note in this list with these frontmatter properties, e.g. a calendar day. */
  onCreate?: (properties: InitialNoteProperties) => void
  /** Applies the note list search to notes the layout draws from `allEntries`. */
  searchEntries?: CollectionLayoutRendererProps['searchEntries']
}

function MissingGroupProperty({ property, locale, onUseList }: { property: string; locale: AppLocale; onUseList: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 p-6 text-sm text-muted-foreground" data-testid="kanban-missing-property">
      <p className="m-0 max-w-md">{translate(locale, 'layout.noPropertyValues', { property })}</p>
      <Button type="button" variant="outline" size="sm" onClick={onUseList}>{translate(locale, 'layout.useList')}</Button>
    </div>
  )
}

export function CollectionLayoutBody(props: CollectionLayoutBodyProps) {
  const { layout, locale } = props
  const renderer = getCollectionLayout(layout.layout)
  const driveByViews = layout.layout === COLLECTION_PRESENTATION_KANBAN && layout.columns.length > 0
  const missingProperty = driveByViews ? undefined : renderer.requiredProperties({
    groupBy: layout.groupBy,
    dateProperty: layout.dateProperty,
    endDateProperty: layout.calendar.endDateProperty,
  }).find((property) => !layout.groups.includes(property))
  const rendered = rendererProps(props)
  if (missingProperty === undefined) return renderer.render(rendered)
  if (renderer.renderMissing) return renderer.renderMissing(rendered, missingProperty)
  return <MissingGroupProperty property={missingProperty} locale={locale} onUseList={() => layout.changeLayout(COLLECTION_PRESENTATION_LIST)} />
}

function rendererProps(props: CollectionLayoutBodyProps): CollectionLayoutRendererProps {
  const { layout, listContent, locale, onOpen, onMove } = props
  return {
    listContent,
    calendar: calendarBindings({ layout, write: onMove, create: props.onCreate }),
    entries: props.entries,
    allEntries: props.allEntries,
    groupBy: layout.groupBy,
    properties: layout.properties,
    columnOrder: layout.columnOrder,
    onColumnOrderChange: layout.changeColumnOrder,
    columns: layout.columns,
    onColumnsChange: layout.changeColumns,
    views: props.views,
    boardView: props.boardView,
    onApplyMove: props.onApplyMove,
    onCreateCard: props.onCreateCard,
    searchEntries: props.searchEntries,
    locale,
    typeEntryMap: props.typeEntryMap,
    displayPropsOverride: props.displayPropsOverride,
    selectedNotePath: props.selectedNotePath,
    onOpen: (entry, event) => {
      layout.panel.reopen()
      onOpen(entry, event)
    },
    onMove: (entry, value) => {
      if (isWritableGroupKey(layout.groupBy, layout.groups)) onMove(entry, layout.groupBy, value)
    },
  }
}
