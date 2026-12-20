import { Link } from 'react-router'
import {
  createColumnHelper,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import type { SortingState, Updater } from '@tanstack/react-table'
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon } from 'lucide-react'
import { TICKET_SORT_FIELDS } from '@helpdesk/shared'
import type { TicketListItem, TicketListQuery } from '@helpdesk/shared'
import { categoryLabel, dateFormat } from '@/components/tickets/format'
import { TicketStatusBadge } from '@/components/tickets/TicketStatusBadge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export type TicketSort = Pick<TicketListQuery, 'sort' | 'order'>

const features = tableFeatures({ rowSortingFeature })
const columnHelper = createColumnHelper<typeof features, TicketListItem>()

// Column ids match the API's sort fields; the others can't be sorted.
const columns = columnHelper.columns([
  columnHelper.accessor('id', {
    header: '#',
    cell: (info) => (
      <span className="text-muted-foreground">#{info.getValue()}</span>
    ),
    sortDescFirst: true,
  }),
  columnHelper.accessor('subject', {
    header: 'Subject',
    cell: (info) => (
      <Link
        to={`/tickets/${info.row.original.id}`}
        className="font-medium hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor('senderEmail', {
    header: 'Student',
    enableSorting: false,
    cell: ({ row: { original } }) => (
      <div className="flex flex-col">
        <span>{original.senderName}</span>
        <span className="text-muted-foreground">{original.senderEmail}</span>
      </div>
    ),
  }),
  columnHelper.accessor('status', {
    header: 'Status',
    cell: (info) => <TicketStatusBadge status={info.getValue()} />,
  }),
  columnHelper.accessor('category', {
    header: 'Category',
    cell: (info) => {
      const category = info.getValue()
      return (
        <span className={category ? undefined : 'text-muted-foreground'}>
          {categoryLabel(category)}
        </span>
      )
    },
  }),
  columnHelper.accessor((ticket) => ticket.assignedTo?.name ?? null, {
    id: 'assignedTo',
    header: 'Assignee',
    enableSorting: false,
    cell: (info) =>
      info.getValue() ?? (
        <span className="text-muted-foreground">Unassigned</span>
      ),
  }),
  columnHelper.accessor('createdAt', {
    header: 'Created',
    sortDescFirst: true,
    cell: (info) => (
      <time dateTime={info.getValue()} className="text-muted-foreground">
        {dateFormat.format(new Date(info.getValue()))}
      </time>
    ),
  }),
])

const isSortField = (id: string): id is TicketSort['sort'] =>
  (TICKET_SORT_FIELDS as readonly string[]).includes(id)

/**
 * One page of tickets. Sorting happens on the server: the table shows `sort`
 * and asks for a new one with `onSortChange` when a header is clicked.
 */
export function TicketsTable({
  tickets,
  sort,
  onSortChange,
}: {
  tickets: TicketListItem[]
  sort: TicketSort
  onSortChange: (sort: TicketSort) => void
}) {
  const sorting: SortingState = [{ id: sort.sort, desc: sort.order === 'desc' }]

  const table = useTable({
    features,
    columns,
    data: tickets,
    getRowId: (ticket) => String(ticket.id),
    state: { sorting },
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      const first = next[0]
      if (first && isSortField(first.id)) {
        onSortChange({ sort: first.id, order: first.desc ? 'desc' : 'asc' })
      }
    },
    manualSorting: true,
    enableMultiSort: false,
    // Always sorted by something: clicking toggles between the directions.
    enableSortingRemoval: false,
  })

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                return (
                  <TableHead
                    key={header.id}
                    aria-sort={
                      sorted === 'asc'
                        ? 'ascending'
                        : sorted === 'desc'
                          ? 'descending'
                          : undefined
                    }
                  >
                    {header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="-ml-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <table.FlexRender header={header} />
                        {sorted === 'asc' ? (
                          <ArrowUpIcon className="size-3.5" aria-hidden />
                        ) : sorted === 'desc' ? (
                          <ArrowDownIcon className="size-3.5" aria-hidden />
                        ) : (
                          <ArrowUpDownIcon
                            className="size-3.5 opacity-40"
                            aria-hidden
                          />
                        )}
                      </button>
                    ) : (
                      <table.FlexRender header={header} />
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {tickets.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                No tickets match these filters.
              </TableCell>
            </TableRow>
          ) : (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
