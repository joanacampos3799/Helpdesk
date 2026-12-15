import { useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { CreateUserForm } from '@/components/users/CreateUserForm'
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
 * "Create user" button and its modal form, for the Users page. The form
 * submits to the /users route's `createUserAction`; the modal closes once the
 * user is created.
 */
export function CreateUserDialog() {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusIcon />
          Create user
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create user</DialogTitle>
          <DialogDescription>
            The new user is an agent and signs in with this email and password.
          </DialogDescription>
        </DialogHeader>
        {/* Unmounted while closed, so each opening starts with an empty form. */}
        <CreateUserForm onCreated={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
