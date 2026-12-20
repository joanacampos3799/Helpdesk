import { useCallback } from 'react'
import { useNavigation } from 'react-router'
import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Role, TICKET_PAGE_SIZE_DEFAULT } from '@helpdesk/shared'
import { cn } from '@/helpers/utils'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { TicketFilters } from '@/pages/tickets/components/TicketFilters'
import type { TicketFilterValues } from '@/pages/tickets/components/TicketFilters'
import { TicketPagination } from '@/pages/tickets/components/TicketPagination'
import { TicketsTable } from '@/pages/tickets/components/TicketsTable'
import type { TicketSort } from '@/pages/tickets/components/TicketsTable'
import { useTicketListParams } from '@/pages/tickets/hooks/useTicketListParams'
import { ticketsQuery } from '@/pages/tickets/queries/tickets'
import { usersQuery } from '@/pages/users/queries/users'

/**
 * The filters, table and pagination, for the page the URL asks
 * for. Changing a filter, the sort or the page updates the URL.
 */
export function TicketList() {
  const { query, update } = useTicketListParams()
  // Already in the cache: ticketsLoader fetched it before this rendered.
  const { data } = useSuspenseQuery(ticketsQuery(query))
  const user = useCurrentUser()
  const isAdmin = user.role === Role.Admin
  // Only the admin can list users (to filter by any assignee).
  const { data: users } = useQuery({ ...usersQuery, enabled: isAdmin })
  const loading = useNavigation().state === 'loading'

  const onFilterChange = useCallback(
    (changes: Partial<TicketFilterValues>) => update(changes),
    [update],
  )

  return (
    <div className="flex flex-col gap-6">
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
          // Back to the first page; the default size is left out of the URL.
          onPageSizeChange={(pageSize) =>
            update({
              pageSize:
                pageSize === TICKET_PAGE_SIZE_DEFAULT ? undefined : pageSize,
            })
          }
        />
      </div>
    </div>
  )
}
