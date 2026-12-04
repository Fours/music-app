import { describe, expect, it } from 'vitest'
import { PRIVACY_URL, SITE, SUPPORT_EMAIL, SUPPORT_URL } from './support'

// The site's pages, as Vite builds them: privacy/index.html is served at /privacy.
const pages = import.meta.glob<string>('../*/index.html', { query: '?raw', import: 'default', eager: true })

describe('privacy and support pages', () => {
  it.each([
    ['privacy policy', PRIVACY_URL, /<title>Privacy policy/],
    ['support page', SUPPORT_URL, /<title>Support/],
  ])('the About sheet links to the %s, which the build has', (_, url, title) => {
    expect(url.startsWith(`${SITE}/`)).toBe(true)
    const page = pages[`..${new URL(url).pathname}/index.html`]
    expect(page, url).toBeDefined()
    expect(page).toMatch(title)
    // The address comes from src/support.ts, filled in at build time.
    expect(page).toContain('mailto:%SUPPORT_EMAIL%')
  })

  it('has a support address that isn\'t a placeholder', () => {
    expect(SUPPORT_EMAIL).toMatch(/^[a-z0-9.]+@[a-z0-9.-]+\.[a-z]{2,}$/)
  })
})

describe('App Store link', () => {
  it('is an App Store app page once the app has an ID, and absent until then', async () => {
    const { APP_STORE_ID, APP_STORE_URL } = await import('./support')
    if (APP_STORE_ID) expect(APP_STORE_URL).toBe(`https://apps.apple.com/app/id${APP_STORE_ID}`)
    else expect(APP_STORE_URL).toBeUndefined()
    expect(APP_STORE_ID).toMatch(/^(\d{9,10})?$/)
  })
})
