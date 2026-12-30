import { describe, expect, test } from 'bun:test'
import { MockLanguageModelV4 } from 'ai/test'
import { createOpenAIReplyPolisher, createReplyPolisher } from './ai.ts'

/** A model that answers `text` and records what it was asked. */
function mockModel(text: string) {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: undefined },
      usage: {
        inputTokens: {
          total: 10,
          noCache: 10,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: 5, text: 5, reasoning: undefined },
      },
      warnings: [],
    }),
  })
}

const context = {
  subject: 'Cannot log in',
  senderName: 'Lena Park',
  message: 'My password does not work.',
}

describe('createReplyPolisher', () => {
  test("answers the model's text, trimmed", async () => {
    const polish = createReplyPolisher(
      mockModel('\n  Hi Lena, try again now.  \n'),
    )
    expect(await polish('try again', context)).toBe('Hi Lena, try again now.')
  })

  test('sends instructions, the ticket as context and the draft', async () => {
    const model = mockModel('ok')
    await createReplyPolisher(model)('i reset ur password', context)

    expect(model.doGenerateCalls).toHaveLength(1)
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('support agents')
    expect(prompt).toContain('<subject>Cannot log in</subject>')
    expect(prompt).toContain('<student_name>Lena Park</student_name>')
    expect(prompt).toContain('My password does not work.')
    expect(prompt).toContain('<draft_reply>i reset ur password</draft_reply>')
  })

  test("sends at most 4,000 characters of the student's message", async () => {
    const model = mockModel('ok')
    await createReplyPolisher(model)('hi', {
      ...context,
      message: 'a'.repeat(4_000) + 'b',
    })
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('a'.repeat(4_000))
    expect(prompt).not.toContain('ab')
  })
})

describe('createOpenAIReplyPolisher', () => {
  test('is undefined without an API key', () => {
    expect(createOpenAIReplyPolisher(undefined)).toBeUndefined()
    expect(createOpenAIReplyPolisher('')).toBeUndefined()
  })

  test('is a polisher with a key', () => {
    expect(createOpenAIReplyPolisher('sk-test')).toBeFunction()
  })
})
