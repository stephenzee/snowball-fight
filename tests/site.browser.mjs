/* global process */
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Exercises the real built files, without development-only source imports.
const site = process.env.SNOWDAY_SITE_URL ?? 'http://localhost:4173/snowball-fight/'
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = [], failedAssets = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (response.url().startsWith(site) && response.status() >= 400) failedAssets.push(`${response.status()} ${response.url()}`) })
  await page.addInitScript(() => { HTMLCanvasElement.prototype.requestPointerLock = undefined })
  const response = await page.goto(site, { waitUntil: 'networkidle' })
  assert.equal(response.status(), 200)
  assert.match(await page.title(), /Snowday/)
  const favicon = await page.locator('link[rel="icon"]').getAttribute('href')
  assert.equal((await page.request.get(new URL(favicon, site).href)).status(), 200)
  await page.getByRole('button', { name: 'Let’s play' }).click()
  assert.match(await page.locator('.arena-note').innerText(), /broken igloo.*plane.*sniper hide/i)
  assert.equal(await page.getByRole('group', { name: 'Choose a weapon', exact: true }).getByRole('button').count(), 3)
  await page.keyboard.press('Digit3')
  assert.equal(await page.getByRole('button', { name: 'Equip Snow Rocket Launcher', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('KeyE')
  await page.getByRole('button', { name: 'Lower trash can lid shield' }).waitFor()
  await page.keyboard.press('KeyE')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Pick your next snow day.' }).waitFor()
  assert.equal(await page.locator('.level-card').count(), 8)
  await page.getByRole('button', { name: 'Leave level & go home' }).click()
  await page.getByRole('link', { name: 'Snowday home' }).click()
  await page.waitForLoadState('networkidle')
  assert.equal(new URL(page.url()).pathname, new URL(site).pathname)
  await page.getByRole('button', { name: 'Let’s play' }).waitFor()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  mobile.on('pageerror', error => errors.push(error.message))
  await mobile.goto(site, { waitUntil: 'networkidle' })
  await mobile.getByRole('button', { name: 'Let’s play' }).tap()
  await mobile.getByRole('button', { name: 'Equip Snow Grenade Launcher', exact: true }).tap()
  await mobile.getByRole('button', { name: 'Throw snowball', exact: true }).tap()
  await mobile.locator('.grenade-feedback').waitFor()
  await mobile.getByRole('button', { name: 'Equip Snow Rocket Launcher', exact: true }).tap()
  await mobile.getByRole('button', { name: 'Raise trash can lid shield' }).tap()
  await mobile.getByRole('button', { name: 'Lower trash can lid shield' }).waitFor()
  await mobile.getByRole('button', { name: 'Open level map' }).tap()
  await mobile.getByRole('dialog', { name: 'Pick your next snow day.' }).waitFor()
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  assert.deepEqual(failedAssets, [])
  console.log(JSON.stringify({ site, desktop: 'passed', mobile: 'passed', assets: 'passed', homeLink: 'passed', browserErrors: errors }, null, 2))
} finally { await browser.close() }
