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
