import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { licences, packageOf } from './scripts/licences.mjs'
import { SUPPORT_EMAIL } from './src/support.ts'

const PRESET_SCENES = join(import.meta.dirname, 'src/world/preset-scenes.json')

/**
 * On the dev server only: the Scenes panel's "Save as default" posts the sky
 * here, and this writes it into src/world/preset-scenes.json under the mood's
 * id. src/world/presets.ts loads it in place of that mood's built-in scene.
 */
function savePresets(): Plugin {
  return {
    name: 'skyloom-save-preset',
    apply: 'serve',
    // The saved scene is the sky that's already playing, so don't reload the
    // page (which would stop the music); the next load picks the change up.
    // The file always exists: adding one would reload the page regardless.
    hotUpdate({ file, modules }) {
      if (file !== PRESET_SCENES) return
      for (const m of modules) this.environment.moduleGraph.invalidateModule(m)
      return []
    },
    configureServer(server) {
      server.middlewares.use('/__save-preset', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        let body = ''
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          try {
            const { id, scene } = JSON.parse(body)
            // Only the moods presets.ts defines.
            const presets = readFileSync(join(import.meta.dirname, 'src/world/presets.ts'), 'utf8')
            const ids = [...presets.matchAll(/^ {4}id: '([a-z0-9-]+)',$/gm)].map((m) => m[1])
            if (!ids.includes(id)) throw new Error(`no mood with the id ${JSON.stringify(id)}`)
            if (typeof scene?.settings !== 'object' || !Array.isArray(scene.objects)) throw new Error('no scene')
            const saved = JSON.parse(readFileSync(PRESET_SCENES, 'utf8'))
            saved[id] = { settings: scene.settings, objects: scene.objects }
            writeFileSync(PRESET_SCENES, formatScenes(saved, ids))
            res.end('saved')
          } catch (e) {
            res.statusCode = 400
            res.end(e instanceof Error ? e.message : String(e))
          }
        })
      })
    },
  }
}

/** In the moods' order, one object per line, so a change to a scene is a readable diff. */
function formatScenes(saved: Record<string, { settings: object; objects: object[] }>, order: string[]) {
  const ids = Object.keys(saved).sort((a, b) => order.indexOf(a) - order.indexOf(b))
  const scenes = ids.map((id) => {
    const objects = saved[id].objects.map((o) => `      ${JSON.stringify(o)}`).join(',\n')
    return `  ${JSON.stringify(id)}: {\n    "settings": ${JSON.stringify(saved[id].settings)},\n    "objects": [\n${objects}\n    ]\n  }`
  })
  return ids.length ? `{\n${scenes.join(',\n')}\n}\n` : '{}\n'
}

/**
 * The open-source licences for the About sheet, as /licences.json: served on
 * the dev server, and written into the build. The build fails if the bundle
 * uses a package the list (read from package-lock.json) doesn't have.
 */
function licenceList(): Plugin {
  return {
    name: 'skyloom-licences',
    configureServer(server) {
      server.middlewares.use('/licences.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(licences()))
      })
    },
    generateBundle(_options, bundle) {
      const list = licences()
      const listed = new Set(list.map((p) => p.name))
      const used = new Set<string>()
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk') continue
        for (const id of out.moduleIds) {
          const p = packageOf(id)
          if (p) used.add(p)
        }
      }
      if (used.size === 0) this.error('licences: found no packages in the bundle, so the check would pass on anything')
      const missing = [...used].filter((p) => !listed.has(p))
      if (missing.length) this.error(`licences: the bundle uses ${missing.join(', ')}, which the licence list doesn't have`)
      this.emitFile({ type: 'asset', fileName: 'licences.json', source: JSON.stringify(list) })
    },
  }
}

/** Fills in %SUPPORT_EMAIL% in the privacy and support pages, from src/support.ts. */
function supportEmail(): Plugin {
  return {
    name: 'skyloom-support-email',
    transformIndexHtml: (html) => html.replaceAll('%SUPPORT_EMAIL%', SUPPORT_EMAIL),
  }
}

const pkg = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'))
const pbxproj = readFileSync(join(import.meta.dirname, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8')
const build = pbxproj.match(/CURRENT_PROJECT_VERSION = (\w+);/)?.[1]
if (!build) throw new Error('No CURRENT_PROJECT_VERSION in the Xcode project')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), savePresets(), licenceList(), supportEmail()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(build),
  },
  build: {
    rolldownOptions: {
      // The app, plus the two pages the App Store listing and the About sheet link to.
      input: {
        main: join(import.meta.dirname, 'index.html'),
        privacy: join(import.meta.dirname, 'privacy/index.html'),
        support: join(import.meta.dirname, 'support/index.html'),
      },
    },
  },
})
