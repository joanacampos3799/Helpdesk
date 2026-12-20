import { useSuspenseQuery } from '@tanstack/react-query'
import { usersQuery } from '@/pages/users/queries/users'

/** How many users there are. */
export function UserCount() {
  // Already in the cache: usersLoader fetched it before this rendered.
  const {
    data: { users },
  } = useSuspenseQuery(usersQuery)
  return (
    <p className="text-sm text-muted-foreground">
      {users.length === 1 ? '1 user' : `${users.length} users`}
    </p>
  )
}
