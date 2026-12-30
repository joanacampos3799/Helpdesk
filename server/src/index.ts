import {
  createOpenAIReplyPolisher,
  createOpenAITicketClassifier,
  createOpenAITicketResolver,
  createOpenAITicketSummarizer,
} from './ai.ts'
import { createApp } from './app.ts'
import { auth, checkDatabase, prisma } from './db.ts'
import { openStaleTickets } from './auto-resolve.ts'
import { startBackgroundJobs } from './jobs.ts'

const port = Number(process.env.PORT ?? 3000)

/** How often tickets stuck with the AI are looked for, in ms. */
const STALE_SWEEP_MS = 60_000

/** TRUST_PROXY: unset = no proxy; a number = proxy hops; otherwise proxy addresses/subnets. */
function parseTrustProxy(value: string | undefined): number | string | false {
  if (!value) return false
  return /^\d+$/.test(value) ? Number(value) : value
}

/**
 * The knowledge base new tickets are answered from: KNOWLEDGE_BASE_PATH, or
 * server/knowledge-base.md. Undefined (with a warning) if it can't be read.
 */
async function loadKnowledgeBase(): Promise<string | undefined> {
  const path =
    process.env.KNOWLEDGE_BASE_PATH || `${import.meta.dir}/../knowledge-base.md`
  const file = Bun.file(path)
  if (!(await file.exists())) {
    console.warn(
      `No knowledge base at ${path}: new tickets are not auto-resolved.`,
    )
    return undefined
  }
  return file.text()
}

const apiKey = process.env.OPENAI_API_KEY
// Unset or empty OPENAI_API_KEY: no background classification (new tickets
// keep the default category) and no auto-resolve.
const classify = createOpenAITicketClassifier(apiKey)
const resolve = apiKey
  ? createOpenAITicketResolver(apiKey, await loadKnowledgeBase())
  : undefined
const backgroundJobs =
  classify || resolve
    ? await startBackgroundJobs({
        // Checked by db.ts, which throws when it is missing.
        connectionString: process.env.DATABASE_URL!,
        db: prisma,
        classify,
        resolve,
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
  polishReply: createOpenAIReplyPolisher(apiKey),
  // Unset or empty: the ticket "Summarize" endpoint answers 503.
  summarizeTicket: createOpenAITicketSummarizer(apiKey),
  queueClassification: backgroundJobs?.queueClassification,
  queueAutoResolve: backgroundJobs?.queueAutoResolve,
})

/** Opens tickets stuck in an AI status (see `openStaleTickets`). */
async function sweepStaleTickets() {
  try {
    const opened = await openStaleTickets(prisma)
    if (opened > 0) console.log(`Opened ${opened} ticket(s) stuck with the AI`)
  } catch (err) {
    console.error('Could not open tickets stuck with the AI', err)
  }
}
// Also without a key: tickets left new or processing when it was removed.
await sweepStaleTickets()
const staleSweep = setInterval(() => void sweepStaleTickets(), STALE_SWEEP_MS)

const server = app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`)
})

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  server.close()
  clearInterval(staleSweep)
  // Lets running AI jobs finish (up to pg-boss's 30 s timeout).
  await backgroundJobs?.stop()
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
