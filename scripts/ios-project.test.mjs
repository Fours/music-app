import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const infoPlist = read('ios/App/App/Info.plist')
const manifest = read('ios/App/App/PrivacyInfo.xcprivacy')
const pbxproj = read('ios/App/App.xcodeproj/project.pbxproj')

/** The <array> or value after a key in a plist, as text. */
function valueOf(plist, key) {
  const m = plist.match(new RegExp(`<key>${key}</key>\\s*(<array/>|<array>[\\s\\S]*?</array>|<[a-z]+/>|<[a-z]+>[^<]*</[a-z]+>)`))
  return m?.[1]
}

/**
 * Apple's required-reason APIs, by category, and the symbols that use them
 * (developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api).
 */
const REQUIRED_REASON_APIS = {
  NSPrivacyAccessedAPICategoryFileTimestamp:
    /\b(creationDate|modificationDate|fileModificationDate|contentModificationDateKey|creationDateKey|NSFileCreationDate|NSFileModificationDate|getattrlist|getattrlistbulk|fgetattrlist|fstatat|fstat|lstat|stat)\b(?!us)/,
  NSPrivacyAccessedAPICategorySystemBootTime: /\b(systemUptime|mach_absolute_time)\b/,
  NSPrivacyAccessedAPICategoryDiskSpace:
    /\b(volumeAvailableCapacity\w*|volumeTotalCapacityKey|systemFreeSize|systemSize|statfs|statvfs|fstatfs|fstatvfs|getattrlist)\b/,
  NSPrivacyAccessedAPICategoryActiveKeyboards: /\bactiveInputModes\b/,
  NSPrivacyAccessedAPICategoryUserDefaults: /\b(NS)?UserDefaults\b/,
}

/** Native source files under a directory. */
function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'Tests' || name.endsWith('Tests') ? [] : sources(path)
    return /\.(swift|m|mm|h)$/.test(name) ? [path] : []
  })
}

/** What the app links that has no privacy manifest of its own: its own code and the plugins in CapApp-SPM. */
function linkedSources() {
  const pkg = read('ios/App/CapApp-SPM/Package.swift')
  const plugins = [...pkg.matchAll(/\.package\(name: "[^"]+", path: "([^"]+)"\)/g)].map((m) =>
    join(ROOT, 'ios/App/CapApp-SPM', m[1], 'ios'),
  )
  expect(plugins.length).toBeGreaterThan(0)
  return [join(ROOT, 'ios/App/App'), ...plugins].flatMap((dir) => sources(dir).filter((f) => !f.includes('/public/')))
}

describe('Info.plist', () => {
  it('says the app uses no encryption beyond what iOS provides', () => {
    expect(valueOf(infoPlist, 'ITSAppUsesNonExemptEncryption')).toBe('<false/>')
  })

  it('requires arm64, which every iOS 17 device has, and nothing else', () => {
    expect(valueOf(infoPlist, 'UIRequiredDeviceCapabilities')?.replace(/\s/g, '')).toBe('<array><string>arm64</string></array>')
  })
})

describe('privacy manifest', () => {
  it('declares no tracking and no data collected', () => {
    expect(valueOf(manifest, 'NSPrivacyTracking')).toBe('<false/>')
    expect(valueOf(manifest, 'NSPrivacyTrackingDomains')).toBe('<array/>')
    expect(valueOf(manifest, 'NSPrivacyCollectedDataTypes')).toBe('<array/>')
  })

  it('is in the app target\'s resources, so it ships in the app', () => {
    const ref = pbxproj.match(/(\w{24}) \/\* PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference;[^}]*path = PrivacyInfo\.xcprivacy;/)
    expect(ref).not.toBeNull()
    const build = pbxproj.match(new RegExp(`(\\w{24}) /\\* PrivacyInfo\\.xcprivacy in Resources \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref[1]} `))
    expect(build).not.toBeNull()
    const resources = pbxproj.match(/\/\* Resources \*\/ = \{\s*isa = PBXResourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/)
    expect(resources?.[1]).toContain(build[1])
    // The app target uses that build phase.
    expect(pbxproj).toMatch(/isa = PBXNativeTarget;[\s\S]*?buildPhases = \([\s\S]*?\/\* Resources \*\/[\s\S]*?name = App;/)
  })

  it('declares a reason for every required-reason API the app and its plugins use, and no others', () => {
    const declared = Object.fromEntries(
      [...manifest.matchAll(/<key>NSPrivacyAccessedAPIType<\/key>\s*<string>(\w+)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/g)].map(
        (m) => [m[1], [...m[2].matchAll(/<string>([\w.]+)<\/string>/g)].map((r) => r[1])],
      ),
    )
    const used = new Map()
    for (const file of linkedSources()) {
      const code = readFileSync(file, 'utf8')
      for (const [category, re] of Object.entries(REQUIRED_REASON_APIS)) {
        if (re.test(code)) used.set(category, [...(used.get(category) ?? []), file.replace(`${ROOT}/`, '')])
      }
    }
    // What the scan finds today: Preferences' UserDefaults, and file dates in the filesystem plugin.
    expect([...used.keys()].sort(), JSON.stringify(Object.fromEntries(used), null, 2)).toEqual(Object.keys(declared).sort())
    // Reasons from Apple's list: the app's own UserDefaults, files in the app's own container.
    expect(declared).toEqual({
      NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'],
      NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1'],
    })
  })
})
