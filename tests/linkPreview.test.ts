import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)
const html = readFileSync(new URL('index.html', root), 'utf8')
const SITE = 'https://juholyde.github.io/snow-window/'

const meta = (attr: 'property' | 'name', key: string) =>
  html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]+)"`))?.[1]
const inPublic = (path: string) => existsSync(new URL(`public/${path}`, root))

// Invite links travel as pasted URLs; a crawler only reads static tags, and only absolute ones.
describe('link preview tags', () => {
  it('point the preview image at a live file by absolute URL', () => {
    for (const image of [meta('property', 'og:image'), meta('name', 'twitter:image')]) {
      expect(image?.startsWith(SITE)).toBe(true)
      expect(inPublic(image?.slice(SITE.length) ?? '')).toBe(true)
    }
    expect(meta('property', 'og:title')).toBeTruthy()
    expect(meta('property', 'og:description')).toBeTruthy()
    expect(meta('name', 'twitter:card')).toBe('summary_large_image')
  })

  it('link a manifest and touch icon whose files exist', () => {
    const links = [...html.matchAll(/<link rel="(apple-touch-icon|manifest)" href="%BASE_URL%([^"]+)"/g)]
    expect(links.map((l) => l[1]).sort()).toEqual(['apple-touch-icon', 'manifest'])
    for (const [, , path] of links) expect(inPublic(path ?? '')).toBe(true)
    const manifest = JSON.parse(readFileSync(new URL('public/manifest.webmanifest', root), 'utf8'))
    for (const icon of manifest.icons) expect(inPublic(icon.src)).toBe(true)
  })
})
