import {
  AGENT_TICKET_STATUSES,
  TicketCategory,
  ticketStatusLabels,
} from '@helpdesk/shared'
import type { AgentTicketStatus, TicketDetail } from '@helpdesk/shared'
import { categoryLabel } from '@/helpers/format'
import { TicketAssignee } from '@/pages/ticket/components/TicketAssignee'
import { TicketFieldSelect } from '@/pages/ticket/components/TicketFieldSelect'
import { Card, CardContent } from '@/ui/card'

// Agents set only these; New and Processing are the AI's (the API never
// returns a ticket in one).
const statusOptions = AGENT_TICKET_STATUSES.map((value: AgentTicketStatus) => ({
  value,
  label: ticketStatusLabels[value],
}))

// '' clears the category (ticketAction sends it as null). Labels come from
// categoryLabel(), so "Uncategorized" matches the ticket list.
const categoryOptions = [
  { value: '', label: categoryLabel(null) },
  ...Object.values(TicketCategory).map((value) => ({
    value,
    label: categoryLabel(value),
  })),
]

/**
 * "Ticket properties": status, category and assignee, each saved as soon as
 * it changes.
 */
export function UpdateTicket({ ticket }: { ticket: TicketDetail }) {
  return (
    <aside aria-label="Ticket properties">
      <Card>
        <CardContent className="flex flex-col gap-5">
          <TicketFieldSelect
            name="status"
            label="Status"
            value={ticket.status}
            options={statusOptions}
          />
          <TicketFieldSelect
            name="category"
            label="Category"
            value={ticket.category ?? ''}
            options={categoryOptions}
          />
          <TicketAssignee ticket={ticket} />
        </CardContent>
      </Card>
    </aside>
  )
}
