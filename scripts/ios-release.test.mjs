import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONFIG, bumpBuild, exportOptions, parseConfig } from './ios-release.mjs'

const ROOT = join(import.meta.dirname, '..')
const pbxproj = readFileSync(join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8')

describe('npm run ios:release', () => {
  it('raises the build number by one in every configuration and changes nothing else', () => {
    const current = Number(pbxproj.match(/CURRENT_PROJECT_VERSION = (\d+);/)[1])
    const { text, build } = bumpBuild(pbxproj)
    expect(build).toBe(String(current + 1))
    const builds = [...text.matchAll(/CURRENT_PROJECT_VERSION = (\w+);/g)].map((m) => m[1])
    expect(builds.length).toBeGreaterThan(1)
    expect(new Set(builds)).toEqual(new Set([build]))
    expect(text.replaceAll(`CURRENT_PROJECT_VERSION = ${build};`, `CURRENT_PROJECT_VERSION = ${current};`)).toBe(pbxproj)
  })

  it('refuses a project whose configurations disagree on the build number', () => {
    expect(() => bumpBuild('CURRENT_PROJECT_VERSION = 3; CURRENT_PROJECT_VERSION = 4;')).toThrow(/one build number/)
    expect(() => bumpBuild('')).toThrow(/found none/)
  })

  it('reads the API key settings from the example config, with ~ expanded', () => {
    const c = parseConfig(readFileSync(join(ROOT, 'scripts/release.config.local.example'), 'utf8'))
    expect(c.ASC_KEY_ID).toBe('XXXXXXXXXX')
    expect(c.ASC_ISSUER_ID).toMatch(/^[0-9a-f-]{36}$/)
    expect(c.ASC_KEY_PATH).toBe(join(homedir(), '.appstoreconnect/private_keys/AuthKey_XXXXXXXXXX.p8'))
    expect(() => parseConfig('ASC_KEY_ID="ABC"')).toThrow(/missing ASC_ISSUER_ID, ASC_KEY_PATH/)
  })

  it('keeps the API key settings out of git', () => {
    expect(execFileSync('git', ['check-ignore', CONFIG], { cwd: ROOT, encoding: 'utf8' }).trim()).toBe(CONFIG)
  })

  it('exports for App Store Connect, uploading unless asked not to, with the build number left alone', () => {
    const up = exportOptions({ upload: true })
    expect(up).toMatch(/<key>method<\/key>\s*<string>app-store-connect<\/string>/)
    expect(up).toMatch(/<key>destination<\/key>\s*<string>upload<\/string>/)
    expect(up).toMatch(/<key>manageAppVersionAndBuildNumber<\/key>\s*<false\/>/)
    expect(exportOptions({ upload: false })).toMatch(/<key>destination<\/key>\s*<string>export<\/string>/)
  })
})
