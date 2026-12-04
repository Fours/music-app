#!/usr/bin/env node
/**
 * npm run ios:release: build the iOS app and upload it to App Store Connect,
 * for TestFlight and review.
 *
 * 1. Bumps the build number (CURRENT_PROJECT_VERSION) in the Xcode project.
 *    It goes first because vite.config.ts reads it into the About sheet.
 * 2. Builds the web app, runs the offline check and copies it in (cap sync).
 * 3. Archives into Xcode's Archives folder, so the Organizer lists it (and
 *    can generate its privacy report).
 * 4. Exports for App Store Connect and uploads, signing with the project's
 *    team. Signing and the upload authenticate with an App Store Connect API
 *    key, set in the gitignored scripts/release.config.local (copy the
 *    .example next to it).
 *
 * --no-upload stops after the archive: for checking what goes into the app.
 *
 * The bumped build number stays in the project whether or not the upload
 * works; commit it with the release. A failed build only skips a number.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const PBXPROJ = join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj')
export const CONFIG = join(ROOT, 'scripts/release.config.local')
const CONFIG_KEYS = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_PATH']

/** The project with every CURRENT_PROJECT_VERSION raised by one, and the new number. */
export function bumpBuild(pbxproj) {
  const builds = new Set([...pbxproj.matchAll(/CURRENT_PROJECT_VERSION = (\w+);/g)].map((m) => m[1]))
  if (builds.size !== 1) throw new Error(`Expected one build number in the Xcode project, found ${[...builds].join(', ') || 'none'}`)
  const [current] = builds
  if (!/^\d+$/.test(current)) throw new Error(`The build number ${current} isn't a whole number`)
  const build = String(Number(current) + 1)
  return { text: pbxproj.replaceAll(`CURRENT_PROJECT_VERSION = ${current};`, `CURRENT_PROJECT_VERSION = ${build};`), build }
}

/** KEY="value" lines, as in deploy.config.local; # starts a comment. */
export function parseConfig(text) {
  const config = {}
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"#]*?)"?\s*(#.*)?$/)
    if (m) config[m[1]] = m[2]
  }
  const missing = CONFIG_KEYS.filter((k) => !config[k])
  if (missing.length) throw new Error(`scripts/release.config.local is missing ${missing.join(', ')}`)
  config.ASC_KEY_PATH = config.ASC_KEY_PATH.replace(/^~(?=\/)/, homedir())
  return config
}

/** ExportOptions.plist: an App Store Connect build, uploaded as it's exported. */
export function exportOptions({ upload }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>destination</key>
	<string>${upload ? 'upload' : 'export'}</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>manageAppVersionAndBuildNumber</key>
	<false/>
	<key>uploadSymbols</key>
	<true/>
</dict>
</plist>
`
}

function run(cmd, args) {
  console.log(`\n$ ${cmd} ${args.join(' ')}`)
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' })
}

function main() {
  const upload = !process.argv.includes('--no-upload')
  let auth = []
  if (upload) {
    if (!existsSync(CONFIG)) throw new Error('No scripts/release.config.local: copy scripts/release.config.local.example and fill it in')
    const c = parseConfig(readFileSync(CONFIG, 'utf8'))
    if (!existsSync(c.ASC_KEY_PATH)) throw new Error(`No API key at ${c.ASC_KEY_PATH}`)
    auth = ['-allowProvisioningUpdates', '-authenticationKeyPath', c.ASC_KEY_PATH, '-authenticationKeyID', c.ASC_KEY_ID, '-authenticationKeyIssuerID', c.ASC_ISSUER_ID]
  }

  const { text, build } = bumpBuild(readFileSync(PBXPROJ, 'utf8'))
  writeFileSync(PBXPROJ, text)
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  console.log(`Skyloom ${version} (${build})`)

  run('npm', ['run', 'build'])
  run('npm', ['run', 'check:offline'])
  run('npx', ['cap', 'sync', 'ios'])

  const day = new Date().toISOString().slice(0, 10)
  const dir = join(homedir(), 'Library/Developer/Xcode/Archives', day)
  mkdirSync(dir, { recursive: true })
  const archive = join(dir, `Skyloom ${version} (${build}).xcarchive`)
  run('xcodebuild', [
    '-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Release',
    '-destination', 'generic/platform=iOS', '-archivePath', archive, ...auth, 'archive',
  ])
  console.log(`\nArchived: ${archive}`)
  if (!upload) return

  const work = mkdtempSync(join(tmpdir(), 'skyloom-release-'))
  const options = join(work, 'ExportOptions.plist')
  writeFileSync(options, exportOptions({ upload }))
  run('xcodebuild', ['-exportArchive', '-archivePath', archive, '-exportOptionsPlist', options, '-exportPath', work, ...auth])
  console.log(`\nUploaded Skyloom ${version} (${build}). It shows in App Store Connect → TestFlight once it has processed.`)
  console.log('Commit the new build number in ios/App/App.xcodeproj/project.pbxproj.')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main()
  } catch (e) {
    console.error(`\n${e.message}`)
    process.exit(1)
  }
}
