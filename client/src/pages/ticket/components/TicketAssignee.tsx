import { useId } from 'react'
import { useFetcher } from 'react-router'
import { useSuspenseQuery } from '@tanstack/react-query'
import { AI_AGENT_ID, Role } from '@helpdesk/shared'
import type { TicketDetail } from '@helpdesk/shared'
import { Button } from '@/ui/button'
import { Label } from '@/ui/label'
import { NativeSelect, NativeSelectOption } from '@/ui/native-select'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import type { TicketActionData } from '@/pages/ticket/ticket'
import { TicketSaveError } from '@/pages/ticket/components/TicketSaveError'
import { usersQuery } from '@/pages/users/queries/users'

/**
 * "Assigned to" for a ticket. A change is sent at once to the page's action
 * (`ticketAction`) and shown while it saves. Agents can only take an
 * unassigned ticket (or one the AI agent holds) or give back their own; the
 * admin assigns any agent but the AI (the API enforces the same rules).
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
    <div className="flex flex-col gap-2">
      {user.role === Role.Admin ? (
        <>
          <Label htmlFor={id}>Assigned to</Label>
          <AdminAssignee
            id={id}
            ticket={ticket}
            value={assignedToId}
            onChange={assign}
          />
        </>
      ) : (
        <>
          <span className="text-sm leading-none font-medium">Assigned to</span>
          <div className="flex min-h-8 items-center justify-between gap-3 text-sm">
            {assignedToId === '' || assignedToId === AI_AGENT_ID ? (
              // A ticket the AI agent holds can be taken like an unassigned one.
              <>
                <span
                  className={
                    assignedToId === '' ? 'text-muted-foreground' : undefined
                  }
                >
                  {assignedToId === '' ? 'Unassigned' : ticket.assignedTo?.name}
                </span>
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
        </>
      )}

      <TicketSaveError fetcher={fetcher} />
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
  // Only agents handle tickets (the API refuses the admin as assignee, and
  // the AI agent, which only the auto-resolve flow assigns).
  const agents = users.filter(
    (user) => user.role !== Role.Admin && user.id !== AI_AGENT_ID,
  )
  // Keep the current assignee selectable if they are no longer an option
  // (deleted, or assigned before only agents could be).
  const current = ticket.assignedTo
  const missing = current && !agents.some((user) => user.id === current.id)

  return (
    <NativeSelect
      id={id}
      className="w-full"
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
  )
}
