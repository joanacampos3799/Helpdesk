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

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * A duration in its two largest units, rounded down: "2d 5h", "3h 20m",
 * "45m", or "Under 1m".
 */
export function formatDuration(ms: number) {
  const days = Math.floor(ms / DAY)
  const hours = Math.floor((ms % DAY) / HOUR)
  const minutes = Math.floor((ms % HOUR) / MINUTE)
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  if (minutes > 0) return `${minutes}m`
  return 'Under 1m'
}

/** Up to two initials from a name ("Ana Souza" → "AS"), for avatars. */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    parts.length > 1 ? [parts[0]![0], parts.at(-1)![0]] : [parts[0]?.[0]]
  return letters.join('').toUpperCase()
}
