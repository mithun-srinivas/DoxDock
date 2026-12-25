import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

export async function offline(page) {
  test.setTimeout(90000)
  await page.goto('/')
  const origin = new URL(page.url()).origin
  const external = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.origin !== origin) external.push(request.url())
  })
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.context().setOffline(true)
  await page.reload()
  return external
}

export async function open(page, id, files) {
  const { default: meta } = await import('../src/operations/' + id + '/meta.js')
  // Open from Home so the previous tool's file input is unmounted before choosing a file.
  await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click()
  const main = page.getByRole('main')
  await main.getByText(meta.name, { exact: true }).click()
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(meta.name)
  if (files) await main.locator('input[type=file]').setInputFiles(files)
  return main
}

export async function download(page, name) {
  const pending = page.waitForEvent('download')
  await page.getByRole('main').getByRole('button', { name }).click()
  return readFile(await (await pending).path())
}
