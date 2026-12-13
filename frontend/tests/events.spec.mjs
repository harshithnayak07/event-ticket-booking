import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const eventsPath = '**/api/events'
const featured = {
  id: 17, event_code: 'TEST17', name: 'Piano recital', category: 'Music', venue: 'Concert Hall',
  event_datetime: '2099-08-15T18:00:00Z', ticket_price: '19.95', seats_available: 4,
}

async function session(page, role = 'customer') {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')
  const token = `header.${payload}.signature`
  await page.addInitScript(value => sessionStorage.setItem('stubs.accessToken', value), token)
  await page.route('**/api/auth/me', route => route.fulfill({ json: { id: 1, name: 'Ada', email: 'ada@example.com', role } }))
  return token
}

test('shows live events and sends only the backend search fields, then clears filters', async ({ page }) => {
  const token = await session(page)
  await page.route(eventsPath, route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`)
    return route.fulfill({ json: [featured] })
  })
  await page.route('**/api/events/search?*', route => {
    expect(Object.fromEntries(new URL(route.request().url()).searchParams)).toEqual({
      name: 'Piano', venue: 'Hall', category: 'Music', start_date: '2099-08-01', end_date: '2099-08-30',
      min_price: '10', max_price: '30',
    })
    return route.fulfill({ json: [] })
  })
  await page.goto('/events')
  await expect(page.getByRole('heading', { name: featured.name })).toBeVisible()
  for (const [label, value] of Object.entries({
    'Event name': 'Piano', Venue: 'Hall', Category: 'Music', 'From date': '2099-08-01',
    'To date': '2099-08-30', 'Minimum price': '10', 'Maximum price': '30',
  })) await page.getByLabel(label, { exact: true }).fill(value)
  await page.getByRole('button', { name: 'Search events' }).click()
  await expect(page.getByText('No events match your filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('heading', { name: featured.name })).toBeVisible()
})

test('books a valid quantity, shows the server total, and refreshes available seats', async ({ page }) => {
  await session(page)
  let seats = 4
  let submissions = 0
  await page.route(eventsPath, route => route.fulfill({ json: [
    { ...featured, seats_available: seats },
    { ...featured, id: 18, name: 'Sold out recital', seats_available: 0 },
    { ...featured, id: 19, name: 'Past recital', event_datetime: '2000-01-01T00:00:00Z' },
  ] }))
  await page.route('**/api/events/17/book', route => {
    submissions++
    expect(route.request().postDataJSON()).toEqual({ tickets: 2 })
    seats -= 2
    return route.fulfill({ status: 201, json: {
      id: 1, user_id: 1, event_id: 17, tickets: 2, total_price: '39.90',
      booked_at: '2026-12-13T00:00:00Z', status: 'confirmed',
    } })
  })
  await page.goto('/events')
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Event started' })).toBeDisabled()
  await page.getByRole('button', { name: 'Book tickets' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ticket quantity').fill('5')
  await dialog.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Choose a whole number')
  expect(submissions).toBe(0)
  await dialog.getByLabel('Ticket quantity').fill('2')
  await expect(dialog.getByText('39.90', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(dialog.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('2 seats left')).toBeVisible()
  expect(submissions).toBe(1)
})

test('refreshes after an inventory conflict and expires the session on a later API 401', async ({ page }) => {
  await session(page)
  let seats = 4
  await page.route(eventsPath, route => route.fulfill({ json: [{ ...featured, seats_available: seats }] }))
  await page.route('**/api/events/17/book', route => {
    seats = 1
    return route.fulfill({ status: 409, json: { detail: 'Not enough seats available' } })
  })
  await page.goto('/events')
  await page.getByRole('button', { name: 'Book tickets' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Ticket quantity').fill('2')
  await dialog.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(dialog.getByRole('alert')).toContainText('not enough seats')
  await expect(dialog.getByText('1 seat available')).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await page.route(eventsPath, route => route.fulfill({ status: 401 }))
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toContainText('Your session expired')
})

test('protects routes and keeps event data out of an administrator session', async ({ page }) => {
  await page.goto('/events')
  await expect(page).toHaveURL(/\/login$/)
  await session(page, 'admin')
  await page.goto('/events')
  await expect(page).toHaveURL(/\/admin$/)
})

test('recovers from a failed load and passes axe in the dashboard and modal', async ({ page }) => {
  await session(page)
  let failed = false
  await page.route(eventsPath, route => {
    if (failed) return route.fulfill({ json: [featured] })
    failed = true
    return route.fulfill({ status: 503 })
  })
  await page.goto('/events')
  await expect(page.getByRole('alert')).toContainText('load events')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: featured.name })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.getByRole('button', { name: 'Book tickets' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Book tickets' })).toBeFocused()
})
