import { BotIcon } from 'lucide-react'
import { AI_AGENT_ID, Role } from '@helpdesk/shared'
import type { UserListItem } from '@helpdesk/shared'
import { DeleteUserDialog } from '@/pages/users/components/DeleteUserDialog'
import { EditUserDialog } from '@/pages/users/components/EditUserDialog'
import { Badge } from '@/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/ui/table'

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
                  {user.id === AI_AGENT_ID && (
                    <span
                      aria-hidden
                      className="mr-2 inline-grid size-6 place-items-center rounded-full bg-ai align-middle text-ai-foreground"
                    >
                      <BotIcon className="size-3.5" />
                    </span>
                  )}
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
                  {/* The AI agent can't be edited or deleted. */}
                  {user.id !== AI_AGENT_ID && (
                    <div className="flex justify-end gap-1">
                      <EditUserDialog user={user} />
                      {/* The one admin can't be deleted. */}
                      {user.role !== Role.Admin && (
                        <DeleteUserDialog user={user} />
                      )}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}
