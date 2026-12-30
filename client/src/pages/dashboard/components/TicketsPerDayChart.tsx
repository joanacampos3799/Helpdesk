import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { DASHBOARD_DAYS } from '@helpdesk/shared'
import type { TicketsOnDay } from '@helpdesk/shared'
import { cn } from '@/helpers/utils'
import { dashboardQuery } from '@/pages/dashboard/queries/dashboard'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/ui/card'

// Dates come as YYYY-MM-DD (already the viewer's days): read and format them
// in UTC so no time zone shifts them by a day.
const axisFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const countFormat = new Intl.NumberFormat()

function toDate(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, date!))
}

const tickets = (count: number) =>
  `${countFormat.format(count)} ${count === 1 ? 'ticket' : 'tickets'}`

/**
 * Gridline values from 0 up to just above `max`, in steps of 1, 2 or 5 times
 * a power of ten, at most 5 lines. The last one is the top of the plot.
 */
function axisTicks(max: number) {
  if (max <= 0) return [0, 1]
  const rough = max / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step =
    [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power
  const steps = Math.max(1, Math.ceil(max / step))
  return Array.from({ length: steps + 1 }, (_, i) => i * step)
}

/** A label under every 7th day, counting back from today (always labelled). */
const labelled = (index: number, length: number) =>
  (length - 1 - index) % 7 === 0

/**
 * Bar chart of the tickets received each day over the last 30 days. Each bar
 * shows its day and count on hover and keyboard focus (arrow keys move
 * between days), and each bar's accessible name gives the same.
 */
export function TicketsPerDayChart() {
  const {
    data: { ticketsPerDay: days },
  } = useSuspenseQuery(dashboardQuery)
  const titleId = useId()
  const total = days.reduce((sum, day) => sum + day.count, 0)
  const ticks = axisTicks(Math.max(0, ...days.map((day) => day.count)))
  const top = ticks.at(-1)!
  const percent = (value: number) => `${(value / top) * 100}%`

  // The day whose tooltip shows (hovered or focused), and the one bar that is
  // in the tab order (today's until another is focused).
  const [active, setActive] = useState<number | null>(null)
  const [focusable, setFocusable] = useState(days.length - 1)
  const bars = useRef<(HTMLDivElement | null)[]>([])

  const moveFocus = (event: KeyboardEvent, index: number) => {
    const next =
      event.key === 'ArrowRight'
        ? index + 1
        : event.key === 'ArrowLeft'
          ? index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? days.length - 1
              : null
    if (next === null || next < 0 || next >= days.length) return
    event.preventDefault()
    setFocusable(next)
    bars.current[next]?.focus()
  }

  return (
    <Card role="region" aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle id={titleId}>Tickets per day</CardTitle>
        <CardDescription>
          {tickets(total)} in the last {DASHBOARD_DAYS} days
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex gap-2">
          {/* Y axis: the gridlines' values. */}
          <div
            aria-hidden
            className="relative h-48 w-8 shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 translate-y-1/2"
                style={{ bottom: percent(tick) }}
              >
                {countFormat.format(tick)}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="relative h-48">
              {ticks.map((tick) => (
                <div
                  key={tick}
                  aria-hidden
                  className={cn(
                    'absolute inset-x-0 border-t',
                    tick === 0 ? 'border-foreground/30' : 'border-border',
                  )}
                  style={{ bottom: percent(tick) }}
                />
              ))}

              <div
                className="absolute inset-0 flex items-end"
                onPointerLeave={() => setActive(null)}
              >
                {days.map((day, index) => (
                  <div
                    key={day.date}
                    ref={(element) => {
                      bars.current[index] = element
                    }}
                    role="img"
                    aria-label={`${dayFormat.format(toDate(day.date))}: ${tickets(day.count)}`}
                    tabIndex={index === focusable ? 0 : -1}
                    // The whole column is the hit target, not just the bar;
                    // 1px each side leaves a 2px gap between bars.
                    className="group flex h-full flex-1 items-end justify-center rounded-sm px-px outline-none focus-visible:bg-muted"
                    onPointerEnter={() => setActive(index)}
                    onFocus={() => {
                      setActive(index)
                      setFocusable(index)
                    }}
                    onBlur={() => setActive(null)}
                    onKeyDown={(event) => moveFocus(event, index)}
                  >
                    <div
                      className={cn(
                        // The theme's chart-bar colour: a mid sky blue,
                        // darker than the primary fill so bars stay visible.
                        'w-full max-w-6 rounded-t-[4px] bg-chart-bar',
                        active === index && 'opacity-70',
                      )}
                      style={{ height: percent(day.count) }}
                    />
                  </div>
                ))}
              </div>

              {active !== null && (
                <ChartTooltip
                  day={days[active]!}
                  index={active}
                  length={days.length}
                  bottom={percent(days[active]!.count)}
                />
              )}
            </div>

            {/* X axis: a date under every 7th day, ending today. Today's
                label ends at the plot's right edge so it isn't cut off. */}
            <div
              aria-hidden
              className="relative mt-2 h-4 text-xs text-muted-foreground"
            >
              {days.map((day, index) => {
                if (!labelled(index, days.length)) return null
                const last = index === days.length - 1
                return (
                  <span
                    key={day.date}
                    className={cn(
                      'absolute whitespace-nowrap',
                      last ? 'right-0' : '-translate-x-1/2',
                    )}
                    style={
                      last
                        ? undefined
                        : { left: `${((index + 0.5) / days.length) * 100}%` }
                    }
                  >
                    {axisFormat.format(toDate(day.date))}
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * The hovered or focused day's date and count, above its bar. Near the edges
 * it lines up with the bar's side instead of its centre, so it stays inside
 * the card. Hidden from screen readers: the bar's name says the same.
 */
function ChartTooltip({
  day,
  index,
  length,
  bottom,
}: {
  day: TicketsOnDay
  index: number
  length: number
  bottom: string
}) {
  const edge = index < 3 ? 'start' : index > length - 4 ? 'end' : 'middle'
  const left =
    edge === 'start'
      ? `${(index / length) * 100}%`
      : edge === 'end'
        ? `${((index + 1) / length) * 100}%`
        : `${((index + 0.5) / length) * 100}%`
  return (
    <div
      role="tooltip"
      aria-hidden
      className={cn(
        'pointer-events-none absolute z-10 mb-2 rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap text-popover-foreground shadow-md',
        edge === 'middle' && '-translate-x-1/2',
        edge === 'end' && '-translate-x-full',
      )}
      style={{ left, bottom }}
    >
      <div className="text-muted-foreground">
        {dayFormat.format(toDate(day.date))}
      </div>
      <div className="font-medium tabular-nums">{tickets(day.count)}</div>
    </div>
  )
}
