// The inbound email schema (from @helpdesk/shared), which email ingestion
// uses to check what it parsed before creating a ticket.
import { describe, expect, test } from 'bun:test'
import { inboundEmailSchema } from '@helpdesk/shared'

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
