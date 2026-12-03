import { Button } from '@/components/ui/button'
import { type AppLocale, translate } from '../../lib/i18n'
import {
  EMPTY_KANBAN_FILTER,
  isKanbanFilterActive,
  type KanbanDueFilter,
  type KanbanFilter,
  type KanbanFilterGroup,
  toggleKanbanFilterValue,
} from './kanbanFilter'

interface KanbanFilterBarProps {
  filter: KanbanFilter
  options: KanbanFilterGroup[]
  /** Whether a due-date property is shown, which enables the due shortcuts. */
  hasDue: boolean
  /** Cards on the board, and how many pass the filter. */
  total: number
  shown: number
  locale: AppLocale
  onChange: (filter: KanbanFilter) => void
}

function Chip({ label, pressed, onClick }: { label: string; pressed: boolean; onClick: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? 'secondary' : 'outline'}
      aria-pressed={pressed}
      className="h-6 rounded-full px-2.5 text-xs font-normal"
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

function chosen(filter: KanbanFilter, property: string): string[] {
  return (Reflect.get(filter.values, property) as string[] | undefined) ?? []
}

/** Session-only chips above a Kanban board: due shortcuts and the common values of the shown properties. */
export function KanbanFilterBar({ filter, options, hasDue, total, shown, locale, onChange }: KanbanFilterBarProps) {
  const t = (key: Parameters<typeof translate>[1], values?: Parameters<typeof translate>[2]) => translate(locale, key, values)
  const toggleDue = (due: KanbanDueFilter) => onChange({ ...filter, due: filter.due === due ? null : due })
  const filtering = isKanbanFilterActive(filter)
  return (
    <div
      data-testid="kanban-filter-bar"
      role="group"
      aria-label={t('layout.filter.label')}
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-3 py-2"
    >
      {hasDue && (
        <div className="flex items-center gap-1.5">
          <Chip label={t('layout.filter.overdue')} pressed={filter.due === 'overdue'} onClick={() => toggleDue('overdue')} />
          <Chip label={t('layout.filter.dueWeek')} pressed={filter.due === 'week'} onClick={() => toggleDue('week')} />
        </div>
      )}
      {options.map((group) => (
        <div key={group.property} className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">{group.property}</span>
          {group.values.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              pressed={chosen(filter, group.property).includes(option.value)}
              onClick={() => onChange(toggleKanbanFilterValue(filter, group.property, option.value))}
            />
          ))}
        </div>
      ))}
      {filtering && (
        <>
          <span className="text-xs text-muted-foreground">{t('layout.filter.count', { shown, total })}</span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => onChange(EMPTY_KANBAN_FILTER)}>
            {t('layout.filter.clear')}
          </Button>
        </>
      )}
    </div>
  )
}
