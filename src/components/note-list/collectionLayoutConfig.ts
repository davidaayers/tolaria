import { invoke } from '@tauri-apps/api/core'
import { collectionLayoutKey } from '../../collections/collectionLayoutKey'
import {
  type CalendarSettings,
  COLLECTION_PRESENTATION_CALENDAR,
  COLLECTION_PRESENTATION_KANBAN,
  COLLECTION_PRESENTATION_LIST,
  type CollectionPresentationConfig,
  type CollectionPresentationType,
  type KanbanColumnConfig,
} from '../../collections/collectionTypes'
import {
  calendarSettingsFrom,
  DEFAULT_CALENDAR_SETTINGS,
  hasCalendarSettings,
  kanbanColumns,
} from '../../collections/presentationConfig'
import type { SidebarSelection, VaultEntry, ViewDefinition, ViewFile } from '../../types'

export interface LayoutSettings {
  layout: CollectionPresentationType
  groupBy: string
  properties: string[]
  columnOrder: string[]
  /** Saved-View columns; when non-empty they replace group-by columns. */
  columns: KanbanColumnConfig[]
  /** Kept even while another layout shows, so switching back restores the calendar. */
  calendar: CalendarSettings
}

export interface LayoutPersistenceTarget {
  selection: SidebarSelection
  views?: ViewFile[]
  vaultPath?: string
  presentation: CollectionPresentationConfig
  onUpdateViewDefinition?: (filename: string, patch: Partial<ViewDefinition>, rootPath?: string) => void
}

type StoredKanbanConfig = { groupBy: string | null; properties: string[]; columnOrder: string[]; columns?: unknown }
type ViewPresentation = NonNullable<ViewDefinition['presentation']> & { kanbanConfig?: StoredKanbanConfig }

const DEFAULT_GROUP_BY = 'status'

export function viewFor(target: LayoutPersistenceTarget): ViewFile | undefined {
  const { selection, views } = target
  if (selection.kind !== 'view' || !views) return undefined
  return views.find((view) => view.filename === selection.filename && (view.rootPath ?? '') === (selection.rootPath ?? ''))
}

function storedKanbanConfig(existing: ViewPresentation): StoredKanbanConfig {
  return {
    groupBy: existing.groupBy ?? null,
    properties: existing.properties ?? [],
    columnOrder: existing.columnOrder ?? [],
    ...(existing.columns === undefined ? {} : { columns: existing.columns }),
  }
}

function mergedViewPresentation(existing: ViewPresentation | undefined, next: ViewDefinition['presentation']): ViewPresentation {
  const merged = { ...existing, ...next } as ViewPresentation
  if (next?.type !== COLLECTION_PRESENTATION_KANBAN && existing?.type === COLLECTION_PRESENTATION_KANBAN) {
    merged.kanbanConfig = storedKanbanConfig(existing)
  } else if (next?.type === COLLECTION_PRESENTATION_KANBAN) {
    delete merged.kanbanConfig
  }
  return merged
}

function saveViewPresentation(target: LayoutPersistenceTarget, view: ViewFile, presentation: ViewDefinition['presentation']) {
  const existing = view.definition.presentation as ViewPresentation | undefined
  const rootPath = target.selection.kind === 'view' ? target.selection.rootPath : undefined
  target.onUpdateViewDefinition?.(view.filename, { presentation: mergedViewPresentation(existing, presentation) }, rootPath)
}

export function configVaultPath(target: Pick<LayoutPersistenceTarget, 'selection' | 'vaultPath'>): string | undefined {
  const { selection } = target
  if (selection.kind === 'view' || selection.kind === 'folder') return selection.rootPath ?? target.vaultPath
  return target.vaultPath
}

export function canUseVaultLayoutFile(selection: SidebarSelection): boolean {
  return selection.kind !== 'view' && selection.kind !== 'entity'
}

function saveVaultLayoutFile(target: LayoutPersistenceTarget, settings: LayoutSettings) {
  const vaultPath = configVaultPath(target)
  if (!vaultPath || !canUseVaultLayoutFile(target.selection)) return
  void invoke('save_collection_layout_cmd', {
    vaultPath,
    collection: collectionLayoutKey(target.selection),
    presentation: {
      type: settings.layout,
      groupBy: settings.groupBy,
      columnOrder: settings.columnOrder,
      properties: settings.properties,
      ...storedCalendarSettings(settings),
    },
  }).catch(() => undefined)
}

/** Calendar settings are only written once the list has used or configured a calendar. */
function storedCalendarSettings(settings: LayoutSettings): Partial<CalendarSettings> {
  const untouched = JSON.stringify(settings.calendar) === JSON.stringify(DEFAULT_CALENDAR_SETTINGS)
  if (settings.layout !== COLLECTION_PRESENTATION_CALENDAR && untouched) return {}
  return { ...settings.calendar }
}

/** Writes only the limits a column sets, so saved YAML stays free of nulls. */
function serializeColumns(columns: KanbanColumnConfig[]) {
  return columns.map(({ view, show, wipLimit, stamp }) => ({
    view,
    ...(show === null ? {} : { show }),
    ...(wipLimit === null ? {} : { wipLimit }),
    ...(stamp === null ? {} : { stamp }),
  }))
}

function viewPresentationFor(view: ViewFile, settings: LayoutSettings): ViewDefinition['presentation'] {
  if (settings.layout === COLLECTION_PRESENTATION_KANBAN) {
    const { groupBy, properties, columnOrder, columns } = settings
    const base = { type: COLLECTION_PRESENTATION_KANBAN, groupBy, properties, columnOrder } as const
    return columns.length > 0 ? { ...base, columns: serializeColumns(columns) } : base
  }
  if (settings.layout === COLLECTION_PRESENTATION_CALENDAR) {
    return { type: COLLECTION_PRESENTATION_CALENDAR, ...settings.calendar, properties: settings.properties }
  }
  return { type: COLLECTION_PRESENTATION_LIST, sort: view.definition.sort, properties: view.definition.listPropertiesDisplay }
}

/** Writes layout settings to the file that owns the collection: the View YAML, or the vault `layouts/` file. */
export function persistLayoutSettings(target: LayoutPersistenceTarget, settings: LayoutSettings) {
  const view = viewFor(target)
  if (view) saveViewPresentation(target, view, viewPresentationFor(view, settings))
  else saveVaultLayoutFile(target, settings)
}

function isConfigRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

const LAYOUT_TYPES: readonly unknown[] = [COLLECTION_PRESENTATION_LIST, COLLECTION_PRESENTATION_KANBAN, COLLECTION_PRESENTATION_CALENDAR]

function isLayoutType(value: unknown): value is CollectionPresentationType {
  return LAYOUT_TYPES.includes(value)
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export function readStoredLayout(value: unknown): LayoutSettings | undefined {
  if (!isConfigRecord(value) || !isLayoutType(value.type)) return undefined
  return {
    layout: value.type,
    groupBy: typeof value.groupBy === 'string' ? value.groupBy : DEFAULT_GROUP_BY,
    properties: stringArray(value.properties),
    columnOrder: stringArray(value.columnOrder),
    columns: kanbanColumns(value.columns),
    calendar: calendarSettingsFrom(value),
  }
}

function viewKanbanConfig(presentation: ViewPresentation | undefined): StoredKanbanConfig | undefined {
  if (presentation?.type === COLLECTION_PRESENTATION_KANBAN) return storedKanbanConfig(presentation)
  return presentation?.kanbanConfig
}

/** Card fields: a calendar View keeps its own at the top level, every other layout uses the Kanban ones. */
function viewCardProperties(presentation: ViewPresentation | undefined, kanban: StoredKanbanConfig | undefined): string[] {
  if (presentation?.type === COLLECTION_PRESENTATION_CALENDAR) return stringArray(presentation.properties)
  return kanban?.properties ?? []
}

export function persistedViewLayout(target: LayoutPersistenceTarget): LayoutSettings | undefined {
  const presentation = viewFor(target)?.definition.presentation as ViewPresentation | undefined
  const config = viewKanbanConfig(presentation)
  const record: Record<string, unknown> = { ...presentation }
  if (!config && !hasCalendarSettings(record)) return undefined
  return {
    layout: target.presentation.type,
    groupBy: config?.groupBy ?? DEFAULT_GROUP_BY,
    properties: viewCardProperties(presentation, config),
    columnOrder: config?.columnOrder ?? [],
    columns: kanbanColumns(config?.columns),
    calendar: calendarSettingsFrom(record),
  }
}

function presentationLayout(presentation: CollectionPresentationConfig): LayoutSettings {
  const base: LayoutSettings = {
    layout: presentation.type,
    groupBy: DEFAULT_GROUP_BY,
    properties: [],
    columnOrder: [],
    columns: [],
    calendar: DEFAULT_CALENDAR_SETTINGS,
  }
  if (presentation.type === COLLECTION_PRESENTATION_CALENDAR) {
    return { ...base, properties: presentation.properties, calendar: calendarSettingsFrom({ ...presentation }) }
  }
  if (presentation.type !== COLLECTION_PRESENTATION_KANBAN) return base
  return {
    ...base,
    groupBy: presentation.groupBy ?? DEFAULT_GROUP_BY,
    properties: presentation.properties,
    columnOrder: presentation.columnOrder,
    columns: presentation.columns,
  }
}

export function effectiveLayout(presentation: CollectionPresentationConfig, saved: LayoutSettings | undefined): LayoutSettings {
  const fallback = presentationLayout(presentation)
  if (!saved) return fallback
  return { ...saved, groupBy: saved.groupBy || fallback.groupBy }
}

function isScalarProperty(value: unknown) {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value)
}

function addEntryKeys(keys: Set<string>, entry: VaultEntry, accept: (value: unknown) => boolean) {
  if (entry.status) keys.add('status')
  Object.entries(entry.properties).forEach(([key, value]) => {
    if (key.trim() && accept(value)) keys.add(key)
  })
}

export function availableGroupProperties(entries: VaultEntry[]): string[] {
  const keys = new Set<string>()
  for (const entry of entries) addEntryKeys(keys, entry, isScalarProperty)
  return [...keys]
}

export function availableCardProperties(entries: VaultEntry[], configured: string[]): string[] {
  const keys = new Set(configured)
  for (const entry of entries) addEntryKeys(keys, entry, () => true)
  return [...keys].sort((left, right) => left.localeCompare(right))
}

/** Property names a Kanban drop may write: letters, digits, `_`, spaces, `.` and `-`, starting with a letter, digit or `_`. */
const WRITABLE_GROUP_KEY = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u

/**
 * Kanban drops write the group-by key into note frontmatter. The key comes from layout YAML, so it is only
 * writable when it matches a plain property-name grammar and the board's notes already carry it.
 */
export function isWritableGroupKey(key: string, groups: readonly string[]): boolean {
  if (key.trim() !== key || !WRITABLE_GROUP_KEY.test(key)) return false
  return groups.includes(key)
}
