import { NavLink } from 'react-router'
import { cn } from '@/helpers/utils'

/** A link in the nav bar; the current page's link is highlighted. */
export function NavItem({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'text-sm transition-colors hover:text-foreground',
          isActive ? 'font-medium text-foreground' : 'text-muted-foreground',
        )
      }
    >
      {children}
    </NavLink>
  )
}
