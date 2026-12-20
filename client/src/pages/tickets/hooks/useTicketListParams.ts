import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import type { TicketListQuery } from '@helpdesk/shared'
import { parseTicketListParams } from '@/pages/tickets/tickets'

export type TicketListParamChanges = Partial<
  Record<keyof TicketListQuery, string | number | undefined>
>

/**
 * The ticket list's filters, sorting and page, kept in the URL's search params
 * (so a filtered view can be shared). `query` is the parsed URL; `update`
 * changes some of it (an empty value removes it) and, unless
 * `resetPage: false`, goes back to the first page. Changing the URL navigates,
 * and `ticketsLoader` fetches the new page.
 */
export function useTicketListParams() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = parseTicketListParams(searchParams)

  const update = useCallback(
    (changes: TicketListParamChanges, { resetPage = true } = {}) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(changes)) {
            if (value === undefined || value === '') next.delete(key)
            else next.set(key, String(value))
          }
          if (resetPage) next.delete('page')
          return next
        },
        // Typing in the search box shouldn't add a history entry per pause.
        { replace: 'q' in changes },
      )
    },
    [setSearchParams],
  )

  return { query, update }
}
