import { useId } from 'react'
import { useFetcher } from 'react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { Role } from '@helpdesk/shared'
import type { TicketDetail } from '@helpdesk/shared'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Label } from '@/ui/label'
import { NativeSelect, NativeSelectOption } from '@/ui/native-select'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import type { TicketActionData } from '@/pages/ticket/ticket'
import { usersQuery } from '@/pages/users/queries/users'

/**
 * "Assigned to" for a ticket. A change is sent at once to the page's action
 * (`ticketAction`) and shown while it saves. Agents can only take an
 * unassigned ticket or give back their own; the admin assigns any agent (the API
 * enforces the same rules).
 */
export function TicketAssignee({ ticket }: { ticket: TicketDetail }) {
  const id = useId()
  const fetcher = useFetcher<TicketActionData>()
  const user = useCurrentUser()
  const saving = fetcher.state !== 'idle'

  // While a change is saving, show the value being saved.
  const pending = fetcher.formData?.get('assignedToId')
  const assignedToId =
    typeof pending === 'string' ? pending : (ticket.assignedTo?.id ?? '')

  const assign = (value: string) =>
    fetcher.submit({ assignedToId: value }, { method: 'patch' })

  return (
    <div className="flex flex-col items-end gap-2">
      {user.role === Role.Admin ? (
        <AdminAssignee
          id={id}
          ticket={ticket}
          value={assignedToId}
          onChange={assign}
        />
      ) : (
        <div className="flex h-8 items-center gap-3 text-sm">
          <span className="font-medium">Assigned to</span>
          {assignedToId === '' ? (
            <>
              <span className="text-muted-foreground">Unassigned</span>
              <Button
                size="sm"
                disabled={saving}
                onClick={() => assign(user.id)}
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
                onClick={() => assign('')}
              >
                Unassign
              </Button>
            </>
          ) : (
            <span>{ticket.assignedTo?.name}</span>
          )}
        </div>
      )}

      {fetcher.state === 'idle' && fetcher.data?.ok === false && (
        <Alert variant="destructive">
          <AlertTitle>Could not save the ticket</AlertTitle>
          <AlertDescription>{fetcher.data.error}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}

/**
 * The admin's assignee select: every agent, or nobody. The users are in the
 * cache already (ticketLoader loads them for the admin).
 */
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
  const {
    data: { users },
  } = useSuspenseQuery(usersQuery)
  // Only agents handle tickets (the API refuses the admin as assignee).
  const agents = users.filter((user) => user.role !== Role.Admin)
  // Keep the current assignee selectable if they are no longer an option
  // (deleted, or assigned before only agents could be).
  const current = ticket.assignedTo
  const missing = current && !agents.some((user) => user.id === current.id)

  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id}>Assigned to</Label>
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
        {agents.map((user) => (
          <NativeSelectOption key={user.id} value={user.id}>
            {user.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}
