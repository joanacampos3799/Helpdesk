import type { InboundEmailResult } from './fixtures.js'
import {
  STORAGE_STATE,
  WEBHOOK_SECRET_HEADER,
  expect,
  newInboundEmail,
  test,
  webhookSecret,
} from './fixtures.js'

// One "the pieces connect" test: an email posted to the webhook on the test
// API, the way the email provider would (no session, the shared secret in the
// X-Webhook-Secret header), shows up in the app. The webhook's refusals (401,
// 400, 413, 503) are covered by the server tests
// (server/src/inbound-email-router.test.ts), and what the ticket page shows
// by the component tests (client/src/pages/ticket/TicketPage.test.tsx).
test.use({ storageState: STORAGE_STATE.agent })

test('an email sent to the webhook appears in the app as a new open ticket', async ({
  page,
  webhook,
}) => {
  const email = newInboundEmail()
  const res = await webhook.post('/api/inbound-email', {
    headers: { [WEBHOOK_SECRET_HEADER]: webhookSecret() },
    data: email,
  })
  expect(res.status()).toBe(201)
  const { ticket } = (await res.json()) as InboundEmailResult

  await page.goto(`/tickets/${ticket.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    `#${ticket.id} ${email.subject}`,
  )
  await expect(
    page.getByText(`From ${email.fromName} (${email.from})`),
  ).toBeVisible()
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('open')
  await expect(page.getByRole('region', { name: 'Message' })).toContainText(
    email.body,
  )
})
