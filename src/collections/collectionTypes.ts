import type { FilterGroup, SidebarSelection, VaultEntry, ViewFile } from '../types'

export const COLLECTION_PRESENTATION_LIST = 'list'
export const COLLECTION_PRESENTATION_KANBAN = 'kanban'
export const COLLECTION_PRESENTATION_CALENDAR = 'calendar'

export type CollectionPresentationType =
  | typeof COLLECTION_PRESENTATION_LIST
  | typeof COLLECTION_PRESENTATION_KANBAN
  | typeof COLLECTION_PRESENTATION_CALENDAR

export type CalendarViewMode = 'month' | 'week' | 'quarter' | 'year'

/** Command-palette event that switches the current list to the layout named in `detail`. */
export const SET_COLLECTION_LAYOUT_EVENT = 'laputa:set-collection-layout'

export interface ListCollectionPresentationConfig {
  type: typeof COLLECTION_PRESENTATION_LIST
  sort: string | null
  properties: string[]
}

export const KANBAN_COLUMN_COLORS = ['blue', 'green', 'orange', 'purple', 'teal', 'pink', 'yellow', 'red', 'gray'] as const
export type KanbanColumnColor = typeof KANBAN_COLUMN_COLORS[number]

/** One Kanban column driven by a saved View (ADR-0303). */
export interface KanbanColumnConfig {
  /** Filename of the saved View this column shows, for example `tasks-backlog.yml`. */
  view: string
  /** Work-in-progress limit; warns, never blocks. */
  wipLimit: number | null
  /** Cards shown before the "+N more" footer. */
  show: number | null
  /** Property stamped with today's date when a card enters the column. */
  stamp: string | null
}

export interface KanbanCollectionPresentationConfig {
  type: typeof COLLECTION_PRESENTATION_KANBAN
  groupBy: string | null
  properties: string[]
  columnOrder: string[]
  /** When non-empty, columns come from these saved Views and `groupBy` is ignored. */
  columns: KanbanColumnConfig[]
}

/** The calendar-only settings a list keeps, even while it shows another layout. */
export interface CalendarSettings {
  /** Property that places a note on a day; null picks the best date property the list has. */
  dateProperty: string | null
  /** Optional property that ends a multi-day range. */
  endDateProperty: string | null
  view: CalendarViewMode
  showWeekends: boolean
  showIcons: boolean
}

export interface CalendarCollectionPresentationConfig extends CalendarSettings {
  type: typeof COLLECTION_PRESENTATION_CALENDAR
  properties: string[]
}

export type CollectionPresentationConfig =
  | ListCollectionPresentationConfig
  | KanbanCollectionPresentationConfig
  | CalendarCollectionPresentationConfig

export type CollectionOrigin = 'builtin' | 'type' | 'folder' | 'saved-view' | 'neighborhood'

export interface CollectionDefinition {
  id: string
  label: string
  origin: CollectionOrigin
  selection: SidebarSelection
  presentation: CollectionPresentationConfig
  filter?: FilterGroup
  entry?: VaultEntry
  view?: ViewFile
}
