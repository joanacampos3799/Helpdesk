import { useId } from 'react'
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/helpers/utils'

/** Colour of a figure's icon: AI figures use the AI colour. */
export type StatTone = 'brand' | 'ai' | 'neutral'

const toneClasses: Record<StatTone, string> = {
  brand: 'bg-accent text-brand',
  ai: 'bg-ai text-ai-foreground',
  neutral: 'bg-muted text-foreground',
}

interface StatTileProps {
  label: string
  value: ReactNode
  /** A short line under the value saying what it counts. */
  hint: string
  icon: LucideIcon
  tone?: StatTone
}

/**
 * One figure on the dashboard: its icon beside the label and value, and a
 * hint below; a group named after the label. On wide screens the figures sit
 * in one row, divided by lines (see DashboardStats).
 */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'brand',
}: StatTileProps) {
  const labelId = useId()
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0"
    >
      <span
        aria-hidden
        className={cn(
          'row-span-2 grid size-10 place-items-center rounded-xl',
          toneClasses[tone],
        )}
      >
        <Icon className="size-5" />
      </span>
      <p id={labelId} className="text-sm text-muted-foreground">
        {label}
      </p>
      <p className="text-2xl font-bold tracking-tight whitespace-nowrap tabular-nums">
        {value}
      </p>
      <p className="col-start-2 text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}
