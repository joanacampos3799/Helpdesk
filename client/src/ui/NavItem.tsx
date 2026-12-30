import { NavLink } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/helpers/utils'

/**
 * A link in the nav bar, with its icon; the current page's link is filled
 * with the primary colour.
 */
export function NavItem({
  to,
  icon: Icon,
  children,
}: {
  to: string
  icon: LucideIcon
  children: string
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold text-foreground/80 hover:bg-accent hover:text-foreground hover:no-underline',
          isActive &&
            'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
        )
      }
    >
      <Icon aria-hidden className="size-4" />
      {children}
    </NavLink>
  )
}
