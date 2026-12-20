import { NavLink } from 'react-router'
import { cn } from '@/helpers/utils'

/** A link in the nav bar; the current page's link is highlighted. */
export function NavItem({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => cn('text-sm', isActive && 'text-foreground')}
    >
      {children}
    </NavLink>
  )
}
