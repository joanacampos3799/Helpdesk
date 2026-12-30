// Creates the AI agent: the user named "AI" that new tickets are assigned to
// while the AI tries to auto-resolve them. Has no password, so nobody can sign
// in as it. Safe to run again: an existing AI agent is left as it is.
// Run with: bun run db:seed:ai
import { AI_AGENT_EMAIL, ensureAiAgent } from './ai-agent.ts'
import { prisma } from './db.ts'

try {
  const result = await ensureAiAgent(prisma)
  if (result === 'created')
    console.log(`Created the AI agent (${AI_AGENT_EMAIL}).`)
  else if (result === 'exists')
    console.log('The AI agent already exists, nothing to do.')
  else {
    console.error(
      'The AI agent was deleted; it was not restored. New tickets stay unassigned while the AI works on them.',
    )
    process.exitCode = 1
  }
} finally {
  await prisma.$disconnect()
}
