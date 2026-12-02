// Checks that every texture loop in public/samples/ loops without a seam, as
// the player plays it: from `start` to `start + length` (src/audio/texture-loops.ts),
// then back to `start`.
//
//   node scripts/check-loops.mjs
//
// Needs ffmpeg. For each loop it checks two things:
//
// 1. The file lines up with the manifest. prepare-textures.mjs pads each file
//    with the loop's own tail before `start` and its head after the end, so
//    the audio around `start` and around `start + length` should be the same
//    audio, give or take the encoder. If the manifest and file disagree (a
//    stale manifest, a wrong length), the player jumps to unrelated audio.
//    AAC keeps only what's audible, so on noisy recordings like rain and
//    waves the two copies match by just 15 to 20 dB, sample for sample. One
//    sample out of line, they match a few dB less; unrelated audio scores
//    about -3 dB. So the match has to be clear of that, and best exactly at
//    the loop point.
// 2. The loop point doesn't stand out. The change in level from the 50 ms
//    before it to the 50 ms after, and the sample-to-sample step across it,
//    are compared with the same measures everywhere else in the loop. A seam
//    that jumps more than almost anywhere else in the recording would be heard.
//
// It can't hear a crossfade that's smooth but sounds wrong (a wave cut off
// mid-break, two waves blurred into one); listen around the loop point too.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const SR = 48000
const CH = 2
/** How closely the audio either side of the loop point must match the audio at the other end. */
const MIN_MATCH_DB = 10
/** The loop point may change level or step by no more than this share of the rest of the loop does. */
const PERCENTILE = 0.99

// The manifest is TypeScript, but plain data: read it as JSON.
const src = readFileSync(join(ROOT, 'src/audio/texture-loops.ts'), 'utf8')
const literal = src.slice(src.indexOf('= {') + 2).replace(/([{,]\s*)(\w+):/g, '$1"$2":').replace(/'/g, '"')
const LOOPS = JSON.parse(literal)

function decode(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-i', file, '-ac', String(CH), '-ar', String(SR), '-f', 'f32le', '-'], {
    maxBuffer: 2 ** 31,
  })
  if (r.status !== 0) throw new Error(`ffmpeg could not decode ${file}\n${r.stderr}`)
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength))
}

const db = (x) => 10 * Math.log10(x + 1e-20)

/** RMS power of frames [from, to) of the loop as played: indices wrap from the end back to the start. */
function power(x, start, len, from, to) {
  let sum = 0
  for (let f = from; f < to; f++) {
    const at = start + (((f % len) + len) % len)
    for (let c = 0; c < CH; c++) sum += x[at * CH + c] ** 2
  }
  return sum / ((to - from) * CH)
}

/** The largest sample-to-sample step at frame f of the loop as played (from f - 1 to f). */
function step(x, start, len, f) {
  const a = start + (((f - 1) % len) + len) % len
  const b = start + ((f % len) + len) % len
  let top = 0
  for (let c = 0; c < CH; c++) top = Math.max(top, Math.abs(x[b * CH + c] - x[a * CH + c]))
  return top
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.floor(p * (values.length - 1))]

let failed = false
for (const [texture, layers] of Object.entries(LOOPS)) {
  for (const { file, start: startS, length } of layers) {
    const x = decode(join(ROOT, 'public/samples', file))
    const frames = x.length / CH
    const start = Math.round(startS * SR)
    const len = Math.round(length * SR)
    const problems = []

    // 1. The padding either side of the loop point matches the audio at the other end.
    const pad = Math.min(start, frames - start - len) - Math.round(0.05 * SR)
    if (pad < SR * 0.1) problems.push(`only ${(pad / SR).toFixed(2)} s of padding around the loop`)
    /** Signal to error, in dB, of the padding against the other end of the loop, `off` frames out of line. */
    const matchAt = (off) => {
      let signal = 0
      let error = 0
      for (let f = -pad; f < pad; f++) {
        for (let c = 0; c < CH; c++) {
          const a = x[(start + f) * CH + c]
          const b = x[(start + len + off + f) * CH + c]
          signal += a * a
          error += (a - b) ** 2
        }
      }
      return db(signal) - db(error)
    }
    const match = matchAt(0)
    const near = Math.max(matchAt(-1), matchAt(1))
    if (match < MIN_MATCH_DB) problems.push(`the audio after the end doesn't match the start (${match.toFixed(1)} dB; needs ${MIN_MATCH_DB})`)
    if (near >= match) problems.push(`the loop matches better one sample out of line (${near.toFixed(1)} dB against ${match.toFixed(1)}): the length is off`)

    // 2. The loop point, measured on the loop as played, against everywhere else.
    const win = Math.round(0.05 * SR)
    const hop = Math.round(0.01 * SR)
    const changes = []
    const steps = []
    for (let f = win; f < len - win; f += hop) {
      changes.push(Math.abs(db(power(x, start, len, f, f + win)) - db(power(x, start, len, f - win, f))))
    }
    for (let f = 1; f < len; f++) steps.push(step(x, start, len, f))
    const change = Math.abs(db(power(x, start, len, 0, win)) - db(power(x, start, len, -win, 0)))
    const jump = step(x, start, len, 0)
    const changeLimit = percentile(changes, PERCENTILE)
    const stepLimit = percentile(steps, PERCENTILE)
    if (change > changeLimit) problems.push(`level changes ${change.toFixed(2)} dB across the loop point (99% of the loop: under ${changeLimit.toFixed(2)} dB)`)
    if (jump > stepLimit) problems.push(`a step of ${jump.toFixed(4)} at the loop point (99% of the loop: under ${stepLimit.toFixed(4)})`)

    const ok = problems.length === 0
    failed ||= !ok
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${texture.padEnd(7)} ${file.padEnd(19)} ${length.toFixed(2)} s  ` +
        `match ${match.toFixed(1)} dB  level change ${change.toFixed(2)} dB (limit ${changeLimit.toFixed(2)})  ` +
        `step ${jump.toFixed(4)} (limit ${stepLimit.toFixed(4)})`,
    )
    for (const p of problems) console.log(`       ${p}`)
  }
}
process.exit(failed ? 1 : 0)
