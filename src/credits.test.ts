import { describe, expect, it } from 'vitest'
import { TEXTURE_LOOPS } from './audio/texture-loops'
import { CREDITS as credits, INSTRUMENT_CREDITS, ROWS as rows, TEXTURE_CREDITS } from './credits'

// Every sound the app ships, as Vite sees it.
const loops = Object.keys(import.meta.glob('../public/samples/*.m4a')).map((p) => p.split('/').pop()!)
const instruments = [
  ...new Set(Object.keys(import.meta.glob('../public/samples/instruments/*/*.m4a')).map((p) => p.split('/').at(-2)!)),
]

/** Licences that allow selling the app. */
const ALLOWED = [/^\[CC0 1\.0\]/, /^\[CC BY 4\.0\]/, /^Original recording$/]

describe('CREDITS.md', () => {
  it('lists no non-commercial licence, since Skyloom is a paid app', () => {
    expect(credits).not.toMatch(/\bNC\b|non-?commercial/i)
    for (const cells of rows) expect(ALLOWED.some((re) => re.test(cells.at(-1)!)), cells.join(' | ')).toBe(true)
  })

  it('credits every texture loop the app ships', () => {
    expect(loops.length).toBeGreaterThan(0)
    // The manifest and the files agree, so a loop can't be added to one and missed here.
    expect(Object.values(TEXTURE_LOOPS).flatMap((layers) => layers.map((l) => l.file)).sort()).toEqual([...loops].sort())
    for (const file of loops) expect(credits, file).toContain(`\`${file}\``)
  })

  it('credits every instrument the app ships', () => {
    expect(instruments.length).toBeGreaterThan(0)
    for (const dir of instruments) expect(credits, dir).toContain(`\`${dir}/\``)
  })

  it('reads every row for the About sheet', () => {
    expect(TEXTURE_CREDITS.length + INSTRUMENT_CREDITS.length).toBe(rows.length)
    for (const c of TEXTURE_CREDITS) {
      expect(c.recording.url, c.texture).toMatch(/^https:\/\/freesound\.org\//)
      expect(c.licence.url, c.texture).toMatch(/^https:\/\/creativecommons\.org\//)
      expect(c.texture).not.toContain('`')
    }
    expect(TEXTURE_CREDITS.map((c) => c.texture)).toContain('Waves')
    expect(INSTRUMENT_CREDITS.map((c) => c.instrument)).toEqual(['Piano', 'Harpsichord', 'Rhodes', 'Guitar', 'Ukulele'])
  })
})
