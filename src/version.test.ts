import { describe, expect, it } from 'vitest'
import pbxproj from '../ios/App/App.xcodeproj/project.pbxproj?raw'
import pkg from '../package.json'

const settings = (key: string) => [...pbxproj.matchAll(new RegExp(`${key} = ([^;]+);`, 'g'))].map((m) => m[1])

describe('version', () => {
  it('is package.json\'s, and Xcode shows the same in every configuration', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/)
    const marketing = settings('MARKETING_VERSION')
    expect(marketing.length).toBeGreaterThan(0)
    for (const v of marketing) expect(v).toBe(pkg.version)
    expect(__APP_VERSION__).toBe(pkg.version)
  })

  it('has one build number, which the app shows', () => {
    const builds = new Set(settings('CURRENT_PROJECT_VERSION'))
    expect(builds.size).toBe(1)
    expect(__APP_BUILD__).toBe([...builds][0])
  })
})
