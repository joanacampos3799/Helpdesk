import { useId } from 'react'
import { useFetcher } from 'react-router'
import { Label } from '@/ui/label'
import { NativeSelect, NativeSelectOption } from '@/ui/native-select'
import type { TicketActionData } from '@/pages/ticket/ticket'
import { TicketSaveError } from '@/pages/ticket/components/TicketSaveError'

/**
 * A labelled select for one field of a ticket (status or category). A change
 * is sent at once to the page's action (`ticketAction`) and the value being
 * saved is shown while it saves. Each select has its own fetcher, so changing
 * two fields quickly saves both.
 */
export function TicketFieldSelect({
  name,
  label,
  value,
  options,
}: {
  name: 'status' | 'category'
  label: string
  /** The saved value; '' for none. */
  value: string
  options: { value: string; label: string }[]
}) {
  const id = useId()
  const fetcher = useFetcher<TicketActionData>()

  const pending = fetcher.formData?.get(name)
  const shown = typeof pending === 'string' ? pending : value

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        className="w-full"
        value={shown}
        onChange={(event) =>
          fetcher.submit({ [name]: event.target.value }, { method: 'patch' })
        }
      >
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <TicketSaveError fetcher={fetcher} />
    </div>
  )
}
