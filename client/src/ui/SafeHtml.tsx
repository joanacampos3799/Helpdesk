import { useMemo } from 'react'
import { cn } from '@/helpers/utils'
import { sanitizeHtml } from '@/helpers/sanitize-html'

/**
 * Untrusted HTML (an email's HTML body, later AI drafts), cleaned by
 * `sanitizeHtml()` and rendered. The only place in the app that renders HTML:
 * never use `dangerouslySetInnerHTML` anywhere else.
 */
export function SafeHtml({
  html,
  className,
}: {
  html: string
  className?: string
}) {
  const clean = useMemo(() => sanitizeHtml(html), [html])
  return (
    <div
      className={cn(
        // Tailwind resets the browser's spacing for these; give it back.
        'text-sm break-words',
        '[&_p]:my-2 [&_h1]:my-2 [&_h2]:my-2 [&_h3]:my-2 [&_h4]:my-2',
        '[&_h1]:text-lg [&_h2]:text-base [&_h1,&_h2,&_h3,&_h4]:font-semibold',
        '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6',
        '[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6',
        '[&_a]:text-primary [&_a]:underline',
        '[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground',
        '[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:whitespace-pre-wrap',
        '[&_hr]:my-3 [&_td,&_th]:p-1 [&_td,&_th]:align-top [&_th]:text-left',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  )
}
