import { useState } from 'react'
import { PencilIcon } from 'lucide-react'
import type { UserListItem } from '@helpdesk/shared'
import { UserForm } from '@/components/users/UserForm'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

/**
 * Pencil button for a row of the users table, and its modal form filled with
 * `user`'s data. Submits to the /users/:userId route's `updateUserAction`;
 * the modal closes once the change is saved.
 */
export function EditUserDialog({ user }: { user: UserListItem }) {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${user.name}`}>
          <PencilIcon />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
          <DialogDescription>
            Change their name or email, or set a new password.
          </DialogDescription>
        </DialogHeader>
        {/* Unmounted while closed, so each opening starts from the user's data. */}
        <UserForm user={user} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
