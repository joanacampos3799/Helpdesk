import { useId } from 'react'
import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/ui/card'

interface StatTileProps {
  label: string
  value: ReactNode
  /** A short line under the value saying what it counts. */
  hint: string
}

/** One figure on the dashboard, with its label; a group named after the label. */
export function StatTile({ label, value, hint }: StatTileProps) {
  const labelId = useId()
  return (
    <Card role="group" aria-labelledby={labelId}>
      <CardHeader>
        <CardDescription id={labelId}>{label}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}
