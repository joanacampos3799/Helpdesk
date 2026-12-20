// Adds sample tickets, for trying the ticket pages before email ingestion
// exists:
//   bun run db:seed:tickets   (from server/, uses DATABASE_URL in server/.env)
//
// Skips if there are tickets already. Assigns some tickets to the admin and
// the first agent, if they exist (run `bun run db:seed` first for the admin).
import { Role, TicketCategory, TicketStatus } from '@helpdesk/shared'
import type { Db } from './prisma.ts'

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

/** A plain-text body as simple email HTML: one paragraph per blank line. */
const toHtml = (text: string) =>
  text
    .split('\n\n')
    .map(
      (paragraph) => `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`,
    )
    .join('\n')

interface Sample {
  subject: string
  category: TicketCategory | null
  body: string
}

const samples: Sample[] = [
  {
    subject: 'Cannot log in to the student portal',
    category: TicketCategory.TechnicalQuestion,
    body: 'Hi,\n\nSince yesterday I get "invalid credentials" when I log in to the student portal, even after resetting my password. Can you help?\n\nThanks',
  },
  {
    subject: 'Refund for the cancelled photography workshop',
    category: TicketCategory.RefundRequest,
    body: 'Hello,\n\nThe photography workshop on 12 March was cancelled. I paid 45 EUR for it. How do I get a refund?',
  },
  {
    subject: 'When does enrolment for the second semester open?',
    category: TicketCategory.GeneralQuestion,
    body: 'Hi, when can I enrol in second-semester courses?',
  },
  {
    subject: 'Wi-Fi keeps disconnecting in the library',
    category: TicketCategory.TechnicalQuestion,
    body: 'The eduroam Wi-Fi drops every few minutes on the second floor of the library. My laptop works fine elsewhere.',
  },
  {
    subject: 'Charged twice for my tuition instalment',
    category: TicketCategory.RefundRequest,
    body: 'Hello,\n\nMy bank statement shows the January instalment twice (2 x 350 EUR). Please refund the duplicate.\n\nRegards',
  },
  {
    subject: 'Question about my exam timetable',
    category: null,
    body: 'Two of my exams are scheduled at the same time on 20 June. What should I do?',
  },
  {
    subject: 'How do I get a student card replacement?',
    category: TicketCategory.GeneralQuestion,
    body: 'I lost my student card. How can I get a new one, and is there a fee?',
  },
  {
    subject: 'Moodle course not showing up',
    category: TicketCategory.TechnicalQuestion,
    body: 'I enrolled in "Statistics II" last week, but the course does not appear in Moodle.',
  },
  {
    subject: 'Accommodation deposit',
    category: null,
    body: 'I moved out of the residence in July and have not received my deposit back yet.',
  },
  {
    subject: 'Certificate of enrolment for my visa',
    category: TicketCategory.GeneralQuestion,
    body: 'I need a certificate of enrolment in English for my visa appointment next week. How can I request one?',
  },
]

const students = [
  ['Maria Silva', 'maria.silva'],
  ['Tom Becker', 'tom.becker'],
  ['Aisha Khan', 'aisha.khan'],
  ['Lucas Moreau', 'lucas.moreau'],
  ['Sofia Rossi', 'sofia.rossi'],
  ['Jonas Berg', 'jonas.berg'],
  ['Emma Novak', 'emma.novak'],
  ['Diego Ortega', 'diego.ortega'],
] as const

const TICKET_COUNT = 40

/** Inserts the sample tickets unless there are tickets already. */
export async function seedTickets(db: Db): Promise<number> {
  if ((await db.ticket.count()) > 0) return 0

  const staff = await db.user.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true },
  })
  const admin = staff.find((user) => user.role === Role.Admin)
  const agent = staff.find((user) => user.role === Role.Agent)

  const statuses = [
    TicketStatus.Open,
    TicketStatus.Open,
    TicketStatus.Resolved,
    TicketStatus.Closed,
  ]
  // Spread over the last 40 days, oldest first, at deterministic times.
  const start = Date.now() - TICKET_COUNT * 24 * 60 * 60 * 1000

  for (let i = 0; i < TICKET_COUNT; i++) {
    const sample = samples[i % samples.length]!
    const [name, handle] = students[i % students.length]!
    const senderEmail = `${handle}${i >= students.length ? i : ''}@uni.example`
    const status = statuses[i % statuses.length]!
    const createdAt = new Date(
      start + i * 24 * 60 * 60 * 1000 + (i % 9) * 3_600_000,
    )
    const assignedToId =
      i % 3 === 0
        ? (agent?.id ?? null)
        : i % 7 === 0
          ? (admin?.id ?? null)
          : null

    await db.ticket.create({
      data: {
        subject: sample.subject,
        status,
        category: sample.category,
        senderEmail,
        senderName: name,
        body: sample.body,
        // Half the sample emails also have an HTML version, as most do.
        bodyHtml: i % 2 === 0 ? toHtml(sample.body) : null,
        assignedToId,
        createdAt,
        // Handled tickets were last changed a little after they came in.
        updatedAt:
          status === TicketStatus.Open
            ? createdAt
            : new Date(createdAt.getTime() + 95 * 60_000),
      },
    })
  }
  return TICKET_COUNT
}

if (import.meta.main) {
  const { prisma } = await import('./db.ts')
  try {
    const count = await seedTickets(prisma)
    console.log(
      count
        ? `Created ${count} sample tickets.`
        : 'There are tickets already, nothing to do.',
    )
  } finally {
    await prisma.$disconnect()
  }
}
