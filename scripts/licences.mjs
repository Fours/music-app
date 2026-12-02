// The open-source software Skyloom ships, with each licence's full text, for
// the About sheet. It's read from package-lock.json, so it follows the
// dependencies without being kept by hand: every package that isn't dev-only,
// which covers the web bundle, the fonts and the plugins' native code. The
// Swift packages the iOS app links (Capacitor's runtime, and what the plugins
// pull in) come from Xcode's Package.resolved, with their licence texts kept in
// scripts/swift-licences/, since their checkouts aren't in the repo.
//
// vite.config.ts serves the list as /licences.json on the dev server and
// writes it into the build, and fails the build if the bundle uses a package
// that isn't on it. scripts/licences.test.mjs checks it against npm.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const RESOLVED = 'ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved'
const SWIFT_LICENCES = join(import.meta.dirname, 'swift-licences')

/**
 * Code that packages ship under a licence other than their own. Capacitor
 * carries parts of Apache Cordova: the Cordova framework in its iOS runtime
 * (in @capacitor/ios, and built into capacitor-swift-pm), cordova.js (which `cap sync` copies into the app) and the keyboard
 * plugin's Objective-C. Apache 2.0 asks for the licence text and the NOTICE.
 */
export const WITHIN = [
  {
    name: 'Apache Cordova',
    in: ['@capacitor/core', '@capacitor/ios', '@capacitor/keyboard', 'capacitor-swift-pm'],
    licence: 'Apache-2.0',
    url: 'https://cordova.apache.org',
    notice:
      'Apache Cordova\nCopyright 2012 The Apache Software Foundation\n\n' +
      'This product includes software developed at The Apache Software Foundation (http://www.apache.org/).',
    file: join(import.meta.dirname, 'apache-2.0.txt'),
  },
]

/** @returns {import('./licences.d.mts').Licence[]} sorted by name */
export function licences(root = ROOT) {
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
  const byKey = new Map()
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path.includes('node_modules/') || entry.dev) continue
    const dir = join(root, path)
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const key = `${pkg.name}@${pkg.version}`
    if (byKey.has(key)) continue
    byKey.set(key, { name: pkg.name, version: pkg.version, licence: pkg.license, url: homepage(pkg), text: licenceText(dir) })
  }
  const list = [...byKey.values(), ...swiftPackages(root)]
  for (const w of WITHIN) {
    if (!list.some((p) => w.in.includes(p.name))) continue
    list.push({ name: w.name, licence: w.licence, url: w.url, within: w.in, text: `${w.notice}\n\n${readFileSync(w.file, 'utf8').trim()}` })
  }
  // Alphabetical, scoped packages among the rest: @capacitor/core under C.
  const sortKey = (p) => p.name.replace(/^@/, '').toLowerCase()
  return list.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
}

/** The package a module id comes from, such as `@capacitor/core` or `tone`, or null for the app's own code. */
export function packageOf(id) {
  const m = [...id.matchAll(/node_modules\/((?:@[^/]+\/)?[^/?]+)/g)].at(-1)
  return m ? m[1] : null
}

/** The Swift packages Xcode resolved for the iOS app. */
function swiftPackages(root) {
  const { pins } = JSON.parse(readFileSync(join(root, RESOLVED), 'utf8'))
  return pins.map((pin) => {
    const file = join(SWIFT_LICENCES, `${pin.identity}.txt`)
    if (!existsSync(file)) {
      throw new Error(`The iOS app links the Swift package ${pin.identity}, but scripts/swift-licences/ has no licence for it. Copy its LICENSE there as ${pin.identity}.txt.`)
    }
    const text = readFileSync(file, 'utf8').trim()
    const licence = /^(the )?mit license/i.test(text) ? 'MIT' : null
    if (!licence) throw new Error(`scripts/swift-licences/${pin.identity}.txt: not an MIT licence, so say which it is in scripts/licences.mjs`)
    return { name: pin.identity, version: pin.state.version, licence, url: pin.location.replace(/\.git$/, ''), swift: true, text }
  })
}

function licenceText(dir) {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f))
  if (!file) throw new Error(`${dir} has no LICENSE file`)
  return readFileSync(join(dir, file), 'utf8').trim()
}

function homepage(pkg) {
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  const url = pkg.homepage ?? repo
  if (!url) return undefined
  return url
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^github:/, 'https://github.com/')
    .replace(/\.git(#.*)?$/, '')
}
