---
type: ADR
id: "0304"
title: "Calendar collection layout (ported from upstream ADR 0303)"
status: active
date: 2026-12-02
Platform: desktop
---

## Context

ADR 0301 registered List and Kanban as collection layouts, ADR 0302 gave non-list layouts the whole workspace with a slide-in editor panel, and ADR 0303 (this fork) let a saved View's Kanban take its columns from other saved Views. Upstream added a Calendar layout (its own ADR 0303, TOL-381) that places notes on the days of a date property. This fork ported it; upstream's ADR number collides with the fork's 0303, so this record carries the next free number.

## Decision

- **Calendar is registered like Kanban.** Label key `layout.calendar`, Phosphor `CalendarBlank`, header control `dateProperty`, and `requiredProperties` = the date property and the end-date property when set (the read-only `$created` / `$modified` sources are never required). A registration may provide `renderMissing` to replace the generic "no notes have this property" state.
- **Calendar gets its own binding object.** `CollectionLayoutRendererProps` now extends `CollectionLayoutSharedProps` (entries, card properties, locale, type map, selected note, `onOpen`) and adds `calendar: CalendarLayoutBindings`. Kanban keeps the flat props it already had, including the fork's View-driven columns; the per-layout `kanban` binding split from upstream was not ported.
- **Settings persist next to the Kanban ones.** `type: calendar` with `dateProperty`, `endDateProperty`, `view` (`month` | `week` | `quarter` | `year`), `showWeekends`, `showIcons` and `properties`, in `views/*.yml` (`presentation:`) or `layouts/*.yml`. A View that leaves Kanban keeps its board under `presentation.kanbanConfig`, and the calendar keys stay while another layout shows. The Rust side stores `presentation` as opaque YAML/JSON, so no backend change was needed.
- **Reschedules and new notes are ordinary frontmatter.** Drops write the date property through the existing frontmatter handler; a day's `+` creates a note through the list's own create path (`createNoteForSelection`) with `ImmediateCreateOptions.properties` prefilled.
- **Date labels.** The fork's `friendly` date format is English-only and full-month, unlike upstream's compact, localized format (TOL-412, not ported). The calendar localizes day labels itself (`formatDayForDisplay`); other formats use the app-wide formatter.
- **Command palette.** `show-collection-as-list|kanban|calendar` dispatch `SET_COLLECTION_LAYOUT_EVENT`, handled in `useCollectionLayout`.

## Consequences

- Upstream's Graph layout, compact date formats, per-layout Kanban bindings and Kanban column collapse/hide are not part of this port.
- Calendar tests copied from upstream were adjusted where the fork's date format or Kanban group-by label differs.
- Re-syncing with upstream later means reconciling `layoutRegistry.tsx`, `collectionTypes.ts`, `collectionLayoutConfig.ts` and `useCollectionLayout.ts` with upstream's versions.
