import { describe, expect, it, vi } from 'vitest'
import type { Scene } from '../world/types'
import type { SceneMeta } from './scenes'
import { Thumbnails } from './thumbnails'

const meta = (id: string, editedAt = 1): SceneMeta => ({ id, name: id, from: null, createdAt: 0, editedAt })
const scene = (name: string): Scene => ({ name, settings: { root: 0, scale: 'dreamy', tempo: 60, space: 0.5, volume: 0.8 }, objects: [] })

/** Thumbnails over fake storage and painting: each drawing is the scene's name and its edit time. */
function setup(saved: Record<string, string> = {}) {
  const loads: string[] = []
  const load = vi.fn(async (m: SceneMeta) => {
    loads.push(m.id)
    return m.id in saved ? scene(`${saved[m.id]}@${m.editedAt}`) : null
  })
  const paint = vi.fn((s: Scene) => `img:${s.name}`)
  const thumbs = new Thumbnails(load, paint, () => Promise.resolve())
  return { thumbs, load, paint, loads }
}

/** Lets the drawing queue run to the end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Thumbnails', () => {
  it('draws every scene its own sky, in the order they were asked for', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `s${i}`)
    const { thumbs, paint, loads } = setup(Object.fromEntries(ids.map((id) => [id, `sky ${id}`])))
    for (const id of ids) thumbs.want(meta(id))
    await settle()
    expect(loads).toEqual(ids)
    expect(paint).toHaveBeenCalledTimes(30)
    const urls = ids.map((id) => thumbs.url(id))
    expect(urls).toEqual(ids.map((id) => `img:sky ${id}@1`))
    expect(new Set(urls).size).toBe(30)
  })

  it('opening the sheet again draws nothing new', async () => {
    const { thumbs, paint } = setup({ a: 'a', b: 'b' })
    thumbs.want(meta('a'))
    thumbs.want(meta('b'))
    await settle()
    thumbs.want(meta('a'))
    thumbs.want(meta('b'))
    await settle()
    expect(paint).toHaveBeenCalledTimes(2)
  })

  it('draws a scene again after an edit, showing the last drawing meanwhile', async () => {
    const { thumbs, paint } = setup({ a: 'a' })
    thumbs.want(meta('a', 1))
    await settle()
    thumbs.want(meta('a', 2))
    expect(thumbs.url('a')).toBe('img:a@1')
    await settle()
    expect(thumbs.url('a')).toBe('img:a@2')
    expect(paint).toHaveBeenCalledTimes(2)
  })

  it('draws only the latest of several edits still waiting', async () => {
    const { thumbs, paint } = setup({ a: 'a', b: 'b' })
    thumbs.want(meta('b', 1))
    thumbs.want(meta('a', 1))
    thumbs.want(meta('a', 2))
    thumbs.want(meta('a', 3))
    await settle()
    expect(paint.mock.calls.map(([s]) => s.name)).toEqual(['b@1', 'a@3'])
  })

  it('tells listeners when a drawing arrives', async () => {
    const { thumbs } = setup({ a: 'a' })
    const heard = vi.fn()
    const stop = thumbs.subscribe(heard)
    thumbs.want(meta('a'))
    await settle()
    expect(heard).toHaveBeenCalledTimes(1)
    stop()
    thumbs.want(meta('a', 2))
    await settle()
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('leaves a scene that can’t be read undrawn, and carries on with the rest', async () => {
    const { thumbs } = setup({ b: 'b' })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    thumbs.want(meta('a'))
    thumbs.want(meta('b'))
    await settle()
    expect(thumbs.url('a')).toBeNull()
    expect(thumbs.url('b')).toBe('img:b@1')
    warn.mockRestore()
  })
})
