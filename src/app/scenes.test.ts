import { describe, expect, it } from 'vitest'
import type { Scene, Settings } from '../world/types'
import { INDEX_KEY, LEGACY_KEY, OPEN_KEY, SceneLibrary, nextName, sceneKey, type SavedStorage } from './scenes'

const MOODS = [
  { id: 'rain-on-glass', name: 'Rain on Glass' },
  { id: 'open-sea', name: 'Open Sea' },
]

const SETTINGS: Settings = { root: 2, scale: 'dreamy', tempo: 60, space: 0.65, volume: 0.8 }

const scene = (name: string, n = 1): Scene => ({
  name,
  settings: SETTINGS,
  objects: Array.from({ length: n }, (_, i) => ({ id: `o${i}`, kind: 'chime', x: 0.5, y: 0.5, volume: 0.75 }) as Scene['objects'][number]),
})

/** Storage backed by a Map, standing in for Preferences or localStorage; the Map lives on across "launches". */
function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  const writes: string[] = []
  const store: SavedStorage = {
    read: async (key) => data.get(key) ?? null,
    write: async (key, value) => {
      writes.push(key)
      data.set(key, value)
    },
  }
  return { data, writes, store }
}

/** A clock that moves on a minute per reading. */
function clock(start = 1_000_000) {
  let t = start
  return () => (t += 60_000)
}

/** What the controller does on an edit: make the scene the first time, mark it edited, save it and what's open. */
async function edit(lib: SceneLibrary, open: { sceneId: string | null; presetId: string | null }, s: Scene) {
  const meta = lib.find(open.sceneId) ?? lib.create(open.presetId)
  lib.touch(meta.id)
  await lib.save(meta.id, { ...s, name: meta.name })
  await lib.setOpen({ kind: 'scene', id: meta.id }, 0.8)
  return meta
}

describe('nextName', () => {
  it('takes the lowest free number from the first', () => {
    expect(nextName('Rain on Glass', [], 2)).toBe('Rain on Glass 2')
    expect(nextName('Rain on Glass', ['Rain on Glass 2'], 2)).toBe('Rain on Glass 3')
    expect(nextName('Rain on Glass', ['Rain on Glass 3'], 2)).toBe('Rain on Glass 2')
    expect(nextName('Untitled', ['Untitled 1', 'Untitled 2', 'Untitled 4'], 1)).toBe('Untitled 3')
  })
})

describe('SceneLibrary', () => {
  it('editing Rain on Glass makes "Rain on Glass 2", and a reload reopens it', async () => {
    const { store } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    expect(await lib.load()).toBeNull()

    const meta = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass', 3))
    expect(meta.name).toBe('Rain on Glass 2')
    expect(meta.from).toBe('rain-on-glass')

    const reloaded = await new SceneLibrary(store, MOODS).load()
    expect(reloaded?.kind).toBe('scene')
    if (reloaded?.kind !== 'scene') return
    expect(reloaded.meta.id).toBe(meta.id)
    expect(reloaded.scene.name).toBe('Rain on Glass 2')
    expect(reloaded.scene.objects).toHaveLength(3)
  })

  it('later edits save to the same scene', async () => {
    const { store } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const first = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass', 1))
    const again = await edit(lib, { sceneId: first.id, presetId: null }, scene('Rain on Glass 2', 2))
    expect(again.id).toBe(first.id)
    expect(lib.list).toHaveLength(1)
    expect(lib.list[0].editedAt).toBeGreaterThan(lib.list[0].createdAt)
  })

  it('editing another mood makes a second scene and leaves the first as it was', async () => {
    const { store, data, writes } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const rain = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass', 3))
    const rainSaved = data.get(sceneKey(rain.id))
    const rainMeta = { ...lib.find(rain.id) }

    writes.length = 0
    const sea = await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea', 5))
    expect(sea.name).toBe('Open Sea 2')
    expect(sea.id).not.toBe(rain.id)
    // The edit wrote only its own scene, the index and what's open.
    expect(writes).toEqual([sceneKey(sea.id), INDEX_KEY, OPEN_KEY])
    expect(data.get(sceneKey(rain.id))).toBe(rainSaved)

    const reloaded = new SceneLibrary(store, MOODS)
    const open = await reloaded.load()
    expect(open?.kind === 'scene' && open.meta.id).toBe(sea.id)
    expect(reloaded.list.map((m) => m.name)).toEqual(['Rain on Glass 2', 'Open Sea 2'])
    expect(reloaded.find(rain.id)).toEqual(rainMeta)
  })

  it('a second edit of the same mood takes the next number', async () => {
    const { store } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass'))
    const second = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass'))
    expect(second.name).toBe('Rain on Glass 3')
  })

  it('an empty sky starts as "Untitled 1"', async () => {
    const lib = new SceneLibrary(memory().store, MOODS, clock())
    expect(lib.create(null).name).toBe('Untitled 1')
    expect(lib.create(null).name).toBe('Untitled 2')
  })

  it('reopens an unedited mood or an empty sky, with the listener’s volume', async () => {
    const { store } = memory()
    const lib = new SceneLibrary(store, MOODS)
    await store.write(INDEX_KEY, '[]')
    await lib.setOpen({ kind: 'mood', id: 'open-sea' }, 0.4)
    expect(await new SceneLibrary(store, MOODS).load()).toEqual({ kind: 'mood', id: 'open-sea', volume: 0.4 })
    await lib.setOpen({ kind: 'empty', settings: SETTINGS }, 0.5)
    expect(await new SceneLibrary(store, MOODS).load()).toEqual({ kind: 'empty', settings: SETTINGS, volume: 0.5 })
  })

  it('starts on the default when the open scene is missing', async () => {
    const { store, data } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const meta = await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea'))
    data.delete(sceneKey(meta.id))
    expect(await new SceneLibrary(store, MOODS).load()).toBeNull()
  })

  describe('a save from the build before saved scenes', () => {
    const legacy = (presetId: string | null, name: string, objects = 4) =>
      JSON.stringify({ v: 2, presetId, scene: { ...scene(name, objects), settings: { ...SETTINGS, volume: 0.6 } } })

    it('an edited mood comes back as your first scene, numbered', async () => {
      const { store, data } = memory({ [LEGACY_KEY]: legacy(null, 'Open Sea (edited)', 8) })
      const lib = new SceneLibrary(store, MOODS)
      const restored = await lib.load()
      expect(restored?.kind).toBe('scene')
      if (restored?.kind !== 'scene') return
      expect(restored.meta).toMatchObject({ name: 'Open Sea 2', from: 'open-sea' })
      expect(restored.scene.objects).toHaveLength(8)
      expect(restored.volume).toBe(0.6)
      // The old save stays for older builds, and the next launch reads the new format.
      expect(data.has(LEGACY_KEY)).toBe(true)
      const next = await new SceneLibrary(store, MOODS).load()
      expect(next?.kind === 'scene' && next.meta.id).toBe(restored.meta.id)
      // An edit of the same mood now takes the next number.
      expect(lib.create('open-sea').name).toBe('Open Sea 3')
    })

    it('an edited empty sky becomes "Untitled 1"', async () => {
      const { store } = memory({ [LEGACY_KEY]: legacy(null, 'Untitled') })
      const restored = await new SceneLibrary(store, MOODS).load()
      expect(restored?.kind === 'scene' && restored.meta).toMatchObject({ name: 'Untitled 1', from: null })
    })

    it('an unedited mood just reopens it, with no scene made', async () => {
      const { store } = memory({ [LEGACY_KEY]: legacy('rain-on-glass', 'Rain on Glass') })
      const lib = new SceneLibrary(store, MOODS)
      expect(await lib.load()).toEqual({ kind: 'mood', id: 'rain-on-glass', volume: 0.6 })
      expect(lib.list).toEqual([])
      expect(await new SceneLibrary(store, MOODS).load()).toEqual({ kind: 'mood', id: 'rain-on-glass', volume: 0.6 })
    })

    it('runs only once: a later save in the old key is ignored', async () => {
      const { store, data } = memory({ [LEGACY_KEY]: legacy(null, 'Open Sea (edited)') })
      await new SceneLibrary(store, MOODS).load()
      data.set(LEGACY_KEY, legacy(null, 'Rain on Glass (edited)'))
      const lib = new SceneLibrary(store, MOODS)
      await lib.load()
      expect(lib.list.map((m) => m.name)).toEqual(['Open Sea 2'])
    })

    it('ignores nothing saved or an unreadable save', async () => {
      expect(await new SceneLibrary(memory().store, MOODS).load()).toBeNull()
      expect(await new SceneLibrary(memory({ [LEGACY_KEY]: '{oops' }).store, MOODS).load()).toBeNull()
    })
  })
})
