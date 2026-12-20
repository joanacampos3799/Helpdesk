import { Link } from 'react-router'
import { ArrowLeftIcon } from 'lucide-react'
import { TicketDetails } from '@/pages/ticket/components/TicketDetails'

/** One ticket, with a link back to the list. */
export function TicketPage() {
  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/tickets"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        All tickets
      </Link>
      <TicketDetails />
    </div>
  )
}
