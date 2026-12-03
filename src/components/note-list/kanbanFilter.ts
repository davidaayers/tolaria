import type { VaultEntry } from '../../types'
import { dueUrgency, isDueProperty, propertyValue, scalarText } from './kanbanCardMeta'

export type KanbanDueFilter = 'overdue' | 'week'

/** Session-only narrowing of what a Kanban board shows. Never written to the View or layout file. */
export interface KanbanFilter {
  /** Chosen values per lowercase property name, lowercased. A card needs one of them for each property. */
  values: Record<string, string[]>
  due: KanbanDueFilter | null
}

export interface KanbanFilterValue {
  /** Lowercase, what the filter matches. */
  value: string
  /** The most common original spelling, for display. */
  label: string
  count: number
}

export interface KanbanFilterGroup {
  property: string
  values: KanbanFilterValue[]
}

export const EMPTY_KANBAN_FILTER: KanbanFilter = { values: {}, due: null }

const DUE_WEEK_DAYS = 7
const MAX_VALUES_PER_PROPERTY = 8

export function isKanbanFilterActive(filter: KanbanFilter): boolean {
  return Object.keys(filter.values).length > 0 || filter.due !== null
}

/** Whether the filter bar has anything to offer: value chips, due shortcuts, or an active filter to clear. */
export function hasKanbanFilterControls(filter: KanbanFilter, options: KanbanFilterGroup[], hasDue: boolean): boolean {
  return hasDue || options.length > 0 || isKanbanFilterActive(filter)
}

function matchesValues(entry: VaultEntry, values: KanbanFilter['values']): boolean {
  return Object.entries(values).every(([property, chosen]) => {
    const text = scalarText(propertyValue(entry, property))?.toLowerCase()
    return text !== undefined && chosen.includes(text)
  })
}

function matchesDue(entry: VaultEntry, due: KanbanDueFilter | null, properties: string[], now: Date): boolean {
  if (due === null) return true
  const name = properties.find(isDueProperty)
  const value = name ? scalarText(propertyValue(entry, name)) : null
  const urgency = value ? dueUrgency(value, now) : null
  if (!urgency) return false
  if (due === 'overdue') return urgency.tone === 'overdue'
  return urgency.tone !== 'overdue' && urgency.count <= DUE_WEEK_DAYS
}

/** `properties` are the card fields the board shows; the due shortcuts use the first due-like one. */
export function entryMatchesKanbanFilter(entry: VaultEntry, filter: KanbanFilter, properties: string[], now: Date = new Date()): boolean {
  return matchesValues(entry, filter.values) && matchesDue(entry, filter.due, properties, now)
}

/** Add the value to the property's chosen values, or remove it when already chosen. */
export function toggleKanbanFilterValue(filter: KanbanFilter, property: string, value: string): KanbanFilter {
  const key = property.toLowerCase()
  const lower = value.toLowerCase()
  const current = (Reflect.get(filter.values, key) as string[] | undefined) ?? []
  const next = current.includes(lower) ? current.filter((candidate) => candidate !== lower) : [...current, lower]
  const values = Object.fromEntries(Object.entries(filter.values).filter(([name]) => name !== key))
  return { ...filter, values: next.length > 0 ? { ...values, [key]: next } : values }
}

function tally(entries: VaultEntry[], property: string): KanbanFilterValue[] {
  const spellings = new Map<string, Map<string, number>>()
  for (const entry of entries) {
    const text = scalarText(propertyValue(entry, property))
    if (!text) continue
    const forms = spellings.get(text.toLowerCase()) ?? new Map<string, number>()
    forms.set(text, (forms.get(text) ?? 0) + 1)
    spellings.set(text.toLowerCase(), forms)
  }
  return [...spellings].map(([value, forms]) => ({
    value,
    label: [...forms].sort((left, right) => right[1] - left[1])[0][0],
    count: [...forms.values()].reduce((sum, count) => sum + count, 0),
  }))
}

/** The values worth offering as chips: shown, non-date properties with at least two distinct values. */
export function kanbanFilterOptions(entries: VaultEntry[], properties: string[]): KanbanFilterGroup[] {
  return properties
    .filter((property) => !isDueProperty(property))
    .map((property) => ({
      property: property.toLowerCase(),
      values: tally(entries, property)
        .sort((left, right) => right.count - left.count || left.value.localeCompare(right.value))
        .slice(0, MAX_VALUES_PER_PROPERTY),
    }))
    .filter((group) => group.values.length >= 2)
}
