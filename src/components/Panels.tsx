import { Capacitor } from '@capacitor/core'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { app } from '../app/controller'
import { MAX_NAME, editedLabel, recent, type SceneMeta } from '../app/scenes'
import { useStore } from '../app/store'
import { THUMBNAIL_SIZE } from '../app/thumbnails'
import { KEYS, SCALES, keyName, scaleById } from '../music/theory'
import { PRESETS } from '../world/presets'
import { Slider } from './controls'
import type { CaptureKind, ClipShape } from '../app/store'
import { AudioIcon, ClipIcon, CloseIcon, MoreIcon, VerticalClipIcon } from './icons'

const close = () => app.ui.set({ panel: 'none' })

export function SettingsPanel() {
  const s = useStore(app.ui, (st) => st.settings)
  return (
    <aside className="sheet panel" aria-label="Sound settings">
      <header className="sheet-head">
        <div className="sheet-title">
          <h2>Sound</h2>
          <p>Everything stays in tune, whatever you pick.</p>
        </div>
        <button className="icon-button" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      <div className="sheet-body">
        <div className="field">
          <div className="field-head">
            <span className="label">Mood</span>
          </div>
          <div className="mood-grid">
            {SCALES.map((sc) => (
              <button
                key={sc.id}
                className={`mood ${s.scale === sc.id ? 'on' : ''}`}
                onClick={() => app.setSettings({ scale: sc.id })}
                aria-pressed={s.scale === sc.id}
              >
                <span className="mood-name">{sc.mood}</span>
                <span className="mood-scale">{sc.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <div className="field-head">
            <span className="label">Key</span>
          </div>
          <div className="key-grid">
            {/* Spelled for the current mood, so the picker matches the names everywhere else. */}
            {KEYS.map((k, i) => (
              <button
                key={k}
                className={`key ${s.root === i ? 'on' : ''}`}
                onClick={() => app.setSettings({ root: i })}
                aria-pressed={s.root === i}
              >
                {keyName({ root: i, scale: scaleById(s.scale) })}
              </button>
            ))}
          </div>
        </div>
        <Slider
          label="Tempo"
          value={s.tempo}
          min={40}
          max={96}
          step={1}
          onChange={(tempo) => app.setSettings({ tempo })}
          format={(v) => `${v} bpm`}
          hint={['Slow', 'Lively']}
        />
        <Slider
          label="Space"
          value={s.space}
          onChange={(space) => app.setSettings({ space })}
          format={(v) => `${Math.round(v * 100)}%`}
          hint={['Close', 'Cavernous']}
        />
        <Slider
          label="Tape wow"
          value={s.wow ?? 0}
          onChange={(wow) => app.setSettings({ wow })}
          format={(v) => `${Math.round(v * 100)}%`}
          hint={['Steady', 'Seasick']}
        />
        <Slider
          label="Tape flutter"
          value={s.flutter ?? 0}
          onChange={(flutter) => app.setSettings({ flutter })}
          format={(v) => `${Math.round(v * 100)}%`}
          hint={['Clean', 'Warbly']}
        />
        <Slider
          label="Tape wear"
          value={s.wear ?? 0}
          onChange={(wear) => app.setSettings({ wear })}
          format={(v) => `${Math.round(v * 100)}%`}
          hint={['New', 'Worn']}
        />
        <Slider
          label="Volume"
          value={s.volume}
          onChange={(volume) => app.setSettings({ volume })}
          format={(v) => `${Math.round(v * 100)}%`}
        />
        <button className="about-line" onClick={() => app.ui.set({ panel: 'about' })}>
          About Skyloom
        </button>
      </div>
    </aside>
  )
}

export function ScenesPanel() {
  const presetId = useStore(app.ui, (s) => s.presetId)
  const sceneId = useStore(app.ui, (s) => s.sceneId)
  const scenes = useStore(app.ui, (s) => s.scenes)
  const mine = useMemo(() => recent(scenes), [scenes])
  // The sheet mounts each time it opens, so edit times are as of opening.
  const [now] = useState(() => Date.now())
  // One card at a time has its menu open or its name being edited.
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const focusCard = (id: string | undefined, part: 'open' | 'more') => {
    if (id) listRef.current?.querySelector<HTMLElement>(`[data-scene="${id}"] .scene-${part}`)?.focus()
  }
  const actions: CardActions = {
    menu: (id) => setMenuFor(id),
    rename: (id) => {
      setMenuFor(null)
      // Mount the field inside the tap, so iOS brings up the keyboard for it.
      flushSync(() => setRenaming(id))
    },
    renamed: (id, name, refocus) => {
      setRenaming(null)
      if (name !== null) void app.renameScene(id, name)
      if (refocus) requestAnimationFrame(() => focusCard(id, 'more'))
    },
    duplicate: (id, refocus) => {
      setMenuFor(null)
      void app.duplicateScene(id)
      if (refocus) focusCard(id, 'more')
    },
    delete: (id, refocus) => {
      setMenuFor(null)
      // Focus moves to the next card, or the one before if it was the last.
      const i = mine.findIndex((m) => m.id === id)
      const next = mine[i + 1] ?? mine[i - 1]
      void app.deleteScene(id).then(() => refocus && requestAnimationFrame(() => focusCard(next?.id, 'more')))
    },
  }
  return (
    <aside className="sheet panel scenes" aria-label="Scenes">
      <header className="sheet-head">
        <div className="sheet-title">
          <h2>Scenes</h2>
          <p>Start from a mood, then make it yours.</p>
        </div>
        <button className="icon-button" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      <div className="sheet-body">
        {mine.length > 0 && (
          <section className="scene-group" aria-labelledby="your-scenes">
            <h3 id="your-scenes" className="scene-group-title">
              Your scenes
            </h3>
            <div className="scene-list" ref={listRef}>
              {mine.map((m) => (
                <YourSceneCard
                  key={m.id}
                  meta={m}
                  open={sceneId === m.id}
                  now={now}
                  menuOpen={menuFor === m.id}
                  renaming={renaming === m.id}
                  actions={actions}
                />
              ))}
            </div>
          </section>
        )}
        <section className="scene-group" aria-labelledby="moods">
          {mine.length > 0 && (
            <h3 id="moods" className="scene-group-title">
              Moods
            </h3>
          )}
          <div className="scene-list">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                className={`scene-card ${presetId === p.id ? 'on' : ''}`}
                onClick={() => app.loadPreset(p.id)}
                aria-current={presetId === p.id ? 'true' : undefined}
              >
                <span
                  className="scene-swatch"
                  style={{ background: `radial-gradient(circle at 30% 35%, ${p.colors[0]}, ${p.colors[1]} 75%)` }}
                />
                <span className="scene-text">
                  <span className="scene-title">{p.name}</span>
                  <span className="scene-desc">{p.description}</span>
                </span>
              </button>
            ))}
            <button className="scene-card blank" onClick={() => app.clear()}>
              <span className="scene-swatch" />
              <span className="scene-text">
                <span className="scene-title">Empty sky</span>
                <span className="scene-desc">Start from nothing and build your own</span>
              </span>
            </button>
          </div>
        </section>
        {import.meta.env.DEV && <SaveAsPreset />}
      </div>
    </aside>
  )
}

interface CardActions {
  /** Opens a card's menu, or closes it with null. */
  menu(id: string | null): void
  rename(id: string): void
  /**
   * The rename is over: `name` is the new name, or null if it was cancelled.
   * With `refocus`, focus goes back to the card's ••• button, as it does after
   * Duplicate and Delete: only for a menu opened by keyboard or mouse, since
   * after a touch it would only leave a focus ring on the button.
   */
  renamed(id: string, name: string | null, refocus: boolean): void
  duplicate(id: string, refocus: boolean): void
  delete(id: string, refocus: boolean): void
}

/**
 * One of your scenes: a still drawing of its sky, its name, and when it was
 * last edited. Its ••• button opens Rename, Duplicate and Delete.
 */
function YourSceneCard({
  meta,
  open,
  now,
  menuOpen,
  renaming,
  actions,
}: {
  meta: SceneMeta
  open: boolean
  now: number
  menuOpen: boolean
  renaming: boolean
  actions: CardActions
}) {
  const thumbs = app.thumbnails
  const url = useSyncExternalStore(thumbs.subscribe, () => thumbs.url(meta.id))
  useEffect(() => thumbs.want(meta), [thumbs, meta])
  const moreRef = useRef<HTMLButtonElement>(null)
  // How the menu was opened: a touch doesn't move focus into it (see SceneMenu).
  const touched = useRef(false)
  const swatch = url ? (
    <img className="scene-swatch" src={url} width={THUMBNAIL_SIZE} height={THUMBNAIL_SIZE} alt="" />
  ) : (
    <span className="scene-swatch" />
  )
  const desc = <span className="scene-desc">{editedLabel(meta.editedAt, now)}</span>
  return (
    <div className={`scene-card mine ${open ? 'on' : ''} ${menuOpen ? 'menu-open' : ''}`} data-scene={meta.id}>
      {renaming ? (
        <div className="scene-open">
          {swatch}
          <span className="scene-text">
            <RenameField name={meta.name} onDone={(name, refocus) => actions.renamed(meta.id, name, refocus && !touched.current)} />
            {desc}
          </span>
        </div>
      ) : (
        <button className="scene-open" onClick={() => void app.openScene(meta.id)} aria-current={open ? 'true' : undefined}>
          {swatch}
          <span className="scene-text">
            <span className="scene-title">{meta.name}</span>
            {desc}
          </span>
        </button>
      )}
      <button
        ref={moreRef}
        className="scene-more"
        aria-label={`More for ${meta.name}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onPointerDown={(e) => (touched.current = e.pointerType === 'touch')}
        onKeyDown={() => (touched.current = false)}
        onClick={() => actions.menu(menuOpen ? null : meta.id)}
      >
        <MoreIcon />
      </button>
      {menuOpen && (
        <SceneMenu
          anchor={moreRef}
          touched={touched}
          label={meta.name}
          onClose={(refocus) => {
            actions.menu(null)
            if (refocus) moreRef.current?.focus()
          }}
          items={[
            { label: 'Rename', run: () => actions.rename(meta.id) },
            { label: 'Duplicate', run: () => actions.duplicate(meta.id, !touched.current) },
            { label: 'Delete', run: () => actions.delete(meta.id, !touched.current), danger: true },
          ]}
        />
      )}
    </div>
  )
}

/**
 * A card's small menu. Opened from the keyboard or a mouse, its first item
 * takes focus; the arrow keys, Home and End move through it, Enter picks, and Esc closes it and puts focus back on
 * the ••• button, as Tab does. A tap or click outside closes it too. It
 * opens above the button when there isn't room below.
 *
 * Opened by touch, nothing takes focus: in the iOS app, with an item focused,
 * the first tap on any other item only highlighted it, and a second tap was
 * needed to pick it.
 */
function SceneMenu({
  anchor,
  touched,
  label,
  items,
  onClose,
}: {
  anchor: RefObject<HTMLButtonElement | null>
  /** Whether the menu was opened by touch. */
  touched: RefObject<boolean>
  label: string
  items: { label: string; run: () => void; danger?: boolean }[]
  onClose: (refocus: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [up, setUp] = useState(false)
  useLayoutEffect(() => {
    const menu = ref.current
    const scroller = menu?.closest('.sheet-body')
    if (!menu || !scroller || !anchor.current) return
    const below = scroller.getBoundingClientRect().bottom - anchor.current.getBoundingClientRect().bottom
    setUp(below < menu.offsetHeight + 8)
    if (!touched.current) menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
  }, [anchor, touched])
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [anchor, onClose])

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = all.indexOf(document.activeElement as HTMLElement)
    const to = (n: number) => {
      e.preventDefault()
      all[(n + all.length) % all.length]?.focus()
    }
    if (e.key === 'ArrowDown') to(i + 1)
    else if (e.key === 'ArrowUp') to(i - 1)
    else if (e.key === 'Home') to(0)
    else if (e.key === 'End') to(all.length - 1)
    else if (e.key === 'Escape') {
      // Close just the menu, not the sheet.
      e.preventDefault()
      e.stopPropagation()
      onClose(true)
    } else if (e.key === 'Tab') {
      // Back to the ••• button, where Tab carries on through the sheet.
      e.preventDefault()
      onClose(true)
    }
  }
  return (
    <div
      ref={ref}
      className={`scene-menu ${up ? 'up' : ''}`}
      role="menu"
      aria-label={label}
      onKeyDown={move}
      onBlur={(e) => {
        // Focus moved somewhere else in the page. (A tap outside is handled on pointerdown:
        // Safari doesn't focus buttons on tap, so a tap on ••• would close and reopen it here.)
        const to = e.relatedTarget as Node | null
        if (to && !ref.current?.contains(to) && to !== anchor.current) onClose(false)
      }}
    >
      {items.map((it) => (
        <button key={it.label} role="menuitem" tabIndex={-1} className={it.danger ? 'danger' : ''} onClick={it.run}>
          {it.label}
        </button>
      ))}
    </div>
  )
}

/**
 * A scene's name as a text field. Enter or tapping away saves; Esc cancels.
 * An empty name keeps the old one (the library ignores it).
 */
function RenameField({ name, onDone }: { name: string; onDone: (name: string | null, refocus: boolean) => void }) {
  const done = useRef(false)
  const ref = useRef<HTMLInputElement>(null)
  // The on-screen keyboard shrinks the app (capacitor.config.ts), and the sheet
  // with it: scroll the sheet so the field stays in sight above the keyboard.
  useEffect(() => {
    const keep = () => ref.current?.scrollIntoView({ block: 'nearest' })
    window.addEventListener('resize', keep)
    return () => window.removeEventListener('resize', keep)
  }, [])
  const finish = (value: string | null, refocus: boolean) => {
    if (done.current) return
    done.current = true
    onDone(value, refocus)
  }
  return (
    <input
      ref={ref}
      className="scene-rename"
      defaultValue={name}
      maxLength={MAX_NAME}
      aria-label="Scene name"
      enterKeyHint="done"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          finish(e.currentTarget.value, true)
        } else if (e.key === 'Escape') {
          // Cancel the rename, not close the sheet.
          e.preventDefault()
          e.stopPropagation()
          finish(null, true)
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value, false)}
    />
  )
}

/**
 * On the dev server only: saves the sky as a mood's scene in the repo, so you
 * can build a mood in the app and ship it. Picks the mood this sky came from.
 */
function SaveAsPreset() {
  const from = useStore(app.ui, (s) => s.from)
  const [chosen, setChosen] = useState<string | null>(null)
  const id = chosen ?? from ?? PRESETS[0].id
  return (
    <div className="dev-save">
      <label>
        <span className="label">Developer: save this sky as</span>
        <select value={id} onChange={(e) => setChosen(e.target.value)}>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button className="chip-button" onClick={() => void app.saveAsPreset(id)}>
        Save as default
      </button>
    </div>
  )
}

interface CaptureOption {
  kind: CaptureKind
  shape?: ClipShape
  title: string
  desc: string
  icon: ReactNode
  supported: () => boolean
}

const AUDIO: CaptureOption = {
  kind: 'audio',
  title: 'Audio',
  desc: 'Record what you hear as a WAV file',
  icon: <AudioIcon />,
  supported: () => app.canRecord,
}
const SCREEN_CLIP: CaptureOption = {
  kind: 'video',
  shape: 'screen',
  title: 'Video',
  desc: 'A clip of the sky and its music, up to 5 minutes',
  icon: <ClipIcon />,
  supported: () => app.canClip,
}
const VERTICAL_CLIP: CaptureOption = {
  kind: 'video',
  shape: 'vertical',
  title: 'Vertical video',
  desc: 'A 9:16 clip for TikTok, Reels and Shorts, up to 5 minutes',
  icon: <VerticalClipIcon />,
  supported: () => app.canClip,
}

/**
 * In the iOS app a clip is always vertical: on a phone the screen is nearly
 * 9:16 already, so a second, screen-shaped option would look the same.
 */
const CAPTURE_OPTIONS = Capacitor.isNativePlatform()
  ? [AUDIO, { ...VERTICAL_CLIP, title: 'Video' }]
  : [AUDIO, SCREEN_CLIP, VERTICAL_CLIP]

/** Picks what to record. Choosing one closes the panel and starts recording. */
export function RecordPanel() {
  const start = (o: CaptureOption) => {
    // Start inside the tap, so a paused context can resume.
    void app.toggleCapture(o.kind, o.shape)
    close()
  }
  return (
    <aside className="sheet panel record-panel" aria-label="Record">
      <header className="sheet-head">
        <div className="sheet-title">
          <h2>Record</h2>
          <p>Tap the red button again to stop.</p>
        </div>
        <button className="icon-button" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      <div className="sheet-body">
        <div className="scene-list">
          {CAPTURE_OPTIONS.map((o) => {
            const ok = o.supported()
            return (
              <button key={o.shape ?? o.kind} className="scene-card" onClick={() => start(o)} disabled={!ok}>
                <span className="scene-swatch capture-swatch">{o.icon}</span>
                <span className="scene-text">
                  <span className="scene-title">{o.title}</span>
                  <span className="scene-desc">{ok ? o.desc : 'This browser can’t record this'}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </aside>
  )
}
