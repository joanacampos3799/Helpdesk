import { useSuspenseQuery } from '@tanstack/react-query'
import { formatDuration } from '@/helpers/format'
import { dashboardQuery } from '@/pages/dashboard/queries/dashboard'
import { StatTile } from '@/pages/dashboard/components/StatTile'

const countFormat = new Intl.NumberFormat()
const percentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
})

/** Shown in place of a figure there is nothing to compute from yet. */
const NONE = '—'

/** The dashboard's stat tiles. */
export function DashboardStats() {
  // Already in the cache: dashboardLoader fetched it before this rendered.
  const { data } = useSuspenseQuery(dashboardQuery)
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <StatTile
        label="Total tickets"
        value={countFormat.format(data.totalTickets)}
        hint="Every ticket received"
      />
      <StatTile
        label="Open tickets"
        value={countFormat.format(data.openTickets)}
        hint="Waiting for an agent"
      />
      <StatTile
        label="Resolved by AI"
        value={countFormat.format(data.aiResolvedTickets)}
        hint="Answered by the AI with no agent reply"
      />
      <StatTile
        label="Resolved by AI (%)"
        value={
          data.aiResolvedPercent === null
            ? NONE
            : percentFormat.format(data.aiResolvedPercent / 100)
        }
        hint="Share of all tickets"
      />
      <StatTile
        label="Average resolution time"
        value={
          data.averageResolutionMs === null
            ? NONE
            : formatDuration(data.averageResolutionMs)
        }
        hint={
          data.averageResolutionMs === null
            ? 'No resolved tickets yet'
            : 'From arrival to resolved or closed'
        }
      />
    </div>
  )
}
