import { expect, test } from 'vitest'
import { isFullWidth } from './route-handle'

test('only a handle with fullWidth: true asks for full width', () => {
  expect(isFullWidth({ fullWidth: true })).toBe(true)
  for (const handle of [undefined, null, 'fullWidth', {}, { fullWidth: 1 }]) {
    expect(isFullWidth(handle), String(handle)).toBe(false)
  }
})
