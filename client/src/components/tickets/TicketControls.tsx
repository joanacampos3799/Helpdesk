import { useId } from 'react'
import { useFetcher } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  Role,
  TicketCategory,
  TicketStatus,
  ticketCategoryLabels,
  ticketStatusLabels,
} from '@helpdesk/shared'
import type { TicketDetail } from '@helpdesk/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useCurrentUser } from '@/routes/auth'
import type { TicketActionData } from '@/routes/tickets'
import { usersQuery } from '@/routes/users'

type Field = 'status' | 'category' | 'assignedToId'

/**
 * Status, category and assignee of a ticket. Each change is sent at once to
 * the page's action (`ticketAction`) and shown while it saves. Agents can
 * only take an unassigned ticket or give back their own; the admin assigns
 * anyone (the API enforces the same rule).
 */
export function TicketControls({ ticket }: { ticket: TicketDetail }) {
  const id = useId()
  const fetcher = useFetcher<TicketActionData>()
  const user = useCurrentUser()
  const isAdmin = user.role === Role.Admin
  const saving = fetcher.state !== 'idle'

  // While a change is saving, show the value being saved.
  const pending = (field: Field) => {
    const value = fetcher.formData?.get(field)
    return typeof value === 'string' ? value : undefined
  }
  const status = pending('status') ?? ticket.status
  const category = pending('category') ?? ticket.category ?? ''
  const assignedToId = pending('assignedToId') ?? ticket.assignedTo?.id ?? ''

  const change = (field: Field, value: string) =>
    fetcher.submit({ [field]: value }, { method: 'patch' })

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-status`}>Status</Label>
          <NativeSelect
            id={`${id}-status`}
            value={status}
            onChange={(event) => change('status', event.target.value)}
          >
            {Object.values(TicketStatus).map((value) => (
              <NativeSelectOption key={value} value={value}>
                {ticketStatusLabels[value]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-category`}>Category</Label>
          <NativeSelect
            id={`${id}-category`}
            value={category}
            onChange={(event) => change('category', event.target.value)}
          >
            <NativeSelectOption value="">Uncategorized</NativeSelectOption>
            {Object.values(TicketCategory).map((value) => (
              <NativeSelectOption key={value} value={value}>
                {ticketCategoryLabels[value]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {isAdmin ? (
          <AdminAssignee
            id={`${id}-assignee`}
            ticket={ticket}
            value={assignedToId}
            onChange={(value) => change('assignedToId', value)}
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm leading-none font-medium">Assignee</span>
            <div className="flex h-8 items-center gap-3 text-sm">
              {assignedToId === '' ? (
                <>
                  <span className="text-muted-foreground">Unassigned</span>
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={() => change('assignedToId', user.id)}
                  >
                    Assign to me
                  </Button>
                </>
              ) : assignedToId === user.id ? (
                <>
                  <span>You</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => change('assignedToId', '')}
                  >
                    Unassign
                  </Button>
                </>
              ) : (
                <span>{ticket.assignedTo?.name}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {fetcher.state === 'idle' && fetcher.data?.ok === false && (
        <Alert variant="destructive">
          <AlertTitle>Could not save the ticket</AlertTitle>
          <AlertDescription>{fetcher.data.error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/** The admin's assignee select: every user, or nobody. */
function AdminAssignee({
  id,
  ticket,
  value,
  onChange,
}: {
  id: string
  ticket: TicketDetail
  value: string
  onChange: (value: string) => void
}) {
  const { data } = useQuery(usersQuery)
  const users = data?.users ?? []
  // Keep the current assignee selectable while the list loads, or if they
  // are no longer listed (deleted).
  const current = ticket.assignedTo
  const missing = current && !users.some((user) => user.id === current.id)

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Assignee</Label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">Unassigned</NativeSelectOption>
        {missing && (
          <NativeSelectOption value={current.id}>
            {current.name}
          </NativeSelectOption>
        )}
        {users.map((user) => (
          <NativeSelectOption key={user.id} value={user.id}>
            {user.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}
