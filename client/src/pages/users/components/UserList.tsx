import { useSuspenseQuery } from '@tanstack/react-query'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { UsersTable } from '@/pages/users/components/UsersTable'
import { usersQuery } from '@/pages/users/queries/users'

/** Every user in a table, with edit and delete buttons per row. */
export function UserList() {
  // Already in the cache: usersLoader fetched it before this rendered.
  const {
    data: { users },
  } = useSuspenseQuery(usersQuery)
  const currentUser = useCurrentUser()
  return <UsersTable users={users} currentUserId={currentUser.id} />
}
