import { createApp } from './app.ts'
import { auth, checkDatabase, prisma } from './db.ts'

const port = Number(process.env.PORT ?? 3000)

const server = createApp({ checkDatabase, auth }).listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`)
})

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  server.close()
  await prisma.$disconnect()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
