import { useSuspenseQuery } from '@tanstack/react-query'
import { CreateUserDialog } from '@/components/users/CreateUserDialog'
import { UsersTable } from '@/components/users/UsersTable'
import { useCurrentUser } from '@/routes/auth'
import { usersQuery } from '@/routes/users'

/** Admin-only page listing every user. Only reachable under the admin guard in router.tsx. */
export function UsersPage() {
  // Already in the cache: usersLoader fetched it before this page rendered.
  const {
    data: { users },
  } = useSuspenseQuery(usersQuery)
  const currentUser = useCurrentUser()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Users</h1>
          <p className="text-sm text-muted-foreground">
            {users.length === 1 ? '1 user' : `${users.length} users`}
          </p>
        </div>
        <CreateUserDialog />
      </div>

      <UsersTable users={users} currentUserId={currentUser.id} />
    </div>
  )
}
