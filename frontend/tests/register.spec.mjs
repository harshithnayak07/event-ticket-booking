import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const account = { name: 'Ada Lovelace', email: 'ada@example.com', password: 'analytical engine' }
const endpoint = '**/api/auth/register'

async function fillForm(page, values = account, confirm = values.password) {
  await page.getByLabel('Full name').fill(values.name)
  await page.getByLabel('Email address').fill(values.email)
  await page.getByLabel('Password', { exact: true }).fill(values.password)
  await page.getByLabel('Confirm password', { exact: true }).fill(confirm)
}

test.beforeEach(async ({ page }) => { await page.goto('/register') })

test('renders the pass layout with home and sign-in navigation', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Your all-access pass.' })).toBeVisible()
  await expect(page.getByText('One account. Countless experiences.')).toBeVisible()
  for (const label of ['Full name', 'Email address', 'Password', 'Confirm password'])
    await expect(page.getByLabel(label, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled()
  await expect(page.getByRole('link', { name: 'Stubs home' })).toHaveAttribute('href', '/')
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
})

test('blocks empty submissions, marks fields and focuses the first error', async ({ page }) => {
  let requests = 0
  await page.route(endpoint, route => { requests++; return route.abort() })
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Enter your full name.')).toBeVisible()
  await expect(page.getByText('Enter your email address.')).toBeVisible()
  await expect(page.getByText('Enter a password.')).toBeVisible()
  await expect(page.getByText('Re-enter your password.')).toBeVisible()
  await expect(page.getByLabel('Full name')).toBeFocused()
  await expect(page.getByLabel('Full name')).toHaveAttribute('aria-invalid', 'true')
  expect(requests).toBe(0)
})

test('rejects malformed email, short password and mismatched confirmation', async ({ page }) => {
  await fillForm(page, { ...account, email: 'not-an-email', password: 'short' }, 'different')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Enter a valid email address.')).toBeVisible()
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible()
  await expect(page.getByText('Passwords do not match.')).toBeVisible()
})

test('toggles each password field independently', async ({ page }) => {
  const password = page.getByLabel('Password', { exact: true })
  const confirm = page.getByLabel('Confirm password', { exact: true })
  await expect(password).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(confirm).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Show confirm password' }).click()
  await expect(confirm).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await expect(password).toHaveAttribute('type', 'password')
})

test('submits the customer payload once, shows loading and success, then redirects', async ({ page }) => {
  let body
  await page.route(endpoint, async route => {
    body = route.request().postDataJSON()
    await new Promise(resolve => setTimeout(resolve, 400))
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ id: 7, name: account.name, email: account.email, role: 'customer' }),
    })
  })
  await fillForm(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  const submit = page.getByRole('button', { name: 'Create account' })
  await expect(submit).toBeDisabled()
  await expect(page.locator('.ticket-form')).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByText("You're in.")).toBeVisible()
  expect(body).toEqual(account)
  await expect(page).toHaveURL(/\/login$/, { timeout: 5000 })
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible()
})

test('reports a duplicate email on the email field', async ({ page }) => {
  await page.route(endpoint, route => route.fulfill({
    status: 409,
    contentType: 'application/json',
    body: JSON.stringify({ detail: 'Email is already registered.' }),
  }))
  await fillForm(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('This email is already registered.')).toBeVisible()
  await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByLabel('Email address')).toBeFocused()
  await expect(page).toHaveURL(/\/register$/)
})

test('shows a form-level message when validation or the network fails', async ({ page }) => {
  await page.route(endpoint, route => route.fulfill({
    status: 422,
    contentType: 'application/json',
    body: JSON.stringify({ detail: 'Invalid authentication request.' }),
  }))
  await fillForm(page)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText("Some details weren't accepted")

  await page.unroute(endpoint)
  await page.route(endpoint, route => route.abort('failed'))
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toContainText("Couldn't reach Stubs")
  await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled()
})

test('fits small screens and passes axe', async ({ page }) => {
  const viewport = await page.evaluate(() => innerWidth)
  const card = await page.locator('.ticket').boundingBox()
  expect(card.x).toBeGreaterThanOrEqual(0)
  expect(card.x + card.width).toBeLessThanOrEqual(viewport)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('the landing page links to account registration', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Register' }).click({ timeout: 3000 })
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Your all-access pass.' })).toBeVisible()
})
