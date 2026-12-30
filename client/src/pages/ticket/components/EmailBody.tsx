import type { ReactNode } from 'react'
import { Button } from '@/ui/button'
import { SafeHtml } from '@/ui/SafeHtml'

/** How an email (the ticket's message or a student's reply) is shown. */
export type EmailView = 'text' | 'formatted'

/**
 * "Plain text" / "Formatted" buttons for an email that has an HTML version.
 * `label` names the group for screen readers ("Message view").
 */
export function EmailViewToggle({
  label,
  view,
  onChange,
}: {
  label: string
  view: EmailView
  onChange: (view: EmailView) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1">
      <ViewButton view="text" current={view} onSelect={onChange}>
        Plain text
      </ViewButton>
      <ViewButton view="formatted" current={view} onSelect={onChange}>
        Formatted
      </ViewButton>
    </div>
  )
}

/**
 * The plain-text body, or with `view` "formatted" the HTML version cleaned by
 * SafeHtml. Without an HTML version it is always the plain text.
 */
export function EmailBody({
  body,
  bodyHtml,
  view,
}: {
  body: string
  bodyHtml: string | null
  view: EmailView
}) {
  return view === 'formatted' && bodyHtml !== null ? (
    <SafeHtml html={bodyHtml} />
  ) : (
    <p className="text-sm whitespace-pre-wrap">{body}</p>
  )
}

function ViewButton({
  view,
  current,
  onSelect,
  children,
}: {
  view: EmailView
  current: EmailView
  onSelect: (view: EmailView) => void
  children: ReactNode
}) {
  const pressed = view === current
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? 'secondary' : 'ghost'}
      aria-pressed={pressed}
      onClick={() => onSelect(view)}
    >
      {children}
    </Button>
  )
}
