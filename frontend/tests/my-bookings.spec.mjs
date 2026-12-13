import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const endpoint = '**/api/bookings/me'
const record = {
  id: 27, user_id: 4, event_id: 13, tickets: 2, total_price: '39.98', status: 'confirmed',
  booked_at: '2026-01-01T10:00:00Z',
  event: { name: 'Piano recital', venue: 'Main Hall', category: 'Music', event_datetime: '2099-07-01T18:00:00Z' },
}

async function customer(page) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')
  const token = `header.${payload}.signature`
  await page.addInitScript(value => sessionStorage.setItem('stubs.accessToken', value), token)
  await page.route('**/api/auth/me', route => route.fulfill({ json: { id: 4, name: 'Ada', email: 'ada@example.com', role: 'customer' } }))
  return token
}

test('lists the booking ticket and event details', async ({ page }) => {
  await customer(page)
  await page.route(endpoint, route => route.fulfill({ json: [record] }))
  await page.goto('/my-bookings')
  await expect(page.getByRole('heading', { name: 'My Bookings' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Piano recital' })).toBeVisible()
  await expect(page.getByText('Main Hall')).toBeVisible()
  await expect(page.getByText('#27')).toBeVisible()
  await expect(page.getByText('39.98')).toBeVisible()
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible()
})

test('confirms cancellation once, refreshes status, and preserves past tickets', async ({ page }) => {
  const token = await customer(page)
  let status = 'confirmed'
  let reads = 0
  let cancels = 0
  await page.route(endpoint, route => {
    reads++
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`)
    return route.fulfill({ json: [
      { ...record, status },
      { ...record, id: 28, event: { ...record.event, name: 'Past recital', event_datetime: '2000-01-01T00:00:00Z' } },
      { ...record, id: 29, status: 'cancelled' },
    ] })
  })
  await page.route('**/api/bookings/27/cancel', route => {
    cancels++
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`)
    status = 'cancelled'
    const { event, ...response } = record
    return route.fulfill({ json: { ...response, status } })
  })
  await page.goto('/my-bookings')
  const cancel = page.getByRole('button', { name: 'Cancel booking', exact: true })
  await expect(cancel).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Past recital' })).toBeVisible()
  await cancel.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Keep booking' }).click()
  expect(cancels).toBe(0)
  await expect(cancel).toBeFocused()
  await cancel.click()
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(dialog.getByRole('heading', { name: 'Booking cancelled' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(cancel).toHaveCount(0)
  await expect(page.getByText('Cancelled', { exact: true })).toHaveCount(2)
  expect(cancels).toBe(1)
  await expect.poll(() => reads).toBe(2)
})

test('handles a cancellation conflict without reporting success', async ({ page }) => {
  await customer(page)
  let reads = 0
  await page.route(endpoint, route => route.fulfill({ json: [{ ...record, status: reads++ ? 'cancelled' : 'confirmed' }] }))
  await page.route('**/api/bookings/27/cancel', route => route.fulfill({ status: 409 }))
  await page.goto('/my-bookings')
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(dialog.getByRole('alert')).toContainText('can no longer be cancelled')
  await expect(dialog.getByRole('button', { name: 'Confirm cancellation' })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Keep booking' }).click()
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible()
})

test('supports navigation, retry, empty state, and session expiry', async ({ page }) => {
  await page.goto('/my-bookings')
  await expect(page).toHaveURL(/\/login$/)
  await customer(page)
  await page.route('**/api/events', route => route.fulfill({ json: [] }))
  let reads = 0
  await page.route(endpoint, route => {
    reads++
    if (reads === 2) return route.fulfill({ json: [] })
    return route.fulfill({ status: reads === 1 ? 503 : 401 })
  })
  await page.goto('/events')
  const nav = page.getByRole('navigation', { name: 'Customer navigation' })
  await nav.getByRole('link', { name: 'My Bookings' }).click()
  await expect(page.getByRole('alert')).toContainText('couldn’t load your bookings')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('status')).toHaveText('You haven’t booked any tickets yet.')
  await page.getByRole('link', { name: 'Back to Events' }).click()
  await expect(page).toHaveURL(/\/events$/)
  await nav.getByRole('link', { name: 'My Bookings' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toContainText('Your session expired')
})

test('fits the viewport and passes axe with the confirmation dialog open and closed', async ({ page }) => {
  await customer(page)
  await page.route(endpoint, route => route.fulfill({ json: [record] }))
  await page.goto('/my-bookings')
  const cancel = page.getByRole('button', { name: 'Cancel booking' })
  await expect(cancel).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await cancel.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
