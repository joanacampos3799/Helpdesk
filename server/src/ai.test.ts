import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { MockLanguageModelV4 } from 'ai/test'
import {
  REPLY_MAX_LENGTH,
  SenderType,
  TicketCategory,
  TicketStatus,
} from '@helpdesk/shared'
import type { TicketDetail } from '@helpdesk/shared'
import {
  AI_SIGNATURE,
  createOpenAIReplyPolisher,
  createOpenAITicketClassifier,
  createOpenAITicketResolver,
  createOpenAITicketSummarizer,
  createReplyPolisher,
  createTicketClassifier,
  createTicketResolver,
  createTicketSummarizer,
  POLISH_MODEL_ID,
  SIGN_OFF,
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

const ticket: TicketDetail = {
  id: 7,
  subject: 'Refund for the summer course',
  status: TicketStatus.Open,
  category: TicketCategory.RefundRequest,
  senderEmail: 'lena@uni.example',
  senderName: 'Lena Park',
  assignedTo: null,
  body: 'I paid twice for the summer course.',
  bodyHtml: '<p>I paid twice</p>',
  replies: [
    {
      id: 1,
      senderType: SenderType.Agent,
      body: 'Please send the receipts.',
      bodyHtml: null,
      createdAt: '2026-12-21T10:00:00.000Z',
    },
    {
      id: 2,
      senderType: SenderType.Student,
      body: 'Here they are.',
      bodyHtml: null,
      createdAt: '2026-12-22T10:00:00.000Z',
    },
  ],
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
}

describe('createTicketSummarizer', () => {
  test("answers the model's text, trimmed", async () => {
    const summarize = createTicketSummarizer(
      mockModel('\n  Lena paid twice; receipts sent.  \n'),
    )
    expect(await summarize(ticket)).toBe('Lena paid twice; receipts sent.')
  })

  test('rejects with the error when the model fails', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error('model down')
      },
    })
    await expect(createTicketSummarizer(model)(ticket)).rejects.toThrow(
      'model down',
    )
  })

  test('sends instructions, the ticket and every reply in order with its sender, as plain text', async () => {
    const model = mockModel('ok')
    await createTicketSummarizer(model)(ticket)

    expect(model.doGenerateCalls).toHaveLength(1)
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('summarise support tickets')
    expect(prompt).toContain('<subject>Refund for the summer course</subject>')
    expect(prompt).toContain('<student_name>Lena Park</student_name>')
    expect(prompt).toContain('I paid twice for the summer course.')
    expect(prompt).not.toContain('<p>')
    const agent = prompt.indexOf(
      '<reply from=\\"agent\\" date=\\"2026-12-21T10:00:00.000Z\\">Please send the receipts.</reply>',
    )
    const student = prompt.indexOf(
      '<reply from=\\"student\\" date=\\"2026-12-22T10:00:00.000Z\\">Here they are.</reply>',
    )
    expect(agent).toBeGreaterThan(-1)
    expect(student).toBeGreaterThan(agent)
  })

  test('says when there are no replies yet', async () => {
    const model = mockModel('ok')
    await createTicketSummarizer(model)({ ...ticket, replies: [] })
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('(no replies yet)')
  })

  test('cuts each message to 4,000 characters', async () => {
    const model = mockModel('ok')
    await createTicketSummarizer(model)({
      ...ticket,
      body: 'a'.repeat(4_000) + 'CUT-1',
      replies: [{ ...ticket.replies[0]!, body: 'c'.repeat(4_000) + 'CUT-2' }],
    })
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('a'.repeat(4_000))
    expect(prompt).not.toContain('CUT-1')
    expect(prompt).toContain('c'.repeat(4_000))
    expect(prompt).not.toContain('CUT-2')
  })

  test('keeps the newest replies of a long thread and says how many older ones are left out', async () => {
    const model = mockModel('ok')
    const replies = Array.from({ length: 20 }, (_, i) => ({
      ...ticket.replies[0]!,
      id: i + 1,
      body: `reply-${i + 1}:` + 'x'.repeat(3_000),
    }))
    await createTicketSummarizer(model)({ ...ticket, replies })
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('reply-20:')
    expect(prompt).not.toContain('reply-1:')
    const kept = replies.filter((r) =>
      prompt.includes(`${r.body.split(':')[0]}:`),
    )
    expect(kept.length).toBeGreaterThan(0)
    expect(prompt).toContain(`(${20 - kept.length} older replies left out)`)
  })
})

describe('createOpenAITicketSummarizer', () => {
  test('is undefined without an API key', () => {
    expect(createOpenAITicketSummarizer(undefined)).toBeUndefined()
    expect(createOpenAITicketSummarizer('')).toBeUndefined()
  })

  test('is a summarizer with a key', () => {
    expect(createOpenAITicketSummarizer('sk-test')).toBeFunction()
  })
})

describe('createTicketClassifier', () => {
  const email = { subject: 'Charged twice', body: 'Please refund me.' }

  test('answers the category the model chose', async () => {
    const model = mockModel(
      JSON.stringify({ result: TicketCategory.RefundRequest }),
    )
    expect(await createTicketClassifier(model)(email)).toBe(
      TicketCategory.RefundRequest,
    )
  })

  test('asks for one of the categories, with the email in the prompt', async () => {
    const model = mockModel(
      JSON.stringify({ result: TicketCategory.GeneralQuestion }),
    )
    await createTicketClassifier(model)({
      subject: 'Charged twice',
      body: 'Please refund me.' + 'x'.repeat(5_000) + 'END',
    })
    expect(model.doGenerateCalls).toHaveLength(1)
    const call = model.doGenerateCalls[0]!
    expect(JSON.stringify(call.responseFormat)).toContain(
      JSON.stringify(Object.values(TicketCategory)),
    )
    const prompt = JSON.stringify(call.prompt)
    expect(prompt).toContain('<subject>Charged twice</subject>')
    expect(prompt).toContain('Please refund me.')
    // The body is cut, like the polish context.
    expect(prompt).not.toContain('END')
  })

  test('rejects an answer that is not a category', async () => {
    const model = mockModel(JSON.stringify({ result: 'spam' }))
    await expect(createTicketClassifier(model)(email)).rejects.toThrow()
  })

  test('rejects when the model fails', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error('model down')
      },
    })
    await expect(createTicketClassifier(model)(email)).rejects.toThrow(
      'model down',
    )
  })
})

describe('createOpenAITicketClassifier', () => {
  test('is undefined without an API key', () => {
    expect(createOpenAITicketClassifier(undefined)).toBeUndefined()
    expect(createOpenAITicketClassifier('')).toBeUndefined()
  })

  test('is a classifier with a key', () => {
    expect(createOpenAITicketClassifier('sk-test')).toBeFunction()
  })
})

describe('createTicketResolver', () => {
  const knowledgeBase =
    '## Passwords\nClick **Forgot Password** on the login page.'
  const email = {
    subject: 'Forgot my password',
    body: 'How do I reset it?',
    senderName: 'Sam',
  }
  const answer = (resolved: boolean, reply: string) =>
    mockModel(JSON.stringify({ resolved, reply }))

  test('answers the reply, signed, when the model resolved the ticket', async () => {
    const model = answer(true, '  Hi Sam, click Forgot Password.  ')
    expect(await createTicketResolver(model, knowledgeBase)(email)).toBe(
      `Hi Sam, click Forgot Password.\n\n${SIGN_OFF}\n${AI_SIGNATURE}`,
    )
  })

  test('answers null when the model hands the ticket to an agent', async () => {
    const model = answer(false, '')
    expect(await createTicketResolver(model, knowledgeBase)(email)).toBeNull()
  })

  test('answers null for an empty or too long reply', async () => {
    for (const reply of ['   ', 'x'.repeat(REPLY_MAX_LENGTH)]) {
      const model = answer(true, reply)
      expect(await createTicketResolver(model, knowledgeBase)(email)).toBeNull()
    }
  })

  test('sends the knowledge base and the email, cut like the other prompts', async () => {
    const model = answer(false, '')
    await createTicketResolver(
      model,
      knowledgeBase,
    )({
      ...email,
      body: 'How do I reset it?' + 'x'.repeat(5_000) + 'END',
    })
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain('<knowledge_base>')
    expect(prompt).toContain('Click **Forgot Password** on the login page.')
    expect(prompt).toContain('<student_name>Sam</student_name>')
    expect(prompt).toContain('<subject>Forgot my password</subject>')
    expect(prompt).not.toContain('END')
  })

  test('rejects an answer that does not match the schema', async () => {
    const model = mockModel(JSON.stringify({ resolved: 'yes' }))
    await expect(
      createTicketResolver(model, knowledgeBase)(email),
    ).rejects.toThrow()
  })
})

describe('createOpenAITicketResolver', () => {
  test('is undefined without an API key or a knowledge base', () => {
    expect(createOpenAITicketResolver(undefined, 'kb')).toBeUndefined()
    expect(createOpenAITicketResolver('', 'kb')).toBeUndefined()
    expect(createOpenAITicketResolver('sk-test', undefined)).toBeUndefined()
    expect(createOpenAITicketResolver('sk-test', '  \n')).toBeUndefined()
  })

  test('is a resolver with both', () => {
    expect(createOpenAITicketResolver('sk-test', 'kb')).toBeFunction()
  })
})
