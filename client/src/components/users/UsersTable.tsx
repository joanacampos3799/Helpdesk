import { Role } from '@helpdesk/shared'
import type { UserListItem } from '@helpdesk/shared'
import { DeleteUserDialog } from '@/components/users/DeleteUserDialog'
import { EditUserDialog } from '@/components/users/EditUserDialog'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

/**
 * Table of users (name, email, role, created date), in the order given.
 * The row whose id is `currentUserId` is marked "(you)".
 */
export function UsersTable({
  users,
  currentUserId,
}: {
  users: UserListItem[]
  currentUserId: string
}) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="w-0 text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={5}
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
                  {user.id === currentUserId && (
                    <span className="text-muted-foreground"> (you)</span>
                  )}
                </TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>
                  <Badge
                    variant={user.role === Role.Admin ? 'default' : 'secondary'}
                  >
                    {user.role === Role.Admin ? 'Admin' : 'Agent'}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <time dateTime={user.createdAt}>
                    {dateFormat.format(new Date(user.createdAt))}
                  </time>
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <EditUserDialog user={user} />
                    {/* The one admin can't be deleted. */}
                    {user.role !== Role.Admin && (
                      <DeleteUserDialog user={user} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
