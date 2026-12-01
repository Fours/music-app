import type { Scene, Settings } from '../world/types'

/**
 * Your scenes (milestone 4, T1). The first edit of a mood or an empty sky makes
 * it one of your scenes, and later edits save to it. Each scene is stored on
 * its own, so an edit writes only that scene and the index:
 *
 * - `skyloom:scenes`: the index, a list of `SceneMeta`.
 * - `skyloom:scene:<id>`: one scene, `{ v: 1, scene }`.
 * - `skyloom:open`: what to reopen at launch, and the listener's volume.
 *
 * Volume belongs to the listener, not the scene, so it's kept with what's open:
 * turning it up isn't an edit and doesn't move a scene up the list.
 *
 * This module only talks to the storage it's given, so it can be tested with a
 * Map. The app gives it storage.ts (Preferences in iOS, localStorage on the web).
 */

export interface SceneMeta {
  id: string
  name: string
  /** The mood it was made from, or null for an empty sky. */
  from: string | null
  createdAt: number
  editedAt: number
}

/** What's on screen: a saved scene, an unedited mood, or an unedited empty sky. */
export type Open = { kind: 'scene'; id: string } | { kind: 'mood'; id: string } | { kind: 'empty'; settings: Settings }

/** What launch reopens, ready to load. `volume` is the listener's, when one was saved. */
export type Restored = ({ kind: 'scene'; meta: SceneMeta; scene: Scene } | { kind: 'mood'; id: string } | { kind: 'empty'; settings: Settings }) & {
  volume?: number
}

export interface SavedStorage {
  read(key: string): Promise<string | null>
  /** Writes and removals land in the order they're made. */
  write(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

/** A deleted scene, kept so Undo can put it back as it was, in the same place. */
export interface Removed {
  meta: SceneMeta
  scene: Scene
  /** Where it was in the index. */
  position: number
}

export interface Mood {
  id: string
  name: string
}

export const INDEX_KEY = 'skyloom:scenes'
export const OPEN_KEY = 'skyloom:open'
export const sceneKey = (id: string) => `skyloom:scene:${id}`
/** The one autosave before saved scenes, from when the app was called Drift. Read once, then left for older builds. */
export const LEGACY_KEY = 'drift:scene'
const DEFAULT_VOLUME = 0.8
/** The longest name a scene can have. */
export const MAX_NAME = 60

/** `base` with the lowest free number from `first`: "Rain on Glass 2", "Untitled 1". */
export function nextName(base: string, taken: Iterable<string>, first: number): string {
  const names = new Set(taken)
  let n = first
  while (names.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/** A name without its number: "Rain on Glass 2" → "Rain on Glass". A name that's only a number keeps it. */
export function baseName(name: string): string {
  return name.replace(/^(.*\S)\s+\d+$/, '$1')
}

/** Your scenes as the Scenes sheet lists them: most recently edited first. */
export function recent(list: SceneMeta[]): SceneMeta[] {
  return [...list].sort((a, b) => b.editedAt - a.editedAt)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * When a scene was last edited, for its card: "Just now", "12 min ago",
 * "3 h ago" earlier today, "Yesterday", then "14 Nov", with the year if it isn't this one.
 */
export function editedLabel(at: number, now: number): string {
  const ago = now - at
  if (ago < 60_000) return 'Just now'
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`
  const then = new Date(at)
  const today = new Date(now)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (day(then) === day(today)) return `${Math.floor(ago / 3_600_000)} h ago`
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime()
  if (day(then) === yesterday) return 'Yesterday'
  const date = `${then.getDate()} ${MONTHS[then.getMonth()]}`
  return then.getFullYear() === today.getFullYear() ? date : `${date} ${then.getFullYear()}`
}

const newSceneId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export class SceneLibrary {
  /** The index, in the order scenes were made. */
  list: SceneMeta[] = []

  private store: SavedStorage
  private moods: Mood[]
  private now: () => number

  constructor(store: SavedStorage, moods: Mood[], now: () => number = Date.now) {
    this.store = store
    this.moods = moods
    this.now = now
  }

  find(id: string | null): SceneMeta | undefined {
    return id ? this.list.find((m) => m.id === id) : undefined
  }

  /**
   * Reads the index and what was open, moving the one autosave over first if
   * there's no index yet. Null means nothing to reopen: start on the default.
   */
  async load(): Promise<Restored | null> {
    const index = parseIndex(await this.store.read(INDEX_KEY))
    if (!index) return this.migrate()
    this.list = index
    const record = parseOpen(await this.store.read(OPEN_KEY))
    if (!record) return null
    const { open, volume } = record
    if (open.kind === 'mood') return this.moods.some((m) => m.id === open.id) ? { kind: 'mood', id: open.id, volume } : null
    if (open.kind === 'empty') return { kind: 'empty', settings: open.settings, volume }
    const meta = this.find(open.id)
    const scene = meta && parseScene(await this.store.read(sceneKey(meta.id)))
    if (!meta || !scene) return null
    return { kind: 'scene', meta, scene: { ...scene, name: meta.name }, volume }
  }

  /** One saved scene, with its name from the index; null if it's missing or can't be read. */
  async read(id: string): Promise<Scene | null> {
    const meta = this.find(id)
    const scene = meta && parseScene(await this.store.read(sceneKey(meta.id)))
    return meta && scene ? { ...scene, name: meta.name } : null
  }

  /**
   * Makes a new scene for a sky being edited for the first time: from mood
   * `from` it's the mood's name and the lowest free number from 2 (the mood is
   * the first); from an empty sky, "Untitled 1" and up. Saved by `save`.
   */
  create(from: string | null): SceneMeta {
    const mood = this.moods.find((m) => m.id === from)
    const names = this.list.map((m) => m.name)
    const name = mood ? nextName(mood.name, names, 2) : nextName('Untitled', names, 1)
    const at = this.now()
    const meta: SceneMeta = { id: newSceneId(), name, from: mood ? mood.id : null, createdAt: at, editedAt: at }
    this.list = [...this.list, meta]
    return meta
  }

  /**
   * Renames a scene, writing only the index (a scene's name is read from it).
   * The name is trimmed and cut to `MAX_NAME`; an empty one keeps the old name.
   * Renaming isn't an edit of the sky, so the scene keeps its place in the list.
   * Returns the scene's entry, or undefined if it's unknown.
   */
  async rename(id: string, name: string): Promise<SceneMeta | undefined> {
    const meta = this.find(id)
    const next = name.trim().slice(0, MAX_NAME).trim()
    if (!meta || !next || next === meta.name) return meta
    const renamed = { ...meta, name: next }
    this.list = this.list.map((m) => (m.id === id ? renamed : m))
    await this.store.write(INDEX_KEY, JSON.stringify(this.list))
    return renamed
  }

  /**
   * Copies a scene under its base name and the next free number from 2
   * ("Night walk" → "Night walk 2"), edited now, so it's at the top of the list.
   * `live` is the sky on screen when the scene is open, since its last edit can
   * still be waiting to save. Null if there's nothing to copy.
   */
  async duplicate(id: string, live?: Scene): Promise<SceneMeta | null> {
    const meta = this.find(id)
    const scene = live ?? (await this.read(id))
    if (!meta || !scene) return null
    const at = this.now()
    const copy: SceneMeta = {
      id: newSceneId(),
      name: nextName(baseName(meta.name), this.list.map((m) => m.name), 2),
      from: meta.from,
      createdAt: at,
      editedAt: at,
    }
    this.list = [...this.list, copy]
    await this.save(copy.id, { ...structuredClone(scene), name: copy.name })
    return copy
  }

  /**
   * Deletes a scene: the index first, then the scene, so the index never names
   * a missing scene. Returns what Undo needs to put it back, or null if it's
   * unknown. `live` is the sky on screen when the scene is open.
   */
  async remove(id: string, live?: Scene): Promise<Removed | null> {
    const position = this.list.findIndex((m) => m.id === id)
    if (position < 0) return null
    const meta = this.list[position]
    const scene = live ? structuredClone(live) : await this.read(id)
    this.list = this.list.filter((m) => m.id !== id)
    const writes = [this.store.write(INDEX_KEY, JSON.stringify(this.list)), this.store.remove(sceneKey(id))]
    await Promise.all(writes)
    // A scene that couldn't be read can't come back, but it's still deleted.
    return scene ? { meta, scene: { ...scene, name: meta.name }, position } : null
  }

  /** Undoes `remove`: the scene comes back as it was, in the same place in the index and the list. */
  async restore({ meta, scene, position }: Removed) {
    if (this.find(meta.id)) return
    const list = [...this.list]
    list.splice(Math.min(position, list.length), 0, meta)
    this.list = list
    await this.save(meta.id, scene)
  }

  /** Marks a scene as edited now. */
  touch(id: string) {
    const at = this.now()
    this.list = this.list.map((m) => (m.id === id ? { ...m, editedAt: at } : m))
  }

  /**
   * Writes one scene and the index, as they are now. Both writes are made at
   * once, scene first, so a `setOpen` made straight after lands last: the
   * index never names a scene that isn't there, and what's open is always in it.
   */
  async save(id: string, scene: Scene) {
    const writes = [
      this.store.write(sceneKey(id), JSON.stringify({ v: 1, scene })),
      this.store.write(INDEX_KEY, JSON.stringify(this.list)),
    ]
    await Promise.all(writes)
  }

  /** Writes what's open, to reopen at launch. */
  async setOpen(open: Open, volume: number) {
    await this.store.write(OPEN_KEY, JSON.stringify({ v: 1, open, volume }))
  }

  /**
   * The first launch with saved scenes. An edited sky becomes your first scene
   * and reopens; an unedited mood just reopens. The old save stays where it is,
   * unused, so an older build still finds it.
   */
  private async migrate(): Promise<Restored | null> {
    const old = parseLegacy(await this.store.read(LEGACY_KEY))
    if (!old) return null
    const volume = old.scene.settings?.volume
    const mood = this.moods.find((m) => m.id === old.presetId)
    if (mood) {
      await this.store.write(INDEX_KEY, '[]')
      await this.setOpen({ kind: 'mood', id: mood.id }, volume ?? DEFAULT_VOLUME)
      return { kind: 'mood', id: mood.id, volume }
    }
    // Its name was the mood's with " (edited)" added, or "Untitled".
    const base = old.scene.name.replace(/ \(edited\)$/, '')
    const from = this.moods.find((m) => m.name === base)
    const meta = this.create(from?.id ?? null)
    if (!from && base && base !== 'Untitled') meta.name = base
    const scene = { ...old.scene, name: meta.name }
    await this.save(meta.id, scene)
    await this.setOpen({ kind: 'scene', id: meta.id }, volume ?? DEFAULT_VOLUME)
    return { kind: 'scene', meta, scene, volume }
  }
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function parseIndex(raw: string | null): SceneMeta[] | null {
  const data = parseJson(raw)
  if (!Array.isArray(data)) return null
  return data.filter(
    (m): m is SceneMeta =>
      typeof m?.id === 'string' && typeof m.name === 'string' && typeof m.createdAt === 'number' && typeof m.editedAt === 'number',
  ).map((m) => ({ ...m, from: typeof m.from === 'string' ? m.from : null }))
}

function parseOpen(raw: string | null): { open: Open; volume?: number } | null {
  const data = parseJson(raw) as { v?: number; open?: Open; volume?: unknown } | null
  if (data?.v !== 1 || !data.open) return null
  const { open } = data
  const volume = typeof data.volume === 'number' ? data.volume : undefined
  if ((open.kind === 'scene' || open.kind === 'mood') && typeof open.id === 'string') return { open, volume }
  if (open.kind === 'empty' && typeof open.settings === 'object' && open.settings) return { open, volume }
  return null
}

function parseScene(raw: string | null): Scene | null {
  const data = parseJson(raw) as { v?: number; scene?: Scene } | null
  if (data?.v !== 1 || !Array.isArray(data.scene?.objects)) return null
  return repair(data.scene)
}

/** Repairs positions that older saves could store as null (from NaN). */
function repair(scene: Scene): Scene {
  const pos = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0.5)
  for (const o of scene.objects) {
    o.x = pos(o.x)
    o.y = pos(o.y)
  }
  return scene
}

/** The one autosave, `{ v: 1 | 2, presetId, scene }`. */
export function parseLegacy(raw: string | null): { scene: Scene; presetId: string | null } | null {
  const data = parseJson(raw) as { v?: number; presetId?: string | null; scene?: Scene } | null
  if ((data?.v !== 1 && data?.v !== 2) || !Array.isArray(data.scene?.objects)) return null
  const scene = data.scene
  // v1 stored volumes for a linear slider; move them to the same loudness on the decibel slider.
  if (data.v === 1) {
    const toDb = (v: unknown, ref: number) =>
      typeof v === 'number' && v > 0 ? Math.round(Math.max(0.1, Math.min(1, ref + (20 * Math.log10(v / ref)) / 36)) * 100) / 100 : v
    for (const o of scene.objects) o.volume = toDb(o.volume, 0.75) as number
    if (scene.settings) scene.settings.volume = toDb(scene.settings.volume, 0.8) as number
  }
  return { scene: repair(scene), presetId: data.presetId ?? null }
}
