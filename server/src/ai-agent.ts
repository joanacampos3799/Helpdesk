import { AI_AGENT_ID, Role } from '@helpdesk/shared'
import type { Db } from './prisma.ts'

/** The AI agent's display name. */
export const AI_AGENT_NAME = 'AI'

/** The AI agent's address: `.invalid` can never receive mail. */
export const AI_AGENT_EMAIL = 'ai@helpdesk.invalid'

/** What `ensureAiAgent` found or did. */
export type EnsureAiAgentResult = 'created' | 'exists' | 'deleted'

/**
 * Creates the AI agent if it doesn't exist: a user with the fixed id
 * `AI_AGENT_ID`, role agent, and no credential account, so nobody can sign
 * in as it. Leaves an existing one as it is ('exists'), and a soft-deleted one
 * deleted ('deleted'). Used by `bun run db:seed:ai`.
 */
export async function ensureAiAgent(db: Db): Promise<EnsureAiAgentResult> {
  const existing = await db.user.findUnique({
    where: { id: AI_AGENT_ID },
    select: { deletedAt: true },
  })
  if (existing) return existing.deletedAt ? 'deleted' : 'exists'
  await db.user.create({
    data: {
      id: AI_AGENT_ID,
      name: AI_AGENT_NAME,
      email: AI_AGENT_EMAIL,
      emailVerified: true,
      role: Role.Agent,
    },
  })
  return 'created'
}

/**
 * `AI_AGENT_ID` if the AI agent exists and isn't deleted, otherwise null
 * (not seeded: tickets the AI works on stay unassigned).
 */
export async function findAiAgentId(db: Db): Promise<string | null> {
  const agent = await db.user.findUnique({
    where: { id: AI_AGENT_ID },
    select: { deletedAt: true },
  })
  return agent && !agent.deletedAt ? AI_AGENT_ID : null
}
