import { useEffect, useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { SparklesIcon } from 'lucide-react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useFetcher } from 'react-router'
import { createReplySchema } from '@helpdesk/shared'
import type { CreateReplyRequest } from '@helpdesk/shared'
import { POLISH_INTENT } from '@/pages/ticket/ticket'
import type { PolishActionData, TicketActionData } from '@/pages/ticket/ticket'
import { Button } from '@/ui/button'
import { ErrorAlert } from '@/ui/ErrorAlert'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/ui/field'
import { Spinner } from '@/ui/spinner'
import { Textarea } from '@/ui/textarea'

/**
 * The box for a new reply on the ticket page. A valid reply is posted to the
 * page's action (`ticketAction`, POST), which saves it and refetches the
 * ticket, so it appears in the thread; the box is then emptied. A refused
 * reply keeps its text and shows the reason. "Send reply" and "Polish" are
 * disabled while the box is empty or only whitespace.
 *
 * "Polish" sends the draft to the same action with `intent=polish`; the AI's
 * improved version replaces the text in the box, for the agent to review and
 * send. Nothing is saved until "Send reply".
 */
export function ReplyForm() {
  const id = useId()
  const fetcher = useFetcher<TicketActionData>()
  const polishFetcher = useFetcher<PolishActionData>()
  const sending = fetcher.state !== 'idle'
  const polishing = polishFetcher.state !== 'idle'
  const busy = sending || polishing
  const error = fetcher.data?.ok === false ? fetcher.data.error : null
  const polishError =
    polishFetcher.data?.ok === false ? polishFetcher.data.error : null

  const form = useForm<CreateReplyRequest>({
    resolver: zodResolver(createReplySchema),
    defaultValues: { body: '' },
  })
  const { reset, setValue } = form
  // "Send reply" and "Polish" stay disabled until there is something to
  // send, rather than showing "Write a reply." for an empty box.
  const body = useWatch({ control: form.control, name: 'body' })
  const empty = body.trim() === ''

  // Empty the box once the action has saved the reply. (Not in onSubmit:
  // the reply might still be refused.)
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.ok) reset({ body: '' })
  }, [fetcher.state, fetcher.data, reset])

  // Put the polished draft in the box once it arrives.
  useEffect(() => {
    if (polishFetcher.state === 'idle' && polishFetcher.data?.ok) {
      setValue('body', polishFetcher.data.body, {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }, [polishFetcher.state, polishFetcher.data, setValue])

  function onSubmit({ body }: CreateReplyRequest) {
    return fetcher.submit({ body }, { method: 'post' })
  }

  function onPolish({ body }: CreateReplyRequest) {
    return polishFetcher.submit(
      { intent: POLISH_INTENT, body },
      { method: 'post' },
    )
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
                // Read-only while polishing, so typing isn't overwritten.
                readOnly={polishing}
                aria-busy={polishing}
                aria-invalid={fieldState.invalid}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <ErrorAlert title="Could not polish the reply" error={polishError} />
        <ErrorAlert title="Could not send the reply" error={error} />
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy || empty}
            onClick={form.handleSubmit(onPolish)}
          >
            {polishing ? <Spinner /> : <SparklesIcon />}
            {polishing ? 'Polishing…' : 'Polish'}
          </Button>
          <Button type="submit" disabled={busy || empty}>
            {sending && <Spinner />}
            {sending ? 'Sending…' : 'Send reply'}
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}
