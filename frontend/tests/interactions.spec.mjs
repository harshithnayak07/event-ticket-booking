import { test, expect } from '@playwright/test'

test('navigation works at this viewport and all photos decode', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main navigation' }).getByText('Lineup').click()
  await expect(page).toHaveURL(/#how$/)
  await expect(page.getByRole('heading', { name: 'Create your lineup' })).toBeInViewport()
  await page.getByRole('navigation', { name: 'Footer navigation' }).getByText('Categories').click()
  await expect(page).toHaveURL(/#categories$/)
  expect(await page.locator('img').evaluateAll(async imgs => {
    await Promise.all(imgs.map(img => {img.loading = 'eager'; return img.decode()}))
    return imgs.every(img => img.naturalWidth > 0)
  })).toBeTruthy()
})

test('the rail responds to pointer and native horizontal input', async ({ page }, info) => {
  await page.goto('/#categories')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = page.getByRole('region', { name: 'Event categories' })
  await rail.scrollIntoViewIfNeeded()
  const box = await rail.boundingBox()
  const x = box.width * .8, y = box.y + box.height / 2
  if (info.project.name === 'desktop') {
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x-260,y,{steps:10})
    await page.mouse.up()
    await expect.poll(() => rail.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    await rail.focus()
    await rail.press('Home')
    await page.mouse.wheel(220,0)
  } else {
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
    for (const distance of [30,60,100,160]) {
      await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-distance,y}]})
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  await expect.poll(() => rail.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
})
