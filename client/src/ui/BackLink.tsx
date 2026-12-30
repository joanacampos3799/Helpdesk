import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { To } from 'react-router'
import { ArrowLeftIcon } from 'lucide-react'

/** A small "← label" link back to a parent page, such as a list. */
export function BackLink({ to, children }: { to: To; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex w-fit items-center gap-1 text-sm">
      <ArrowLeftIcon className="size-4" aria-hidden />
      {children}
    </Link>
  )
}
