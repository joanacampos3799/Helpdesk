// classifyTicket() (the background classification job) against the
// server-test database. pg-boss itself is not started here.
import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { TicketCategory } from '@helpdesk/shared'
import type { ClassifyInput, TicketClassifier } from './ai.ts'
import { classifyTicket } from './classification.ts'
import { resetTestDb, testDb } from './test/db.ts'
import { createTicketFromEmail } from './tickets.ts'

const email = {
  from: 'sam@uni.example',
  subject: 'Charged twice',
  body: 'Please refund me.',
}

/** A classifier that answers `category` and records what it was given. */
function stubClassifier(category: TicketCategory) {
  const calls: ClassifyInput[] = []
  const classify: TicketClassifier = async (input) => {
    calls.push(input)
    return category
  }
  return { classify, calls }
}

const categoryOf = async (id: number) =>
  (await testDb.ticket.findUniqueOrThrow({ where: { id } })).category

beforeEach(() => resetTestDb())
afterAll(() => testDb.$disconnect())

describe('classifyTicket', () => {
  test('saves the category the AI chose for an uncategorized ticket', async () => {
    const id = await createTicketFromEmail(testDb, email, {
      uncategorized: true,
    })
    const { classify, calls } = stubClassifier(TicketCategory.RefundRequest)

    expect(await classifyTicket(testDb, classify, id)).toBe(
      TicketCategory.RefundRequest,
    )
    expect(calls).toEqual([
      expect.objectContaining({
        subject: 'Charged twice',
        body: 'Please refund me.',
      }),
    ])
    expect(await categoryOf(id)).toBe(TicketCategory.RefundRequest)
  })

  test('leaves a category an agent already chose, without calling the AI', async () => {
    const id = await createTicketFromEmail(testDb, email, {
      uncategorized: true,
    })
    await testDb.ticket.update({
      where: { id },
      data: { category: TicketCategory.TechnicalQuestion },
    })
    const { classify, calls } = stubClassifier(TicketCategory.RefundRequest)

    expect(await classifyTicket(testDb, classify, id)).toBeNull()
    expect(calls).toHaveLength(0)
    expect(await categoryOf(id)).toBe(TicketCategory.TechnicalQuestion)
  })

  test('keeps a category an agent chose while the AI was answering', async () => {
    const id = await createTicketFromEmail(testDb, email, {
      uncategorized: true,
    })
    const classify: TicketClassifier = async () => {
      await testDb.ticket.update({
        where: { id },
        data: { category: TicketCategory.TechnicalQuestion },
      })
      return TicketCategory.RefundRequest
    }

    expect(await classifyTicket(testDb, classify, id)).toBeNull()
    expect(await categoryOf(id)).toBe(TicketCategory.TechnicalQuestion)
  })

  test('does nothing for a ticket that no longer exists', async () => {
    const { classify, calls } = stubClassifier(TicketCategory.RefundRequest)
    expect(await classifyTicket(testDb, classify, 999)).toBeNull()
    expect(calls).toHaveLength(0)
  })

  test('rejects when the AI fails, so the job is retried, and leaves the ticket uncategorized', async () => {
    const id = await createTicketFromEmail(testDb, email, {
      uncategorized: true,
    })
    const classify: TicketClassifier = async () => {
      throw new Error('model down')
    }

    await expect(classifyTicket(testDb, classify, id)).rejects.toThrow(
      'model down',
    )
    expect(await categoryOf(id)).toBeNull()
  })
})
