import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const page = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8')

it('404 page sends visitors to the app root and keeps the hash (join links)', () => {
  expect(page).toContain("location.replace('/snow-window/' + location.hash)")
  expect(page).toContain('<a href="/snow-window/">Back to the board</a>')
  expect(page).toContain('Snow Window')
})
