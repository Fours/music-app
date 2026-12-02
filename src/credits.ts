import credits from '../CREDITS.md?raw'

/** CREDITS.md's text, for the test that checks it covers every sound. */
export const CREDITS = credits

/** The table rows of CREDITS.md, as cells, without the header and divider rows. */
export const ROWS = credits
  .split('\n')
  .filter((l) => l.startsWith('|') && !/^\|\s*-/.test(l))
  .map((l) =>
    l
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim()),
  )
  .filter((cells) => !['Texture', 'Instrument'].includes(cells[0]))

/** A markdown cell's text and, if it's a link, where it goes. */
export interface Linked {
  text: string
  url?: string
}

/** A recording a texture loop is made from, as the About sheet shows it. */
export interface TextureCredit {
  /** "Waves", "Embers, crackle". */
  texture: string
  recording: Linked
  author: string
  licence: Linked
}

const linked = (cell: string): Linked => {
  const m = cell.match(/^\[(.+)\]\((\S+)\)$/)
  return m ? { text: m[1], url: m[2] } : { text: cell }
}

/** The texture rows: four cells, the first naming the loop's file in backticks. */
export const TEXTURE_CREDITS: TextureCredit[] = ROWS.filter((c) => c.length === 4 && /\.m4a`\)$/.test(c[0])).map(
  ([texture, recording, author, licence]) => ({
    texture: texture.replace(/\s*\(`[^`]+`\)$/, ''),
    recording: linked(recording),
    author,
    licence: linked(licence),
  }),
)

/** The instruments, as "Piano", "Rhodes", with who recorded them. */
export const INSTRUMENT_CREDITS = ROWS.filter((c) => c.length === 4 && /\/`\)$/.test(c[0])).map(([instrument, , by]) => ({
  instrument: instrument.replace(/\s*\(`[^`]+`\)$/, ''),
  by,
}))
