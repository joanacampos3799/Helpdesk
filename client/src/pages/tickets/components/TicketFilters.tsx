import { useEffect, useId, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import {
  AGENT_TICKET_STATUSES,
  AssigneeFilter,
  TicketCategory,
  UNCATEGORIZED,
  ticketCategoryLabels,
  ticketStatusLabels,
} from '@helpdesk/shared'
import type {
  AgentTicketStatus,
  TicketAssignee,
  TicketListQuery,
} from '@helpdesk/shared'
import { Input } from '@/ui/input'
import { Label } from '@/ui/label'
import { NativeSelect, NativeSelectOption } from '@/ui/native-select'

export type TicketFilterValues = Pick<
  TicketListQuery,
  'status' | 'category' | 'assignee' | 'q'
>

/** How long typing must pause before the search runs. */
export const SEARCH_DELAY_MS = 300

/**
 * Status, category and assignee filters and a search box. Each change is
 * reported with `onChange` (an empty value means "any"); the page keeps them
 * in the URL. `users` adds every user to the assignee filter (admin only).
 */
export function TicketFilters({
  values,
  onChange,
  users,
}: {
  values: TicketFilterValues
  onChange: (changes: Partial<TicketFilterValues>) => void
  users?: TicketAssignee[]
}) {
  const id = useId()
  const assigneeKnown =
    !values.assignee ||
    values.assignee === AssigneeFilter.Me ||
    values.assignee === AssigneeFilter.Unassigned ||
    users?.some((user) => user.id === values.assignee)

  return (
    <div className="flex flex-wrap items-end gap-3">
      <SearchBox
        value={values.q ?? ''}
        onSearch={(q) => onChange({ q: q || undefined })}
      />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-status`}>Status</Label>
        <NativeSelect
          id={`${id}-status`}
          value={values.status ?? ''}
          onChange={(event) =>
            onChange({
              status: (event.target.value || undefined) as
                AgentTicketStatus | undefined,
            })
          }
        >
          <NativeSelectOption value="">Any status</NativeSelectOption>
          {AGENT_TICKET_STATUSES.map((status) => (
            <NativeSelectOption key={status} value={status}>
              {ticketStatusLabels[status]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-category`}>Category</Label>
        <NativeSelect
          id={`${id}-category`}
          value={values.category ?? ''}
          onChange={(event) =>
            onChange({
              category: (event.target.value || undefined) as
                TicketFilterValues['category'] | undefined,
            })
          }
        >
          <NativeSelectOption value="">Any category</NativeSelectOption>
          {Object.values(TicketCategory).map((category) => (
            <NativeSelectOption key={category} value={category}>
              {ticketCategoryLabels[category]}
            </NativeSelectOption>
          ))}
          <NativeSelectOption value={UNCATEGORIZED}>
            Uncategorized
          </NativeSelectOption>
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-assignee`}>Assignee</Label>
        <NativeSelect
          id={`${id}-assignee`}
          value={values.assignee ?? ''}
          onChange={(event) =>
            onChange({ assignee: event.target.value || undefined })
          }
        >
          <NativeSelectOption value="">Anyone</NativeSelectOption>
          <NativeSelectOption value={AssigneeFilter.Me}>Me</NativeSelectOption>
          <NativeSelectOption value={AssigneeFilter.Unassigned}>
            Unassigned
          </NativeSelectOption>
          {users?.map((user) => (
            <NativeSelectOption key={user.id} value={user.id}>
              {user.name}
            </NativeSelectOption>
          ))}
          {/* A user id from a shared link, not in the list (yet). */}
          {!assigneeKnown && (
            <NativeSelectOption value={values.assignee}>
              Selected user
            </NativeSelectOption>
          )}
        </NativeSelect>
      </div>
    </div>
  )
}

/** Search input that reports its text once typing pauses. */
function SearchBox({
  value,
  onSearch,
}: {
  value: string
  onSearch: (q: string) => void
}) {
  const id = useId()
  const [text, setText] = useState(value)
  // Follow the URL when it changes from outside (back button, links).
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (value !== text.trim()) setText(value)
  }

  useEffect(() => {
    const q = text.trim()
    if (q === value) return
    const timer = setTimeout(() => onSearch(q), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, value, onSearch])

  return (
    <div className="flex min-w-56 flex-1 flex-col gap-1.5">
      <Label htmlFor={id}>Search</Label>
      <div className="relative">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={id}
          type="search"
          placeholder="Subject or student email"
          className="pl-8"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
    </div>
  )
}
