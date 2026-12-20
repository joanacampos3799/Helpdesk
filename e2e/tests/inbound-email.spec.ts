import type { APIRequestContext } from '@playwright/test'
import type { InboundEmailBody, InboundEmailResult } from './fixtures.js'
import {
  STORAGE_STATE,
  WEBHOOK_SECRET_HEADER,
  countTickets,
  expect,
  newInboundEmail,
  test,
  webhookSecret,
} from './fixtures.js'

// The inbound email webhook (POST /api/inbound-email), called on the test API
// the way the email provider would: no session, the shared secret in the
// X-Webhook-Secret header. Each test sends emails with its own unique subject
// and checks the result as a signed-in user, so it doesn't depend on the
// seeded tickets or on other tests.
//
// Not covered here: the 503 "Webhook is not configured." answer. The e2e API
// always runs with WEBHOOK_SECRET set, so that case is left to the server's
// unit tests (server/src/inbound-email-router.test.ts).

const WEBHOOK = '/api/inbound-email'

/** Posts `email` to the webhook with the right secret, unless one is given. */
function postEmail(
  webhook: APIRequestContext,
  email: InboundEmailBody,
  secret: string | null = webhookSecret(),
) {
  return webhook.post(WEBHOOK, {
    headers: secret === null ? {} : { [WEBHOOK_SECRET_HEADER]: secret },
    data: email,
  })
}

/** Posts `email` with the right secret and returns the new ticket's id. */
async function createTicket(
  webhook: APIRequestContext,
  email: InboundEmailBody,
): Promise<number> {
  const res = await postEmail(webhook, email)
  expect(res.status()).toBe(201)
  const body = (await res.json()) as InboundEmailResult
  expect(body).toEqual({ ticket: { id: expect.any(Number) } })
  return body.ticket.id
}

// What the ticket page shows for a ticket (sender, body, HTML shown as text,
// controls by role...) is covered by the client's component tests
// (client/src/pages/ticket/TicketPage.test.tsx). This test only checks that
// the pieces connect: an email posted to the webhook shows up in the app.
test.describe('a valid email becomes a ticket', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('the email appears in the app as a new open ticket', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    const id = await createTicket(webhook, email)

    await page.goto(`/tickets/${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `#${id} ${email.subject}`,
    )
    await expect(
      page.getByText(`From ${email.fromName} (${email.from})`),
    ).toBeVisible()
    await expect(page.getByLabel('Status', { exact: true })).toHaveValue('open')
    await expect(page.getByRole('region', { name: 'Message' })).toContainText(
      email.body,
    )
  })
})

test.describe('refused requests create no ticket', () => {
  test.use({ storageState: STORAGE_STATE.admin })

  test('without the X-Webhook-Secret header the webhook answers 401', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    const res = await postEmail(webhook, email, null)
    expect(res.status()).toBe(401)
    expect(await res.json()).toEqual({ error: 'Invalid webhook secret.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('with a wrong secret the webhook answers 401', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    for (const secret of ['', 'wrong', `${webhookSecret()}x`]) {
      const res = await postEmail(webhook, email, secret)
      expect(res.status(), `secret "${secret}"`).toBe(401)
      expect(await res.json()).toEqual({ error: 'Invalid webhook secret.' })
    }
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('a signed-in admin’s session without the secret is refused with 401', async ({
    page,
  }) => {
    const email = newInboundEmail()
    // page.request carries the admin's session cookie; sent through the
    // client's /api proxy, like a call from the app in the browser.
    const me = await page.request.get('/api/me')
    expect(me.status(), 'the session is valid').toBe(200)

    const res = await page.request.post(WEBHOOK, { data: email })
    expect(res.status()).toBe(401)
    expect(await res.json()).toEqual({ error: 'Invalid webhook secret.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('the secret is checked before the body: a wrong secret with an invalid body still gets 401', async ({
    webhook,
  }) => {
    const res = await postEmail(
      webhook,
      { ...newInboundEmail(), subject: '' },
      'wrong',
    )
    expect(res.status()).toBe(401)
    expect(await res.json()).toEqual({ error: 'Invalid webhook secret.' })
  })
})

test.describe('invalid emails are refused with 400 and create no ticket', () => {
  test.use({ storageState: STORAGE_STATE.admin })

  test('a blank subject answers 400 "Subject is required."', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail({ subject: '   ' })
    const res = await postEmail(webhook, email)
    expect(res.status()).toBe(400)
    expect(await res.json()).toEqual({ error: 'Subject is required.' })
    // The sender address is unique to this test, so search on it instead.
    expect(await countTickets(page.request, email.from)).toBe(0)
  })

  test('a blank body answers 400 "Body is required."', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail({ body: '  ' })
    const res = await postEmail(webhook, email)
    expect(res.status()).toBe(400)
    expect(await res.json()).toEqual({ error: 'Body is required.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('an invalid from address answers 400', async ({ page, webhook }) => {
    const email = newInboundEmail({ from: 'not-an-email' })
    const res = await postEmail(webhook, email)
    expect(res.status()).toBe(400)
    expect(await res.json()).toEqual({ error: 'Enter a valid email address.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('a body that is not valid JSON answers 400 "Invalid JSON."', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    // Valid JSON cut short, sent as exact bytes.
    const broken = JSON.stringify(email).slice(0, -5)
    const res = await webhook.post(WEBHOOK, {
      headers: {
        [WEBHOOK_SECRET_HEADER]: webhookSecret(),
        'content-type': 'application/json',
      },
      data: Buffer.from(broken, 'utf8'),
    })
    expect(res.status()).toBe(400)
    expect(await res.json()).toEqual({ error: 'Invalid JSON.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })

  test('a request body over 1 MB answers 413 "Request body too large."', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail({ bodyHtml: 'x'.repeat(1_100_000) })
    const res = await postEmail(webhook, email)
    expect(res.status()).toBe(413)
    expect(await res.json()).toEqual({ error: 'Request body too large.' })
    expect(await countTickets(page.request, email.subject)).toBe(0)
  })
})
