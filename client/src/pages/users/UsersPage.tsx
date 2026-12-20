import { CreateUserDialog } from '@/pages/users/components/CreateUserDialog'
import { UserCount } from '@/pages/users/components/UserCount'
import { UserList } from '@/pages/users/components/UserList'

/** Admin-only page listing every user. Only reachable under the admin guard in router.tsx. */
export function UsersPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">Users</h1>
          <UserCount />
        </div>
        <CreateUserDialog />
      </div>

      <UserList />
    </div>
  )
}
