import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WITHIN, licences, packageOf } from './licences.mjs'

const ROOT = join(import.meta.dirname, '..')
const list = licences()

/** Licences that allow shipping in a paid, closed-source app, given their text and notices. */
const ALLOWED = ['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'OFL-1.1']

/** Every package npm installs for production, as `name@version`, from npm itself. */
function npmProduction() {
  const tree = JSON.parse(execFileSync('npm', ['ls', '--omit=dev', '--all', '--json'], { cwd: ROOT, encoding: 'utf8' }))
  const found = new Set()
  const walk = (deps = {}) => {
    for (const [name, d] of Object.entries(deps)) {
      found.add(`${name}@${d.version}`)
      walk(d.dependencies)
    }
  }
  walk(tree.dependencies)
  return found
}

/** The files of a package, without its own node_modules. */
function filesOf(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules') return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesOf(path) : [path]
  })
}

describe('licence list', () => {
  it('lists exactly the packages npm installs for production', () => {
    const packages = list.filter((p) => !p.within && !p.swift).map((p) => `${p.name}@${p.version}`)
    expect(new Set(packages)).toEqual(npmProduction())
    // Every dependency in package.json is there, so the list can't come out empty or partial.
    const deps = Object.keys(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies)
    for (const d of deps) expect(packages.some((p) => p.startsWith(`${d}@`)), d).toBe(true)
  })

  it('lists every Swift package the iOS app links', () => {
    const resolved = 'ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved'
    const { pins } = JSON.parse(readFileSync(join(ROOT, resolved), 'utf8'))
    expect(pins.length).toBeGreaterThan(0)
    const swift = list.filter((p) => p.swift).map((p) => `${p.name}@${p.version}`)
    expect(swift.sort()).toEqual(pins.map((p) => `${p.identity}@${p.state.version}`).sort())
  })

  it('has only licences a paid app can use, each with its full text', () => {
    for (const p of list) {
      expect(ALLOWED, p.name).toContain(p.licence)
      expect(p.text.length, p.name).toBeGreaterThan(500)
    }
  })

  it('lists Apache-licensed code that ships inside a package with another licence', () => {
    for (const p of list.filter((p) => !p.within && !p.swift && p.licence !== 'Apache-2.0')) {
      const apache = filesOf(join(ROOT, 'node_modules', p.name)).some((f) => /Apache License/.test(readFileSync(f, 'latin1')))
      const listed = WITHIN.some((w) => w.licence === 'Apache-2.0' && w.in.includes(p.name))
      expect(listed, `${p.name} ${apache ? 'contains' : "doesn't contain"} Apache-licensed code`).toBe(apache)
    }
    expect(list.find((p) => p.name === 'Apache Cordova')?.text).toMatch(/^Apache Cordova\n[\s\S]*TERMS AND CONDITIONS/)
  })

  it('finds the package a bundled module comes from', () => {
    expect(packageOf('/x/node_modules/tone/build/esm/index.js')).toBe('tone')
    expect(packageOf('/x/node_modules/@capacitor/core/dist/index.js')).toBe('@capacitor/core')
    expect(packageOf('/x/node_modules/tone/node_modules/tslib/tslib.es6.mjs')).toBe('tslib')
    expect(packageOf('\0/x/node_modules/react/index.js?commonjs-proxy')).toBe('react')
    expect(packageOf('/x/src/main.tsx')).toBeNull()
    expect(packageOf('\0vite/preload-helper.js')).toBeNull()
  })
})
