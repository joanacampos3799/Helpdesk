import { TicketStatus, ticketStatusLabels } from '@helpdesk/shared'
import type { AgentTicketStatus } from '@helpdesk/shared'
import { Badge } from '@/ui/badge'

const variants = {
  [TicketStatus.Open]: 'default',
  [TicketStatus.Resolved]: 'secondary',
  [TicketStatus.Closed]: 'outline',
} as const

/** A ticket's status as a badge: Open stands out, Closed is muted. */
export function TicketStatusBadge({ status }: { status: AgentTicketStatus }) {
  return <Badge variant={variants[status]}>{ticketStatusLabels[status]}</Badge>
}
