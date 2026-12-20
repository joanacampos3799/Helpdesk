import { useCallback } from 'react'
import { useNavigation, useSearchParams } from 'react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Role } from '@helpdesk/shared'
import type { TicketListQuery } from '@helpdesk/shared'
import { TicketFilters } from '@/components/tickets/TicketFilters'
import type { TicketFilterValues } from '@/components/tickets/TicketFilters'
import { TicketPagination } from '@/components/tickets/TicketPagination'
import { TicketsTable } from '@/components/tickets/TicketsTable'
import type { TicketSort } from '@/components/tickets/TicketsTable'
import { cn } from '@/lib/utils'
import { useCurrentUser } from '@/routes/auth'
import { parseTicketListParams, ticketsQuery } from '@/routes/tickets'
import { usersQuery } from '@/routes/users'

type ParamChanges = Partial<
  Record<keyof TicketListQuery, string | number | undefined>
>

/**
 * Ticket list for agents and the admin. Filters, sorting and the page live in
 * the URL's search params (so a filtered view can be shared); changing them
 * navigates, and `ticketsLoader` fetches the new page.
 */
export function TicketsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = parseTicketListParams(searchParams)
  // Already in the cache: ticketsLoader fetched it before this page rendered.
  const { data } = useSuspenseQuery(ticketsQuery(query))
  const user = useCurrentUser()
  const isAdmin = user.role === Role.Admin
  // Only the admin can list users (to filter by any assignee).
  const { data: users } = useQuery({ ...usersQuery, enabled: isAdmin })
  const loading = useNavigation().state === 'loading'

  const update = useCallback(
    (changes: ParamChanges, { resetPage = true } = {}) => {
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

  const onFilterChange = useCallback(
    (changes: Partial<TicketFilterValues>) => update(changes),
    [update],
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Tickets</h1>
        <p className="text-sm text-muted-foreground">
          {data.total === 1 ? '1 ticket' : `${data.total} tickets`}
        </p>
      </div>

      <TicketFilters
        values={query}
        onChange={onFilterChange}
        users={users?.users.map(({ id, name }) => ({ id, name }))}
      />

      <div
        className={cn('flex flex-col gap-3 transition-opacity', {
          'opacity-60': loading,
        })}
        aria-busy={loading}
      >
        <TicketsTable
          tickets={data.tickets}
          sort={{ sort: query.sort, order: query.order }}
          onSortChange={(sort: TicketSort) => update(sort)}
        />
        <TicketPagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onPageChange={(page) =>
            update({ page: page > 1 ? page : undefined }, { resetPage: false })
          }
        />
      </div>
    </div>
  )
}
