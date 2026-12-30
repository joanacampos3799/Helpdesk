import { DashboardStats } from '@/pages/dashboard/components/DashboardStats'
import { TicketsPerDayChart } from '@/pages/dashboard/components/TicketsPerDayChart'

/** Figures about every ticket, for every signed-in user. */
export function DashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          How the helpdesk is doing, across all tickets.
        </p>
      </div>
      <DashboardStats />
      <TicketsPerDayChart />
    </div>
  )
}
