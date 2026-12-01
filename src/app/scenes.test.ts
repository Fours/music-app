import { describe, expect, it } from 'vitest'
import type { Scene, Settings } from '../world/types'
import {
  INDEX_KEY,
  LEGACY_KEY,
  MAX_NAME,
  OPEN_KEY,
  SceneLibrary,
  baseName,
  editedLabel,
  nextName,
  recent,
  sceneKey,
  type SavedStorage,
} from './scenes'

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
    remove: async (key) => {
      writes.push(`-${key}`)
      data.delete(key)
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

describe('your scenes in the Scenes sheet', () => {
  it('lists the most recently edited first', async () => {
    const { store } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const rain = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass'))
    const sea = await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea'))
    const blank = await edit(lib, { sceneId: null, presetId: null }, scene('Untitled'))
    expect(recent(lib.list).map((m) => m.name)).toEqual(['Untitled 1', 'Open Sea 2', 'Rain on Glass 2'])
    // Editing one moves it to the top; the index itself keeps the order they were made in.
    await edit(lib, { sceneId: rain.id, presetId: null }, scene('Rain on Glass 2', 2))
    expect(recent(lib.list).map((m) => m.id)).toEqual([rain.id, blank.id, sea.id])
    expect(lib.list.map((m) => m.id)).toEqual([rain.id, sea.id, blank.id])
  })

  it('opening a scene reads it without moving it up the list', async () => {
    const { store, writes } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const rain = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass', 3))
    await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea'))
    const order = recent(lib.list).map((m) => m.id)
    writes.length = 0
    const opened = await lib.read(rain.id)
    expect(opened?.name).toBe('Rain on Glass 2')
    expect(opened?.objects).toHaveLength(3)
    expect(writes).toEqual([])
    expect(recent(lib.list).map((m) => m.id)).toEqual(order)
  })

  it('reads nothing for a missing, unknown or unreadable scene', async () => {
    const { store, data } = memory()
    const lib = new SceneLibrary(store, MOODS, clock())
    const meta = await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea'))
    expect(await lib.read('nope')).toBeNull()
    data.set(sceneKey(meta.id), '{oops')
    expect(await lib.read(meta.id)).toBeNull()
    data.delete(sceneKey(meta.id))
    expect(await lib.read(meta.id)).toBeNull()
  })

  describe('when it was last edited', () => {
    const now = new Date(2026, 10, 20, 15, 30).getTime()
    const at = (...d: [number, number, number, number, number]) => new Date(...d).getTime()

    it('says "Just now" for under a minute, and minutes for under an hour', () => {
      expect(editedLabel(now - 20_000, now)).toBe('Just now')
      expect(editedLabel(now + 5_000, now)).toBe('Just now')
      expect(editedLabel(now - 60_000, now)).toBe('1 min ago')
      expect(editedLabel(now - 12 * 60_000, now)).toBe('12 min ago')
      expect(editedLabel(now - 59 * 60_000, now)).toBe('59 min ago')
    })

    it('says hours earlier today, then "Yesterday"', () => {
      expect(editedLabel(at(2026, 10, 20, 12, 10), now)).toBe('3 h ago')
      expect(editedLabel(at(2026, 10, 20, 0, 5), now)).toBe('15 h ago')
      expect(editedLabel(at(2026, 10, 19, 23, 50), now)).toBe('Yesterday')
      expect(editedLabel(at(2026, 10, 19, 0, 1), now)).toBe('Yesterday')
    })

    it('gives the date before that, with the year only if it isn’t this one', () => {
      expect(editedLabel(at(2026, 10, 14, 9, 0), now)).toBe('14 Nov')
      expect(editedLabel(at(2026, 0, 2, 9, 0), now)).toBe('2 Jan')
      expect(editedLabel(at(2025, 11, 31, 9, 0), now)).toBe('31 Dec 2025')
      // Yesterday across a new year.
      expect(editedLabel(at(2025, 11, 31, 22, 0), at(2026, 0, 1, 9, 0))).toBe('Yesterday')
    })
  })
})

describe('rename, duplicate and delete', () => {
  /** A library with three scenes, made in this order, the last edited most recently. */
  async function three() {
    const mem = memory()
    const lib = new SceneLibrary(mem.store, MOODS, clock())
    const rain = await edit(lib, { sceneId: null, presetId: 'rain-on-glass' }, scene('Rain on Glass', 3))
    const sea = await edit(lib, { sceneId: null, presetId: 'open-sea' }, scene('Open Sea', 2))
    const blank = await edit(lib, { sceneId: null, presetId: null }, scene('Untitled', 1))
    mem.writes.length = 0
    return { ...mem, lib, rain, sea, blank }
  }

  it('a scene’s base name drops its number', () => {
    expect(baseName('Rain on Glass 2')).toBe('Rain on Glass')
    expect(baseName('Night walk')).toBe('Night walk')
    expect(baseName('Take 5 12')).toBe('Take 5')
    expect(baseName('2046')).toBe('2046')
  })

  it('rename writes only the index, keeps the scene’s place, and reloads with the new name', async () => {
    const { store, data, writes, lib, rain } = await three()
    const order = recent(lib.list).map((m) => m.id)
    const saved = data.get(sceneKey(rain.id))
    const editedAt = lib.find(rain.id)?.editedAt
    const renamed = await lib.rename(rain.id, '  Night walk  ')
    expect(renamed?.name).toBe('Night walk')
    expect(writes).toEqual([INDEX_KEY])
    expect(data.get(sceneKey(rain.id))).toBe(saved)
    expect(lib.find(rain.id)?.editedAt).toBe(editedAt)
    expect(recent(lib.list).map((m) => m.id)).toEqual(order)

    const reloaded = new SceneLibrary(store, MOODS)
    await reloaded.load()
    expect(reloaded.find(rain.id)?.name).toBe('Night walk')
    expect((await reloaded.read(rain.id))?.name).toBe('Night walk')
  })

  it('an empty name keeps the old one; names needn’t be unique; long names are cut', async () => {
    const { writes, lib, rain, sea } = await three()
    expect((await lib.rename(rain.id, '   '))?.name).toBe('Rain on Glass 2')
    expect(writes).toEqual([])
    expect((await lib.rename(rain.id, 'Open Sea 2'))?.name).toBe('Open Sea 2')
    expect(lib.find(sea.id)?.name).toBe('Open Sea 2')
    expect((await lib.rename(rain.id, 'x'.repeat(100)))?.name).toHaveLength(MAX_NAME)
    expect(await lib.rename('nope', 'Anything')).toBeUndefined()
  })

  it('duplicate copies the scene with the next number, at the top, without changing the original', async () => {
    const { data, writes, lib, rain } = await three()
    await lib.rename(rain.id, 'Night walk')
    const saved = data.get(sceneKey(rain.id))
    const before = { ...lib.find(rain.id) }
    writes.length = 0

    const copy = await lib.duplicate(rain.id)
    expect(copy?.name).toBe('Night walk 2')
    expect(copy?.from).toBe('rain-on-glass')
    expect(writes).toEqual([sceneKey(copy!.id), INDEX_KEY])
    expect(recent(lib.list)[0].id).toBe(copy!.id)
    expect((await lib.read(copy!.id))?.objects).toHaveLength(3)
    expect(data.get(sceneKey(rain.id))).toBe(saved)
    expect(lib.find(rain.id)).toEqual(before)

    // Again, and from a numbered name: the lowest free number on the base name.
    expect((await lib.duplicate(rain.id))?.name).toBe('Night walk 3')
    expect((await lib.duplicate(copy!.id))?.name).toBe('Night walk 4')
  })

  it('duplicating the open scene copies the sky on screen', async () => {
    const { lib, sea } = await three()
    const copy = await lib.duplicate(sea.id, scene('Open Sea 2', 7))
    expect(copy?.name).toBe('Open Sea 3')
    expect((await lib.read(copy!.id))?.objects).toHaveLength(7)
    expect(await lib.duplicate('nope')).toBeNull()
  })

  it('delete removes the index entry first, then the scene', async () => {
    const { store, data, writes, lib, sea } = await three()
    const removed = await lib.remove(sea.id)
    expect(writes).toEqual([INDEX_KEY, `-${sceneKey(sea.id)}`])
    expect(data.has(sceneKey(sea.id))).toBe(false)
    expect(lib.find(sea.id)).toBeUndefined()
    expect(removed).toMatchObject({ meta: { id: sea.id, name: 'Open Sea 2' }, position: 1 })
    expect(removed?.scene.objects).toHaveLength(2)

    const reloaded = new SceneLibrary(store, MOODS)
    await reloaded.load()
    expect(reloaded.list.map((m) => m.name)).toEqual(['Rain on Glass 2', 'Untitled 1'])
    expect(await lib.remove('nope')).toBeNull()
  })

  it('undo puts a deleted scene back as it was, in the same place', async () => {
    const { store, data, lib, rain, sea, blank } = await three()
    const index = data.get(INDEX_KEY)
    const saved = data.get(sceneKey(sea.id))
    const order = recent(lib.list).map((m) => m.id)

    const removed = await lib.remove(sea.id)
    await lib.restore(removed!)
    expect(lib.list.map((m) => m.id)).toEqual([rain.id, sea.id, blank.id])
    expect(recent(lib.list).map((m) => m.id)).toEqual(order)
    expect(data.get(INDEX_KEY)).toBe(index)
    expect(data.get(sceneKey(sea.id))).toBe(saved)

    // Twice does nothing more.
    await lib.restore(removed!)
    expect(lib.list).toHaveLength(3)
    const reloaded = new SceneLibrary(store, MOODS)
    await reloaded.load()
    expect((await reloaded.read(sea.id))?.objects).toHaveLength(2)
  })

  it('deleting the open scene keeps the sky on screen for Undo, even an unsaved edit', async () => {
    const { lib, rain } = await three()
    const removed = await lib.remove(rain.id, scene('Rain on Glass 2', 5))
    expect(removed?.scene.objects).toHaveLength(5)
    await lib.restore(removed!)
    expect((await lib.read(rain.id))?.objects).toHaveLength(5)
    expect(lib.list[0].id).toBe(rain.id)
  })
})
