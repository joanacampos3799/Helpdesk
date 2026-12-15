import { useEffect, useState } from 'react'
import { CircleAlertIcon, Trash2Icon } from 'lucide-react'
import { useFetcher } from 'react-router'
import type { UserListItem } from '@helpdesk/shared'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { UserActionData } from '@/routes/users'

/**
 * Trash button for a row of the users table, and the confirmation modal
 * behind it. Confirming sends DELETE to the /users/:userId route's action
 * (a soft delete); the modal closes once the user is deleted. Don't render it
 * for the admin, who can't be deleted (the API refuses it too).
 */
export function DeleteUserDialog({ user }: { user: UserListItem }) {
  const [open, setOpen] = useState(false)

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Delete ${user.name}`}
        >
          <Trash2Icon />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        {/* Unmounted while closed, so an old error doesn't show again. */}
        <DeleteUserConfirm user={user} onDeleted={() => setOpen(false)} />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function DeleteUserConfirm({
  user,
  onDeleted,
}: {
  user: UserListItem
  onDeleted: () => void
}) {
  const fetcher = useFetcher<UserActionData>()
  const deleting = fetcher.state !== 'idle'
  const error = fetcher.data?.ok === false ? fetcher.data.error : null

  // Close once the action has deleted the user (and refetched the list).
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) onDeleted()
  }, [fetcher.state, fetcher.data, onDeleted])

  function confirm() {
    return fetcher.submit(null, {
      method: 'delete',
      action: `/users/${encodeURIComponent(user.id)}`,
    })
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete user</AlertDialogTitle>
        <AlertDialogDescription>
          Delete {user.name} ({user.email})? They will be signed out and can no
          longer sign in. This can&apos;t be undone from the app.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Could not delete the user</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
        {/* A plain button, not AlertDialogAction (which closes at once):
            the modal stays open until the delete has succeeded. */}
        <Button
          type="button"
          variant="destructive"
          disabled={deleting}
          onClick={confirm}
        >
          {deleting && <Spinner />}
          {deleting ? 'Deleting…' : 'Delete'}
        </Button>
      </AlertDialogFooter>
    </>
  )
}
