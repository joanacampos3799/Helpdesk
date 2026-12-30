import { useEffect, useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { useFetcher } from 'react-router'
import { createReplySchema } from '@helpdesk/shared'
import type { CreateReplyRequest } from '@helpdesk/shared'
import type { TicketActionData } from '@/pages/ticket/ticket'
import { Button } from '@/ui/button'
import { ErrorAlert } from '@/ui/ErrorAlert'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/ui/field'
import { Spinner } from '@/ui/spinner'
import { Textarea } from '@/ui/textarea'

/**
 * The box for a new reply on the ticket page. A valid reply is posted to the
 * page's action (`ticketAction`, POST), which saves it and refetches the
 * ticket, so it appears in the thread; the box is then emptied. A refused
 * reply keeps its text and shows the reason.
 */
export function ReplyForm() {
  const id = useId()
  const fetcher = useFetcher<TicketActionData>()
  const sending = fetcher.state !== 'idle'
  const error = fetcher.data?.ok === false ? fetcher.data.error : null

  const form = useForm<CreateReplyRequest>({
    resolver: zodResolver(createReplySchema),
    defaultValues: { body: '' },
  })
  const { reset } = form

  // Empty the box once the action has saved the reply. (Not in onSubmit:
  // the reply might still be refused.)
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) reset({ body: '' })
  }, [fetcher.state, fetcher.data, reset])

  function onSubmit({ body }: CreateReplyRequest) {
    return fetcher.submit({ body }, { method: 'post' })
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="body"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-body`}>Your reply</FieldLabel>
              <Textarea
                {...field}
                id={`${id}-body`}
                rows={5}
                className="min-h-28"
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <ErrorAlert title="Could not send the reply" error={error} />
        <div className="flex justify-end">
          <Button type="submit" disabled={sending}>
            {sending && <Spinner />}
            {sending ? 'Sending…' : 'Send reply'}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
