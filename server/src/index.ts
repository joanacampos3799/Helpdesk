import {
  createOpenAIReplyPolisher,
  createOpenAITicketClassifier,
  createOpenAITicketSummarizer,
} from './ai.ts'
import { createApp } from './app.ts'
import { startClassificationJobs } from './classification.ts'
import { auth, checkDatabase, prisma } from './db.ts'

const port = Number(process.env.PORT ?? 3000)

/** TRUST_PROXY: unset = no proxy; a number = proxy hops; otherwise proxy addresses/subnets. */
function parseTrustProxy(value: string | undefined): number | string | false {
  if (!value) return false
  return /^\d+$/.test(value) ? Number(value) : value
}

// Unset or empty OPENAI_API_KEY: no background classification; new tickets
// keep the default category.
const classify = createOpenAITicketClassifier(process.env.OPENAI_API_KEY)
const classificationJobs = classify
  ? await startClassificationJobs({
      // Checked by db.ts, which throws when it is missing.
      connectionString: process.env.DATABASE_URL!,
      db: prisma,
      classify,
    })
  : undefined

const app = createApp({
  checkDatabase,
  auth,
  db: prisma,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  // Empty counts as unset: the webhook then answers 503.
  webhookSecret: process.env.WEBHOOK_SECRET || undefined,
  // Unset or empty: the reply "Polish" endpoint answers 503.
  polishReply: createOpenAIReplyPolisher(process.env.OPENAI_API_KEY),
  // Unset or empty: the ticket "Summarize" endpoint answers 503.
  summarizeTicket: createOpenAITicketSummarizer(process.env.OPENAI_API_KEY),
  queueClassification: classificationJobs?.queue,
})

const server = app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`)
})

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  server.close()
  // Lets a running classification finish (up to pg-boss's 30 s timeout).
  await classificationJobs?.stop()
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
