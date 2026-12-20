import type { APIRequestContext, Page } from '@playwright/test'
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

/** Opens the ticket page and waits for its heading. */
async function openTicket(page: Page, id: number, subject: string) {
  await page.goto(`/tickets/${id}`)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(`#${id} ${subject}`)
  return heading
}

/** The ticket page's "Message" section (the plain-text body). */
function messageSection(page: Page) {
  return page.getByRole('region', { name: 'Message' })
}

test.describe('a valid email becomes a ticket', () => {
  test.use({ storageState: STORAGE_STATE.agent })

  test('the agent sees the new ticket open, unassigned, as a General Question, with the email’s sender and body', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    const senderEmail = email.from
    // Sent in upper case: the ticket keeps the address lowercased.
    const id = await createTicket(webhook, {
      ...email,
      from: email.from.toUpperCase(),
    })

    const heading = await openTicket(page, id, email.subject)
    // The status badge next to the heading.
    await expect(
      heading.locator('..').getByText('Open', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByText(`From ${email.fromName} (${senderEmail})`),
    ).toBeVisible()
    await expect(page.getByLabel('Status', { exact: true })).toHaveValue('open')
    await expect(page.getByLabel('Category', { exact: true })).toHaveValue(
      'general_question',
    )
    await expect(page.getByText('Unassigned', { exact: true })).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Assign to me' }),
    ).toBeVisible()
    await expect(messageSection(page)).toContainText(email.body)
  })

  test('the new ticket is found by its subject in the tickets list, and its row opens it', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    const id = await createTicket(webhook, email)

    await page.goto('/tickets')
    await expect(page.getByRole('heading', { name: 'Tickets' })).toBeVisible()
    await page.getByLabel('Search').fill(email.subject)
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('q') === email.subject,
    )
    await expect(page.getByText('1 ticket', { exact: true })).toBeVisible()

    const row = page.getByRole('row').filter({ hasText: email.subject })
    await expect(row).toHaveCount(1)
    await expect(row).toContainText(`#${id}`)
    await expect(row).toContainText(email.fromName ?? '')
    await expect(row).toContainText(email.from)
    await expect(row).toContainText('Open')
    await expect(row).toContainText('General Question')
    await expect(row).toContainText('Unassigned')

    await row.getByRole('link', { name: email.subject }).click()
    await expect(page).toHaveURL(`/tickets/${id}`)
    await expect(messageSection(page)).toContainText(email.body)
  })
})

test.describe('as the admin', () => {
  test.use({ storageState: STORAGE_STATE.admin })

  test('the admin sees the new ticket unassigned in the assignee select', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail()
    const id = await createTicket(webhook, email)

    await openTicket(page, id, email.subject)
    await expect(page.getByLabel('Assignee', { exact: true })).toHaveValue('')
    await expect(page.getByLabel('Category', { exact: true })).toHaveValue(
      'general_question',
    )
    await expect(messageSection(page)).toContainText(email.body)
  })

  test('without a fromName, the sender’s email address is shown as their name', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail({ fromName: undefined })
    const id = await createTicket(webhook, email)

    await openTicket(page, id, email.subject)
    await expect(
      page.getByText(`From ${email.from} (${email.from})`),
    ).toBeVisible()
  })

  test('a blank fromName counts as missing: the address is shown as the name', async ({
    page,
    webhook,
  }) => {
    const email = newInboundEmail({ fromName: '   ' })
    const id = await createTicket(webhook, email)

    await openTicket(page, id, email.subject)
    await expect(
      page.getByText(`From ${email.from} (${email.from})`),
    ).toBeVisible()
  })

  test('HTML in the email is shown as text and never rendered or run', async ({
    page,
    webhook,
  }) => {
    const dialogs: string[] = []
    page.on('dialog', async (dialog) => {
      dialogs.push(dialog.message())
      await dialog.dismiss()
    })
    const flag = 'xssRan'
    const email = newInboundEmail({
      fromName: '<u>Mallory</u>',
      body: `Hello <b>not bold</b> <img src="x" onerror="window.${flag}=true;alert(1)">`,
      bodyHtml: `<p>Hello</p><script>window.${flag}=true;alert(1)</script><img src="x" onerror="window.${flag}=true;alert(1)">`,
    })
    const id = await createTicket(webhook, email)

    await openTicket(page, id, email.subject)
    await expect(
      page.getByText(`From <u>Mallory</u> (${email.from})`),
    ).toBeVisible()

    const message = messageSection(page)
    await expect(message).toContainText(email.body)
    await expect(message.locator('b, u, img, script')).toHaveCount(0)
    await expect(page.locator('u, img[src="x"]')).toHaveCount(0)
    expect(await page.evaluate((name) => name in window, flag)).toBe(false)
    expect(dialogs).toEqual([])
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
