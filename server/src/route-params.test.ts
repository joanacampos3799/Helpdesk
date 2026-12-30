import { describe, expect, test } from 'bun:test'
import { parseIntId } from './route-params.ts'

describe('parseIntId', () => {
  test('accepts positive integers up to the PostgreSQL integer maximum', () => {
    expect(parseIntId('1')).toBe(1)
    expect(parseIntId('42')).toBe(42)
    expect(parseIntId('2147483647')).toBe(2_147_483_647)
  })

  test('refuses anything else', () => {
    for (const value of [
      undefined,
      '',
      '0',
      '007',
      '-1',
      '+1',
      '1.5',
      '1e3',
      ' 1',
      '1 ',
      'abc',
      '0x10',
      '2147483648',
      '99999999999',
    ]) {
      expect(parseIntId(value), String(value)).toBeNull()
    }
  })
})
