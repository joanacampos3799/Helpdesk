import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { MockLanguageModelV4 } from 'ai/test'
import {
  createOpenAIReplyPolisher,
  createReplyPolisher,
  POLISH_MODEL_ID,
  signReply,
} from './ai.ts'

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
  agentName: ' Bo Agent ',
}

describe('signReply', () => {
  test('adds a blank line, the sign-off and the name under the text', () => {
    expect(signReply('Hi Lena,\n\nTry again now.', 'Bo Agent')).toBe(
      'Hi Lena,\n\nTry again now.\n\nBest regards,\nBo Agent',
    )
  })

  test('leaves an empty text empty, so an empty answer is not just a signature', () => {
    expect(signReply('', 'Bo Agent')).toBe('')
  })
})

describe('createReplyPolisher', () => {
  test('rejects with the error when the model fails', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error('model down')
      },
    })
    await expect(createReplyPolisher(model)('hi', context)).rejects.toThrow(
      'model down',
    )
  })

  test("answers the model's text, trimmed and signed with the agent's name", async () => {
    const polish = createReplyPolisher(
      mockModel('\n  Hi Lena, try again now.  \n'),
    )
    expect(await polish('try again', context)).toBe(
      'Hi Lena, try again now.\n\nBest regards,\nBo Agent',
    )
  })

  test('answers an empty text, unsigned, when the model answers nothing', async () => {
    const polish = createReplyPolisher(mockModel('  \n '))
    expect(await polish('try again', context)).toBe('')
  })

  test('tells the model to leave out any sign-off, since one is added', async () => {
    const model = mockModel('ok')
    await createReplyPolisher(model)('Thanks,\nBo', context)
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('a signature is added afterwards')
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
  let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>> | undefined
  afterEach(() => {
    fetchSpy?.mockRestore()
    fetchSpy = undefined
  })

  test(`calls OpenAI's ${POLISH_MODEL_ID} with the API key`, async () => {
    const requests: { url: string; init: RequestInit | undefined }[] = []
    // Answer 400 so nothing is retried; the request is what is checked.
    fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      requests.push({ url: String(url), init })
      return Response.json(
        { error: { message: 'stubbed', type: 'invalid_request_error' } },
        { status: 400 },
      )
    }) as typeof fetch)

    const polish = createOpenAIReplyPolisher('sk-test-key')!
    await expect(polish('hi', context)).rejects.toThrow()

    expect(requests).toHaveLength(1)
    const [{ url, init }] = requests as [(typeof requests)[number]]
    expect(url).toStartWith('https://api.openai.com/v1/')
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer sk-test-key',
    )
    expect(JSON.parse(String(init?.body)).model).toBe(POLISH_MODEL_ID)
  })

  test('is undefined without an API key', () => {
    expect(createOpenAIReplyPolisher(undefined)).toBeUndefined()
    expect(createOpenAIReplyPolisher('')).toBeUndefined()
  })

  test('is a polisher with a key', () => {
    expect(createOpenAIReplyPolisher('sk-test')).toBeFunction()
  })
})
