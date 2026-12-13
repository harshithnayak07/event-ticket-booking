import AxeBuilder from '@axe-core/playwright'
import { test, expect } from '@playwright/test'

test('login and registration use the shared ticket without the red strip', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
  await expect(page.getByText('Your next experience awaits.')).toBeVisible()
  await page.getByRole('link', { name: 'Register' }).click()
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.locator('.ticket-band')).toHaveCount(0)
})

const credentials = { email: 'ada@example.com', password: 'a test password' }
const loginEndpoint = '**/api/auth/login'
const identityEndpoint = '**/api/auth/me'
function token(expires = Date.now() + 60_000) {
  return `header.${Buffer.from(JSON.stringify({ exp: Math.floor(expires / 1000), role: 'admin' })).toString('base64url')}.signature`
}
async function signIn(page) {
  await page.getByLabel('Email address').fill(credentials.email)
  await page.getByLabel('Password', { exact: true }).fill(credentials.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}

for (const [role, destination] of [['customer', 'events'], ['admin', 'admin']]) {
  test(`uses verified ${role} role, restores the session and signs out`, async ({ page }) => {
    const bearer = token()
    await page.route(loginEndpoint, route => {
      expect(route.request().postDataJSON()).toEqual(credentials)
      return route.fulfill({ json: { access_token: bearer, token_type: 'bearer' } })
    })
    await page.route(identityEndpoint, route => {
      expect(route.request().headers().authorization).toBe(`Bearer ${bearer}`)
      return route.fulfill({ json: { id: 4, name: 'Ada', email: credentials.email, role } })
    })
    await page.route('**/api/events', route => route.fulfill({ json: [] }))
    await page.route('**/api/events/search', route => route.fulfill({ json: [] }))
    await page.goto('/login')
    await signIn(page)
    await expect(page).toHaveURL(new RegExp(`/${destination}$`))
    await page.reload()
    if (role === 'customer') await page.getByLabel('User profile for Ada').click()
    await expect(page.getByText('Signed in as Ada.')).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => sessionStorage.getItem('stubs.accessToken'))).toBeNull()
  })
}

test('validates fields, toggles passwords and handles rejected credentials and network failures', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByLabel('Email address')).toBeFocused()
  await expect(page.getByText('Enter your password.')).toBeVisible()
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await page.route(loginEndpoint, route => route.fulfill({ status: 401 }))
  await signIn(page)
  await expect(page.getByRole('alert')).toHaveText('Invalid email or password.')
  await page.unroute(loginEndpoint)
  await page.route(loginEndpoint, route => route.abort())
  await signIn(page)
  await expect(page.getByRole('alert')).toContainText("Couldn't reach Stubs.")
})

test('clears expired sessions and guards direct links', async ({ page }) => {
  await page.goto('/login')
  await page.evaluate(value => sessionStorage.setItem('stubs.accessToken', value), token(Date.now() - 2000))
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('alert')).toHaveText('Your session expired. Sign in again.')
  expect(await page.evaluate(() => sessionStorage.getItem('stubs.accessToken'))).toBeNull()
})

test('login passes axe and fits the viewport', async ({ page }) => {
  await page.goto('/login')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth))
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
