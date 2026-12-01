import { draw } from '../world/render'
import { World } from '../world/sim'
import type { Scene } from '../world/types'
import type { SceneMeta } from './scenes'

/** The side of a scene card's drawing, in CSS px. Matches `.scene-swatch`. */
export const THUMBNAIL_SIZE = 52

const keyOf = (meta: SceneMeta) => `${meta.id}:${meta.editedAt}`

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/**
 * Small drawings of your scenes for the Scenes sheet (milestone 4, T2). Each is
 * drawn once per scene and edit, then kept for as long as the app is open, so
 * opening the sheet again draws nothing. Drawings are made one at a time with a
 * frame between them, so the sheet opens at once and fills in as they arrive;
 * until a scene's new drawing is ready, its last one stands in.
 */
export class Thumbnails {
  private drawn = new Map<string, { key: string; url: string }>()
  /** Scenes waiting to be drawn, by id: only the latest edit of each is drawn. */
  private wanted = new Map<string, SceneMeta>()
  private listeners = new Set<() => void>()
  private running = false
  private load: (meta: SceneMeta) => Promise<Scene | null> | Scene | null
  private paint: (scene: Scene) => string
  private pause: () => Promise<void>

  constructor(
    load: (meta: SceneMeta) => Promise<Scene | null> | Scene | null,
    paint: (scene: Scene) => string,
    pause: () => Promise<void> = nextFrame,
  ) {
    this.load = load
    this.paint = paint
    this.pause = pause
  }

  /** The scene's drawing, possibly from before its latest edit; null until one is made. */
  url(id: string): string | null {
    return this.drawn.get(id)?.url ?? null
  }

  /** Asks for a drawing of the scene as of its latest edit, unless there is one. */
  want(meta: SceneMeta) {
    if (this.drawn.get(meta.id)?.key === keyOf(meta)) return
    this.wanted.set(meta.id, meta)
    void this.pump()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private async pump() {
    if (this.running) return
    this.running = true
    try {
      while (this.wanted.size) {
        const [id, meta] = this.wanted.entries().next().value!
        this.wanted.delete(id)
        if (this.drawn.get(id)?.key === keyOf(meta)) continue
        try {
          const scene = await this.load(meta)
          if (!scene) continue
          this.drawn.set(id, { key: keyOf(meta), url: this.paint(scene) })
          for (const l of this.listeners) l()
        } catch (err) {
          console.warn(`Could not draw ${meta.name}: ${String(err)}`)
        }
        await this.pause()
      }
    } finally {
      this.running = false
    }
  }
}

/**
 * The size of sky a drawing shows, in CSS px, scaled down to the card. Some
 * parts are drawn at a fixed size in px (an orbit's beads and marker, line
 * widths), so a sky drawn at the card's own size would be all beads.
 */
export const THUMBNAIL_SKY = 200

/**
 * One still frame of a scene, as the stage would draw it in a square sky,
 * shrunk to the card, with nothing selected, held, glowing or flashing.
 */
export function paintScene(scene: Scene, size = THUMBNAIL_SIZE, sky = THUMBNAIL_SKY): string {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.round(size * dpr)
  const ctx = canvas.getContext('2d')!
  const scale = (size * dpr) / sky
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  const world = new World()
  world.width = world.height = sky
  world.objects = scene.objects
  draw(ctx, world, { now: 0, t: 0, selectedId: null, heldId: null, settings: scene.settings, level: 0 })
  return canvas.toDataURL()
}
