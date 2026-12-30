// The inbound email schema (from @helpdesk/shared), which email ingestion
// uses to check what it parsed before creating a ticket.
import { describe, expect, test } from 'bun:test'
import {
  EMAIL_BODY_MAX_LENGTH,
  EMAIL_FROM_NAME_MAX_LENGTH,
  EMAIL_HTML_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  inboundEmailSchema,
} from '@helpdesk/shared'

const valid = {
  from: 'sam@uni.example',
  fromName: 'Sam Student',
  subject: 'Cannot log in',
  body: 'Hi,\n\nI cannot log in.',
  bodyHtml: '<p>Hi,</p><p>I cannot log in.</p>',
}

describe('inboundEmailSchema', () => {
  test('accepts a full email', () => {
    expect(inboundEmailSchema.parse(valid)).toEqual(valid)
  })

  test('fromName and bodyHtml are optional', () => {
    const { fromName: _name, bodyHtml: _html, ...required } = valid
    expect(inboundEmailSchema.parse(required)).toEqual(required)
  })

  test('trims the subject, body and name; a blank name counts as missing', () => {
    const parsed = inboundEmailSchema.parse({
      ...valid,
      fromName: '   ',
      subject: '  Cannot log in  ',
      body: '\n Hi \n',
    })
    expect(parsed.fromName).toBeUndefined()
    expect(parsed.subject).toBe('Cannot log in')
    expect(parsed.body).toBe('Hi')
  })

  const maxLengths = [
    ['fromName', EMAIL_FROM_NAME_MAX_LENGTH, 'Sender name'],
    ['subject', EMAIL_SUBJECT_MAX_LENGTH, 'Subject'],
    ['body', EMAIL_BODY_MAX_LENGTH, 'Body'],
    ['bodyHtml', EMAIL_HTML_MAX_LENGTH, 'HTML body'],
  ] as const

  test.each(maxLengths)('accepts a %s of %i characters', (field, max) => {
    const value = 'x'.repeat(max)
    expect(inboundEmailSchema.parse({ ...valid, [field]: value })[field]).toBe(
      value,
    )
  })

  test.each(maxLengths)(
    'rejects a %s of %i characters plus one',
    (field, max, label) => {
      const result = inboundEmailSchema.safeParse({
        ...valid,
        [field]: 'x'.repeat(max + 1),
      })
      expect(result.error?.issues[0]?.message).toBe(
        `${label} must be at most ${max} characters.`,
      )
    },
  )

  test('checks the length after trimming', () => {
    const subject = ` ${'x'.repeat(EMAIL_SUBJECT_MAX_LENGTH)} `
    expect(inboundEmailSchema.safeParse({ ...valid, subject }).success).toBe(
      true,
    )
  })

  test.each([
    ['a missing from', { from: undefined }],
    ['an invalid from', { from: 'not-an-email' }],
    ['an empty subject', { subject: '' }],
    ['a blank subject', { subject: '   ' }],
    ['a missing subject', { subject: undefined }],
    ['an empty body', { body: '' }],
    ['a blank body', { body: ' \n ' }],
    ['a missing body', { body: undefined }],
    ['a non-string bodyHtml', { bodyHtml: 42 }],
  ])('rejects %s', (_case, change) => {
    expect(inboundEmailSchema.safeParse({ ...valid, ...change }).success).toBe(
      false,
    )
  })
})
