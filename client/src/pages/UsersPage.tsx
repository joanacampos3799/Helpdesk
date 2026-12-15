import { useSuspenseQuery } from '@tanstack/react-query'
import { Role } from '@helpdesk/shared'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCurrentUser } from '@/routes/auth'
import { usersQuery } from '@/routes/users'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

/** Admin-only page listing every user. Only reachable under the admin guard in router.tsx. */
export function UsersPage() {
  // Already in the cache: usersLoader fetched it before this page rendered.
  const {
    data: { users },
  } = useSuspenseQuery(usersQuery)
  const currentUser = useCurrentUser()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-sm text-muted-foreground">
          {users.length === 1 ? '1 user' : `${users.length} users`}
        </p>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="h-24 text-center text-muted-foreground"
                >
                  No users yet.
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">
                    {user.name}
                    {user.id === currentUser.id && (
                      <span className="text-muted-foreground"> (you)</span>
                    )}
                  </TableCell>
                  <TableCell>{user.email}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        user.role === Role.Admin ? 'default' : 'secondary'
                      }
                    >
                      {user.role === Role.Admin ? 'Admin' : 'Agent'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <time dateTime={user.createdAt}>
                      {dateFormat.format(new Date(user.createdAt))}
                    </time>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
