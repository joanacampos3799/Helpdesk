import { ticketCategoryLabels } from '@helpdesk/shared'
import type { TicketCategory } from '@helpdesk/shared'

export const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
})

export const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

/** A category's label, or "Uncategorized". */
export function categoryLabel(category: TicketCategory | null) {
  return category ? ticketCategoryLabels[category] : 'Uncategorized'
}
