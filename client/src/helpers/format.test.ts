import { describe, expect, test } from 'vitest'
import { formatDuration } from './format'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

describe('formatDuration', () => {
  test('shows the two largest units, rounded down', () => {
    expect(formatDuration(2 * DAY + 5 * HOUR + 59 * MINUTE)).toBe('2d 5h')
    expect(formatDuration(3 * HOUR + 20 * MINUTE + 59_000)).toBe('3h 20m')
    expect(formatDuration(45 * MINUTE + 30_000)).toBe('45m')
  })

  test('leaves out a zero second unit', () => {
    expect(formatDuration(DAY + 30 * MINUTE)).toBe('1d')
    expect(formatDuration(HOUR)).toBe('1h')
  })

  test('under a minute', () => {
    expect(formatDuration(0)).toBe('Under 1m')
    expect(formatDuration(59_999)).toBe('Under 1m')
  })
})
