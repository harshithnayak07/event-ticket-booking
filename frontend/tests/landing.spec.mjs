import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.beforeEach(async ({ page }) => { await page.goto('/') })

test('explore leads to categories and all navigation targets exist', async ({ page }) => {
  await page.getByRole('link', { name: 'Explore events', exact: true }).first().click({timeout: 3000})
  await expect(page).toHaveURL(/#categories$/)
  for (const href of await page.locator('a[href^="#"]').evaluateAll(links => links.map(link => link.hash))) {
    await expect(page.locator(href)).toHaveCount(1)
  }
})

test('category rail stays in one row, scrolls by keyboard and fits viewport', async ({ page }) => {
  const rail = page.getByRole('region', { name: 'Event categories' })
  await rail.focus()
  await rail.press('End')
  await expect.poll(() => rail.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
  expect(await rail.locator('li').evaluateAll(cards => new Set(cards.map(c => c.offsetTop)).size)).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await rail.press('Home')
  await expect.poll(() => rail.evaluate(el => el.scrollLeft)).toBe(0)
})

test('hero rotates every four seconds without moving its CTA and can pause', async ({ page }) => {
  await page.clock.install()
  await page.reload()
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  const current = () => page.locator('h1 [aria-hidden="false"]').innerText()
  const initial = await current()
  const cta = page.locator('.hero .button')
  const box = await cta.boundingBox()
  await page.clock.runFor(4000)
  expect(await current()).not.toBe(initial)
  expect(await cta.boundingBox()).toEqual(box)
  await expect(page.getByRole('button', {name:'Pause headlines'})).toHaveCount(0)
  await cta.focus()
  const paused = await current()
  await page.clock.runFor(8000)
  expect(await current()).toBe(paused)
})

test('reduced motion keeps the headline still and page passes axe', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install()
  await page.reload()
  const heading = page.getByRole('heading', { level: 1 })
  const name = await heading.getAttribute('aria-label')
  await page.clock.runFor(8000)
  await expect(heading).toHaveAccessibleName(name)
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([])
})

test('booking page has the requested headings and transparent navigation', async ({ page }) => {
  await expect(page.getByRole('heading', {name:'Find your event', exact:true})).toBeVisible()
  await expect(page.getByRole('heading', {name:'Create your lineup', exact:true})).toHaveCount(1)
  await expect(page.locator('.navbar')).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
  await expect(page.getByRole('region', {name:'Event categories'})).toHaveCSS('scrollbar-width','none')
})

test('hero fills the viewport width and height with the stage photograph', async ({ page }, info) => {
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const hero = page.locator('.hero')
  const box = await hero.boundingBox()
  expect(box.width).toBeGreaterThanOrEqual(viewport.width - 1)
  expect(box.height).toBeGreaterThanOrEqual(viewport.height - 1)
  const image = hero.locator('img.hero-image')
  await expect(image).toHaveAttribute('src', /hero-lecture/)
  await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBeGreaterThan(info.project.name === 'mobile' ? 800 : 1200)
  expect(await image.evaluate(el => getComputedStyle(el).objectFit)).toBe('cover')
  await expect(page.getByText('Seminars, talks & workshops')).toHaveCount(0)
})

test('navbar stays fully transparent and visible while scrolling', async ({ page }) => {
  const navbar = page.locator('.navbar')
  await expect(navbar).toHaveCSS('position', 'sticky')
  await expect(navbar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(navbar).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.evaluate(() => window.scrollTo({top: 1400, behavior: 'instant'}))
  await expect.poll(async () => (await navbar.boundingBox()).y).toBeLessThanOrEqual(24)
  await expect(navbar).toBeInViewport()
  await expect(navbar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect.poll(() => navbar.evaluate(el => getComputedStyle(el).color)).not.toBe('rgb(255, 255, 255)')
  await expect(navbar.getByRole('link', {name: 'Categories'})).toBeVisible()
})

test('hero content stays centred in the viewport, not near the bottom', async ({ page }) => {
  const hero = await page.locator('.hero').boundingBox()
  const heading = await page.locator('.hero h1').boundingBox()
  const cta = await page.locator('.hero .button').boundingBox()
  const groupCentre = (heading.y + cta.y + cta.height) / 2
  expect(Math.abs(groupCentre - (hero.y + hero.height / 2))).toBeLessThan(16)
})

test('category rail shows extended cards without visible scrollbars', async ({ page }, info) => {
  const rail = page.getByRole('region', {name: 'Event categories'})
  await expect(rail).toHaveCSS('scrollbar-width', 'none')
  expect(await rail.evaluate(el => getComputedStyle(el).overflowY)).toBe('hidden')
  const minCardWidth = info.project.name === 'mobile' ? 250 : 350
  expect(await rail.locator('li').first().evaluate(el => el.offsetWidth)).toBeGreaterThan(minCardWidth)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('lineup section keeps the refined copy without extra labels', async ({ page }) => {
  const section = page.locator('#how')
  await expect(section.getByRole('heading', {name: 'Create your lineup'})).toBeVisible()
  await expect(section.getByText('The short version')).toHaveCount(0)
  await expect(section.getByText(/From a passing idea/)).toHaveCount(0)
  await expect(section.getByRole('heading', {name: 'Follow your curiosity'})).toBeVisible()
  await expect(section.getByRole('heading', {name: 'Know before you go'})).toBeVisible()
  await expect(section.getByRole('heading', {name: 'Claim your place'})).toBeVisible()
})
