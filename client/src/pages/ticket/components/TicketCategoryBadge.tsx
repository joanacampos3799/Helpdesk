import { ticketCategoryLabels } from '@helpdesk/shared'
import type { TicketCategory } from '@helpdesk/shared'
import { Badge } from '@/ui/badge'

/** A ticket's category as a badge; no category shows "Uncategorized". */
export function TicketCategoryBadge({
  category,
}: {
  category: TicketCategory | null
}) {
  return (
    <Badge variant="outline">
      {category ? ticketCategoryLabels[category] : 'Uncategorized'}
    </Badge>
  )
}
