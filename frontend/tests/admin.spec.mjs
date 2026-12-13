import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const event = {
  id: 17, event_code: 'RECITAL', name: 'Piano recital', venue: 'Main Hall',
  category: 'Music', event_datetime: '2099-07-01T18:00:00Z', ticket_price: '19.95', seats_available: 4,
}

async function identity(page, role = 'admin') {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')
  await page.addInitScript(token => sessionStorage.setItem('stubs.accessToken', token), `header.${payload}.signature`)
  await page.route('**/api/auth/me', route => route.fulfill({ json: { id: 4, name: 'Ada', email: 'ada@example.com', role } }))
}

test('loads event management and respects the verified admin role', async ({ page }) => {
  await identity(page)
  await page.route('**/api/events/search', route => route.fulfill({ json: [event] }))
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Manage events' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Events' })).toContainText('Piano recital')
})

test('creates, edits, adds seats and deletes with real request shapes and refreshes', async ({ page }) => {
  await identity(page)
  let items = []
  await page.route('**/api/events/search', route => route.fulfill({ json: items }))
  await page.route('**/api/events', route => {
    expect(route.request().method()).toBe('POST')
    const body = route.request().postDataJSON()
    expect(body).toMatchObject({ event_code: 'RECITAL', name: 'Piano recital', venue: 'Main Hall', category: 'Music', ticket_price: '19.95', seats_available: 4 })
    expect(body.event_datetime).toMatch(/Z$/)
    items = [{ ...body, id: 17 }]
    return route.fulfill({ status: 201, json: items[0] })
  })
  await page.route('**/api/events/17', route => {
    if (route.request().method() === 'DELETE') {
      items = []
      return route.fulfill({ status: 204 })
    }
    expect(route.request().method()).toBe('PUT')
    items = [{ ...route.request().postDataJSON(), id: 17 }]
    return route.fulfill({ json: items[0] })
  })
  await page.route('**/api/events/17/add-seats', route => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual({ seats: 3 })
    items = [{ ...items[0], seats_available: 7 }]
    return route.fulfill({ json: items[0] })
  })
  await page.goto('/admin')
  await expect(page.getByText('No events have been created.')).toBeVisible()
  await page.getByRole('button', { name: 'Create event' }).click()
  const dialog = page.getByRole('dialog')
  for (const [label, value] of Object.entries({
    'Event code': 'RECITAL', 'Event name': 'Piano recital', Venue: 'Main Hall', Category: 'Music',
    'Event date and time': '2099-07-01T18:00', 'Ticket price': '19.95', 'Available seats': '4',
  })) await dialog.getByLabel(label, { exact: true }).fill(value)
  await dialog.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByRole('table')).toContainText('Piano recital')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(dialog.getByLabel('Event code')).toHaveValue('RECITAL')
  await dialog.getByLabel('Event name').fill('Evening recital')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('table')).toContainText('Evening recital')
  await page.getByRole('button', { name: 'Add seats' }).click()
  await dialog.getByLabel('Seats to add').fill('3')
  await dialog.getByRole('button', { name: 'Add seats' }).click()
  await expect(page.getByRole('cell', { name: '7', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await dialog.getByRole('button', { name: 'Delete event', exact: true }).click()
  await expect(page.getByText('No events have been created.')).toBeVisible()
})

test('filters events, validates input and reports duplicate codes and deletion conflicts', async ({ page }) => {
  await identity(page)
  await page.route('**/api/events/search**', route => route.fulfill({ json: [event] }))
  await page.route('**/api/events/17', route => route.fulfill({ status: 409 }))
  await page.goto('/admin')
  await page.getByLabel('Category', { exact: true }).fill('Music')
  const searched = page.waitForRequest(request => new URL(request.url()).searchParams.get('category') === 'Music')
  await page.getByRole('button', { name: 'Search events' }).click()
  await searched
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Event name').fill(' ')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Complete all event fields.')
  await dialog.getByLabel('Event name').fill('Piano recital')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('That event code is already in use.')
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await dialog.getByRole('button', { name: 'Delete event', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('This event has bookings and cannot be deleted.')
})

test('blocks anonymous and customer access without requesting the admin list', async ({ page }) => {
  let requests = 0
  await page.route('**/api/events/search**', route => { requests++; return route.fulfill({ json: [] }) })
  await page.route('**/api/events', route => route.fulfill({ json: [] }))
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await identity(page, 'customer')
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/events$/)
  expect(requests).toBe(0)
})

test('recovers from list failure and passes axe on the table and dialog', async ({ page }) => {
  await identity(page)
  let calls = 0
  await page.route('**/api/events/search', route => ++calls === 1 ? route.fulfill({ status: 503 }) : route.fulfill({ json: [event] }))
  await page.goto('/admin')
  await expect(page.getByRole('alert')).toContainText('load events')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Create event' })).toBeFocused()
})
