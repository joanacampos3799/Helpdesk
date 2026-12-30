import { cn } from '@/helpers/utils'

/** The Helpdesk mark: a headset on a sky-blue disc. Decorative. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 30 30"
      aria-hidden
      className={cn('size-7 shrink-0', className)}
    >
      <circle cx="15" cy="15" r="14" className="fill-primary" />
      <path
        d="M9 13a6 6 0 0 1 12 0v4h-3v-4a3 3 0 0 0-6 0v4H9z"
        className="fill-primary-foreground"
      />
    </svg>
  )
}
