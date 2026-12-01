import { Capacitor } from '@capacitor/core'
import * as Tone from 'tone'
import { engine, instrumentsIn } from '../audio/engine'
import type { InstrumentKind } from '../audio/instruments'
import { checkSounds, defaultSound, sampledInstrument, soundsFor } from '../audio/sounds'
import { encodeWav } from '../audio/wav'
import { KIND_LABELS, cloneObject, makeObject } from '../world/objects'
import { harmonyOf } from '../world/pitch'
import { PRESETS, PRESET_SCENES_FILE } from '../world/presets'
import { World } from '../world/sim'
import { LIMITS, type Kind, type Scene, type Settings, type SoundId, type WorldObject } from '../world/types'
import { noteAudio } from './audio-log'
import { placed } from './haptics'
import { ClipRecorder, clipType } from './clip'
import { AudioSession, hasNativeAudio, otherAudioPlaying } from './native-audio'
import { connectNowPlaying } from './now-playing'
import { clearShareFiles, openShareSheet, writeShareFile } from './share'
import { SceneLibrary, type Removed, type Restored } from './scenes'
import { readSaved, removeSaved, writeSaved } from './storage'
import { Thumbnails, paintScene } from './thumbnails'
import { createStore, type CaptureKind, type ClipShape, type Preview, type ToastAction, type UIState } from './store'

const TICK = 0.025
const MAX_CLIP_SECONDS = 300
/** How long the audio clock may stand still while playing before the watchdog acts (ms). */
const STALL_MS = 3000
/** How long the watchdog rests after any recovery attempt (ms). */
const REST_MS = 15000
const MAX_REBUILDS = 3

/**
 * The app's single source of truth outside React. The simulation runs on the
 * audio clock (Tone's worker-driven transport), so the music keeps playing in
 * a background tab; the canvas just draws whatever state it finds.
 */
export class Controller {
  world = new World()
  ui = createStore<UIState>({
    phase: 'welcome',
    loadProgress: 0,
    playing: false,
    selectedId: null,
    dragging: false,
    sceneName: '',
    presetId: null,
    sceneId: null,
    from: null,
    scenes: [],
    settings: PRESETS[0].build().settings,
    version: 0,
    capture: null,
    preview: null,
    panel: 'none',
    toast: null,
    objectCount: 0,
    loadingSounds: [],
  })
  private audioDriven = false
  private toastTimer = 0
  /** Simulation steps run so far, and the longest wall-clock gap between two (ms). For the debug badge. */
  ticks = 0
  maxTickGap = 0
  /** Steps that ran after their own start time, so their notes played late. A sign of audio glitches. */
  lateTicks = 0
  private lastTickAt = 0
  /** Begin listening's tap to the music starting, and what it waited for. For the debug badge (milestone 3, T6). */
  beginStats: { ms: number; instruments: number; files: number } | null = null

  constructor() {
    this.loadPreset(PRESETS[0].id)
    engine.instruments.onChange = () => this.ui.set({ loadingSounds: engine.instruments.loading() })
    engine.instruments.onFailed = (id) => this.instrumentFailed(id)
  }

  /**
   * None of an instrument's notes would load (on the web, usually the network).
   * Every object playing it switches to its kind's default sound, so the Sound
   * field shows what's playing. Choosing the instrument again tries again.
   */
  private instrumentFailed(id: SoundId) {
    const users = this.world.objects.filter((o) => (o.kind === 'chime' || o.kind === 'pulse' || o.kind === 'orbit') && o.sound === id)
    if (!users.length) return
    for (const o of users) Object.assign(o, { sound: defaultSound(o.kind as InstrumentKind) })
    this.edited()
    const name = sampledInstrument(id)?.name ?? id
    const kinds = new Set(users.map((o) => o.kind as InstrumentKind))
    const instead =
      kinds.size === 1 ? `${users.length === 1 ? 'it plays' : 'they play'} ${soundsFor([...kinds][0])[0].label}` : 'they play their default sounds'
    this.toast(`Couldn't load ${name}, so ${instead} instead. Choose it again to retry.`, 6000)
  }

  private restored: Promise<void> | null = null
  private library = new SceneLibrary({ read: readSaved, write: writeSaved, remove: removeSaved }, PRESETS)
  /** Your scenes are loaded, so a first edit can name a new one without clashing. */
  private libraryReady = false
  /** The open scene has edits that aren't saved yet. */
  private dirty = false
  /** Bumped by every scene load, so a saved scene still being read doesn't replace a newer choice. */
  private loads = 0
  /**
   * Drawings of your scenes for the Scenes sheet. The open scene is drawn from
   * the sky on screen, since its last edit can still be waiting to save.
   */
  thumbnails = new Thumbnails((meta) => {
    const s = this.ui.get()
    if (meta.id === s.sceneId) return { name: s.sceneName, settings: s.settings, objects: this.world.objects }
    return this.library.read(meta.id)
  }, paintScene)

  /**
   * Reopens what was open last time, then starts autosaving. Reading is async
   * in the iOS app, so main.tsx waits for this before the first render.
   * Autosave starts only afterwards, so the default scene can't overwrite
   * what was open while it loads.
   */
  restore(): Promise<void> {
    return (this.restored ??= this.library
      .load()
      .then((restored) => {
        this.ui.set({ scenes: this.library.list })
        if (restored) this.reopen(restored)
      })
      .catch((err) => console.warn(`Could not load your scenes: ${String(err)}`))
      .finally(() => {
        this.libraryReady = true
        this.autosave()
      }))
  }

  private reopen(r: Restored) {
    if (r.kind === 'mood') this.loadPreset(r.id)
    else if (r.kind === 'empty') this.loadScene({ name: 'Untitled', settings: r.settings, objects: [] }, null)
    else this.loadScene(r.scene, null, r.meta.id)
    if (r.volume !== undefined) this.ui.set((s) => ({ settings: { ...s.settings, volume: r.volume! } }))
    engine.applySettings(this.settings)
  }

  /** Saves whenever the scene changes, so a reload picks up where you left off. */
  private autosave() {
    let last = this.saveKey()
    let timer = 0
    const flush = () => {
      if (!timer) return
      window.clearTimeout(timer)
      timer = 0
      this.save()
    }
    this.ui.subscribe(() => {
      const key = this.saveKey()
      if (key === last) return
      last = key
      window.clearTimeout(timer)
      timer = window.setTimeout(flush, 600)
    })
    // Leaving the app comes before any force-quit, so a change made just before can't be lost.
    // `pause` is Capacitor's event for the app going to the background.
    document.addEventListener('pause', flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => document.hidden && flush())
  }

  private saveKey() {
    const { version, settings } = this.ui.get()
    return version * 1000 + Math.round(settings.volume * 100)
  }

  /** Writes the open scene if it has edits, and what's open with the volume. */
  private save() {
    const { sceneId, sceneName, settings, presetId } = this.ui.get()
    if (sceneId && this.dirty) {
      this.dirty = false
      void this.library.save(sceneId, { name: sceneName, settings, objects: this.world.objects })
    }
    void this.library.setOpen(
      sceneId ? { kind: 'scene', id: sceneId } : presetId ? { kind: 'mood', id: presetId } : { kind: 'empty', settings },
      settings.volume,
    )
  }

  /** Each object's slider values this tick, for the audio. */
  private live = (o: WorldObject) => ({ volume: this.world.live(o, 'volume'), cutoff: this.world.live(o, 'cutoff') })

  get settings(): Settings {
    return this.ui.get().settings
  }

  /** The clock that simulation events are stamped with. */
  now(): number {
    return this.audioDriven ? Tone.getContext().currentTime : performance.now() / 1000
  }

  /** Before audio starts, the canvas animates silently on animation frames. */
  frame(dt: number) {
    if (this.audioDriven) return
    this.world.step(Math.min(dt, 0.05), performance.now() / 1000, this.settings)
  }

  async begin() {
    if (this.ui.get().phase !== 'welcome') return
    this.ui.set({ phase: 'loading', loadProgress: 0 })
    const started = performance.now()
    const instruments = instrumentsIn(this.world.objects, harmonyOf(this.settings))
    let files = 0
    try {
      files = await engine.init((p) => this.ui.set({ loadProgress: p }), instruments)
    } catch (err) {
      console.error(err)
      this.ui.set({ phase: 'welcome' })
      this.toast('Your browser blocked audio. Try again?')
      return
    }
    this.connectAudio(true)
    this.ui.set({ phase: 'running', playing: true })
    this.beginStats = {
      ms: performance.now() - started,
      instruments: instruments.length,
      files,
    }
    this.keepAudioAwake()
    this.listenToNativeAudio()
    // The lock screen's buttons act like Play and Pause in the app.
    connectNowPlaying(this.ui, {
      play: () => {
        this.resumeAfterInterruption = false
        this.play()
        // Not a tap, so the context may not restart; wake() falls back to the next tap.
        void this.wake()
      },
      pause: () => {
        this.resumeAfterInterruption = false
        this.pause()
      },
    })
    void this.checkSession('after starting audio')
  }

  /**
   * Hooks the simulation up to the current audio context: at the start, and
   * again after the engine is rebuilt with a new context.
   */
  private connectAudio(playing: boolean) {
    engine.applySettings(this.settings)
    engine.sync(this.world.objects, harmonyOf(this.settings), Tone.now(), this.live)
    // Events stamped on the old clock would flash forever; reset them.
    for (const rt of this.world.rt.values()) {
      rt.flash = -10
      rt.lastHit = -10
      rt.lit = rt.lit.map(() => -10)
      rt.ripples = []
    }
    const transport = Tone.getTransport()
    transport.scheduleRepeat((time) => this.tick(time), TICK)
    if (playing) transport.start('+0.05')
    this.audioDriven = true
    engine.setPaused(!playing, this.settings.volume)
    Tone.getContext().rawContext.addEventListener('statechange', this.wake)
  }

  private waitingForTap = false

  /**
   * iOS stops the audio when the app leaves the screen and may not restart it
   * on return, which leaves the app silent while it looks like it's playing.
   * Restart it whenever the page is shown again or the context stops. If the
   * system only allows that from a touch, do it on the next tap.
   *
   * Skyloom doesn't mix with other apps' audio (decision 0002): if another app
   * took over while we were away, show Skyloom as paused instead of taking the
   * audio back, as other iOS players do.
   */
  private wake = async () => {
    if (document.visibilityState !== 'visible' || !this.ui.get().playing) return
    if (engine.context().state !== 'running' && (await otherAudioPlaying())) {
      noteAudio('another app is playing: paused')
      this.pause()
      return
    }
    if ((await engine.wake()) || this.waitingForTap) return
    this.waitingForTap = true
    const onTap = () => {
      this.waitingForTap = false
      void engine.wake()
    }
    window.addEventListener('pointerdown', onTap, { once: true, capture: true })
  }

  /**
   * The iOS app's plugin hears what the web view doesn't: calls and Siri,
   * headphones going away, and the session being changed under us.
   */
  private listenToNativeAudio() {
    if (!hasNativeAudio) return
    // A call or Siri: show it as paused, and play again afterwards only if iOS says to.
    void AudioSession.addListener('interruption', (e) => {
      if (e.phase === 'began') {
        const playing = this.ui.get().playing
        noteAudio(`interrupted (${e.reason ?? 'default'})${playing ? ': paused' : ''}`, 'interruptions')
        if (!playing) return
        this.pause()
        this.resumeAfterInterruption = true
      } else if (e.shouldResume && this.resumeAfterInterruption) {
        noteAudio('interruption ended: playing again')
        this.play()
        // Outside a tap the context may not restart; wake() falls back to the next tap.
        void this.wake()
      } else {
        noteAudio(`interruption ended${this.resumeAfterInterruption ? ', iOS says not to resume' : ''}`)
        this.resumeAfterInterruption = false
      }
    })
    void AudioSession.addListener('headphonesGone', () => {
      noteAudio(`headphones disconnected${this.ui.get().playing ? ': paused' : ''}`)
      if (!this.ui.get().playing) return
      this.pause()
      this.toast('Paused because your headphones disconnected')
    })
    void AudioSession.addListener('foreground', () => void this.wake())
    void AudioSession.addListener('sessionReset', (e) => noteAudio(`session changed to ${e.was}; set it back`))
    void AudioSession.addListener('mediaReset', () => noteAudio('iOS audio services restarted'))
  }

  /** Set when an interruption paused the music, so its end can start it again. Play or Pause clears it. */
  private resumeAfterInterruption = false

  /** Whether WebKit changed the native session when audio started; if it did, set it back. */
  private async checkSession(when: string) {
    if (!hasNativeAudio) return
    try {
      const { reapplied, was } = await AudioSession.apply()
      noteAudio(reapplied ? `session was ${was} ${when}; set it back` : `session ${was} ${when}`)
    } catch (err) {
      noteAudio(`session check failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  private keepAudioAwake() {
    document.addEventListener('visibilitychange', this.wake)
    window.addEventListener('pageshow', this.wake)
    this.watchAudioClock()
  }

  /**
   * After some interruptions iOS reports the context as running while its
   * clock stands still: no sound, and no animation, since the simulation runs
   * on that clock. resume() can't help, because as far as WebKit knows it is
   * running. Watch the clock while music plays, and if it stops, restart it.
   *
   * Rebuilding is expensive (the reverb is regenerated), so the watchdog is
   * deliberately slow to act, rests after every attempt, and gives up after a
   * few rebuilds until Play is pressed again.
   */
  private watchAudioClock() {
    let clock = -1
    let since = 0
    let restUntil = 0
    let busy = false
    window.setInterval(async () => {
      const ctx = engine.context()
      const now = performance.now()
      const watching =
        engine.ready &&
        this.ui.get().playing &&
        document.visibilityState === 'visible' &&
        ctx.state === 'running' &&
        this.rebuildsLeft > 0
      if (busy || !watching || now < restUntil) {
        clock = -1
        return
      }
      if (ctx.currentTime !== clock) {
        clock = ctx.currentTime
        since = now
        return
      }
      if (now - since < STALL_MS) return
      busy = true
      clock = -1
      try {
        await this.recoverFrozenAudio()
      } finally {
        busy = false
        restUntil = performance.now() + REST_MS
      }
    }, 500)
  }

  /** Full rebuilds allowed before the watchdog waits for Play. Play resets it. */
  private rebuildsLeft = MAX_REBUILDS

  private async recoverFrozenAudio() {
    noteAudio(`clock stopped for ${STALL_MS / 1000} s while playing`)
    try {
      if (await engine.kick()) {
        noteAudio('clock restarted by suspend and resume', 'kicks')
        return
      }
      this.rebuildsLeft--
      noteAudio('rebuilding the audio engine', 'rebuilds')
      this.abortCapture()
      await engine.rebuild()
      this.connectAudio(this.ui.get().playing)
      noteAudio(`new audio context is ${engine.context().state}`)
      void this.checkSession('after the rebuild')
      if (this.rebuildsLeft === 0) noteAudio('no more rebuilds until Play is pressed')
      // Outside a tap the new context may start suspended; wake() falls back to the next tap.
      void this.wake()
    } catch (err) {
      console.error(err)
      noteAudio(`recovery failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  /** A recording or clip can't survive the engine being replaced. */
  private abortCapture() {
    if (!this.ui.get().capture) return
    window.clearTimeout(this.clipTimer)
    this.clip = null
    this.ui.set({ capture: null })
    this.toast('Recording stopped because the audio restarted')
  }

  private tick(time: number) {
    const now = performance.now()
    if (this.lastTickAt) this.maxTickGap = Math.max(this.maxTickGap, now - this.lastTickAt)
    this.lastTickAt = now
    this.ticks++
    // Tone runs each step up to 120 ms ahead of time; if the main thread stalled
    // longer than that, the step's notes were already due when it ran.
    if (time < Tone.getContext().rawContext.currentTime) this.lateTicks++
    const s = this.settings
    const h = harmonyOf(s)
    const events = this.world.step(TICK, time, s)
    engine.sync(this.world.objects, h, time, this.live)
    for (const e of events) {
      const o = this.world.objects.find((x) => x.id === e.id)
      if (o) engine.play(e, o, h)
    }
    if (this.world.mutated) {
      this.world.mutated = false
      this.bump()
    }
  }

  /** Play one orbit step right away, so editing a note lets you hear it. */
  previewStep(id: string, bead: number) {
    const { phase, playing } = this.ui.get()
    const o = this.find(id)
    if (phase !== 'running' || !playing || o?.kind !== 'orbit') return
    const time = Tone.now() + 0.02
    this.world.runtime(o).lit[bead] = time
    engine.play({ type: 'orbit', id, time, bead }, o, harmonyOf(this.settings))
  }

  togglePlay() {
    this.resumeAfterInterruption = false
    if (this.ui.get().playing) this.pause()
    else this.play()
  }

  play() {
    const { phase, playing } = this.ui.get()
    if (phase !== 'running' || playing) return
    // Play is a tap, so it can also restart audio the system stopped,
    // and it lets the watchdog try rebuilding again.
    void engine.wake()
    this.rebuildsLeft = MAX_REBUILDS
    Tone.getTransport().start('+0.05')
    engine.setPaused(false, this.settings.volume)
    this.ui.set({ playing: true })
  }

  pause() {
    const { phase, playing } = this.ui.get()
    if (phase !== 'running' || !playing) return
    Tone.getTransport().pause()
    // A recording or clip keeps capturing while paused, so only suspend the audio once it ends.
    engine.setPaused(true, this.settings.volume, !this.ui.get().capture)
    this.ui.set({ playing: false })
  }

  // ------------------------------------------------------------ scenes

  /** Shows a scene: a mood's (`presetId`), one of yours (`sceneId`), or an empty sky (neither). */
  loadScene(scene: Scene, presetId: string | null, sceneId: string | null = null) {
    this.loads++
    // A scene being left can still have its last edit waiting to save.
    if (this.dirty) this.save()
    this.world.objects = structuredClone(scene.objects)
    // An older save, or one with an instrument that's since been removed, gets each kind's default sound.
    checkSounds(this.world.objects)
    this.world.rt.clear()
    this.world.held.clear()
    this.ui.set((s) => ({
      sceneName: scene.name,
      presetId,
      sceneId,
      from: presetId ?? this.library.find(sceneId)?.from ?? null,
      selectedId: null,
      settings: { ...scene.settings, volume: s.phase === 'welcome' ? scene.settings.volume : s.settings.volume },
      version: s.version + 1,
      objectCount: scene.objects.length,
      panel: 'none',
    }))
    engine.applySettings(this.settings)
  }

  /**
   * Opens one of your scenes and closes the sheet. Opening isn't an edit, so
   * the scene keeps its place in the list. The open scene just closes the sheet.
   */
  async openScene(id: string) {
    if (this.ui.get().sceneId === id) {
      this.ui.set({ panel: 'none' })
      return
    }
    const ticket = ++this.loads
    const scene = await this.library.read(id)
    if (ticket !== this.loads) return
    if (scene) this.loadScene(scene, null, id)
    else this.toast(`Couldn't open ${this.library.find(id)?.name ?? 'that scene'}`)
  }

  loadPreset(id: string) {
    const p = PRESETS.find((x) => x.id === id)
    if (p) this.loadScene(p.build(), p.id)
  }

  clear() {
    this.loadScene({ name: 'Untitled', settings: this.settings, objects: [] }, null)
  }

  /** The sky on screen, as a scene. */
  private current(): Scene {
    const { sceneName, settings } = this.ui.get()
    return { name: sceneName, settings, objects: this.world.objects }
  }

  /**
   * Renames one of your scenes; an empty name keeps the old one. The open
   * scene's new name shows in the top bar and on the lock screen at once.
   */
  async renameScene(id: string, name: string) {
    const meta = await this.library.rename(id, name)
    if (!meta) return
    this.ui.set((s) => ({ scenes: this.library.list, sceneName: s.sceneId === id ? meta.name : s.sceneName }))
  }

  /** Copies one of your scenes to the top of the list, without opening it. */
  async duplicateScene(id: string) {
    const copy = await this.library.duplicate(id, this.ui.get().sceneId === id ? this.current() : undefined)
    if (copy) this.ui.set({ scenes: this.library.list })
    else this.toast(`Couldn't duplicate ${this.library.find(id)?.name ?? 'that scene'}`)
  }

  /**
   * Deletes one of your scenes at once, with Undo in a toast instead of a
   * confirmation. The open scene's sky keeps playing as an unsaved "Untitled";
   * Undo links it back to the scene if nothing has changed since.
   */
  async deleteScene(id: string) {
    const meta = this.library.find(id)
    if (!meta) return
    const open = this.ui.get().sceneId === id
    const live = open ? structuredClone(this.current()) : undefined
    if (open) {
      // Its last edit, if still waiting, is in `live` for Undo; don't save it to a deleted scene.
      this.dirty = false
      this.ui.set({ sceneId: null, presetId: null, sceneName: 'Untitled' })
    }
    const version = this.ui.get().version
    const removed = await this.library.remove(id, live)
    this.ui.set({ scenes: this.library.list })
    // Launch reopens the unsaved sky as an empty one, since what was open is gone.
    if (open) this.save()
    if (!removed) return
    this.toast(`Deleted ${meta.name}`, 6000, {
      label: 'Undo',
      run: () => void this.undoDelete(removed, open ? version : null),
    })
  }

  /** Puts a deleted scene back. `version` is the sky's when the open scene was deleted. */
  private async undoDelete(removed: Removed, version: number | null) {
    await this.library.restore(removed)
    const s = this.ui.get()
    const unchanged = version !== null && s.version === version && !s.sceneId && !s.presetId
    this.ui.set({
      scenes: this.library.list,
      ...(unchanged && { sceneId: removed.meta.id, sceneName: removed.meta.name, from: removed.meta.from }),
    })
    if (unchanged) this.save()
  }

  /**
   * On the dev server only: write this sky into the repo as mood `id`'s scene,
   * so the app ships with it (vite.config.ts writes the file).
   */
  async saveAsPreset(id: string) {
    const p = PRESETS.find((x) => x.id === id)
    if (!import.meta.env.DEV || !p) return
    // Volume is the listener's, not the scene's, so the mood keeps the default.
    const { volume: _volume, ...settings } = this.ui.get().settings
    const objects = this.world.objects.map(({ id: _id, ...o }) => o)
    try {
      const res = await fetch('/__save-preset', { method: 'POST', body: JSON.stringify({ id, scene: { settings, objects } }) })
      if (!res.ok) throw new Error(await res.text())
    } catch (e) {
      this.toast(`Couldn't save ${p.name}: ${e instanceof Error ? e.message : e}`, 6000)
      return
    }
    if (this.dirty) this.save()
    this.ui.set({ presetId: id, sceneId: null, from: id, sceneName: p.name })
    this.toast(`Saved as ${p.name}. Commit ${PRESET_SCENES_FILE} to keep it.`, 6000)
  }

  // ----------------------------------------------------------- objects

  find(id: string | null): WorldObject | undefined {
    return id ? this.world.objects.find((o) => o.id === id) : undefined
  }

  add(kind: Kind, x?: number, y?: number): WorldObject | null {
    const count = this.world.objects.filter((o) => o.kind === kind).length
    if (count >= LIMITS[kind]) {
      this.toast(`${LIMITS[kind]} ${KIND_LABELS[kind].name.toLowerCase()}s is plenty — try changing one instead`)
      return null
    }
    const o = makeObject(kind, x ?? 0.2 + Math.random() * 0.6, y ?? 0.25 + Math.random() * 0.5)
    this.world.objects.push(o)
    this.select(o.id)
    this.edited()
    placed()
    return o
  }

  duplicate(id: string) {
    const o = this.find(id)
    if (!o) return
    if (this.world.objects.filter((x) => x.kind === o.kind).length >= LIMITS[o.kind]) {
      this.toast(`${LIMITS[o.kind]} ${KIND_LABELS[o.kind].name.toLowerCase()}s is plenty`)
      return
    }
    const copy = cloneObject(o)
    this.world.objects.push(copy)
    this.select(copy.id)
    this.edited()
    placed()
  }

  remove(id: string) {
    this.world.objects = this.world.objects.filter((o) => o.id !== id)
    this.world.held.delete(id)
    if (this.ui.get().selectedId === id) this.select(null)
    this.edited()
  }

  update(id: string, patch: Partial<WorldObject>) {
    const o = this.find(id)
    if (!o) return
    Object.assign(o, patch)
    this.edited()
  }

  /**
   * Something in the sky changed. The first edit of a mood or an empty sky
   * makes it one of your scenes; every edit saves to that scene.
   */
  edited() {
    const s = this.ui.get()
    let { sceneId, sceneName } = s
    if (!sceneId && this.libraryReady) {
      const meta = this.library.create(s.presetId)
      sceneId = meta.id
      sceneName = meta.name
    }
    if (sceneId) {
      this.library.touch(sceneId)
      this.dirty = true
    }
    this.ui.set((s) => ({
      version: s.version + 1,
      objectCount: this.world.objects.length,
      presetId: null,
      sceneId,
      sceneName,
      scenes: this.library.list,
    }))
  }

  bump() {
    this.ui.set((s) => ({ version: s.version + 1 }))
  }

  select(id: string | null) {
    if (this.ui.get().selectedId === id) return
    this.ui.set({ selectedId: id, panel: id ? 'none' : this.ui.get().panel })
  }

  setSettings(patch: Partial<Settings>) {
    this.ui.set((s) => ({ settings: { ...s.settings, ...patch } }))
    engine.applySettings(this.settings)
    if (Object.keys(patch).some((k) => k !== 'volume')) this.edited()
  }

  // --------------------------------------------------------- recording

  get canRecord(): boolean {
    return Tone.Recorder.supported
  }

  get canClip(): boolean {
    return clipType() !== null
  }

  /** The video clip being recorded, which the draw loop paints into. */
  clip: ClipRecorder | null = null
  private clipTimer = 0

  /** `shape` is for clips: the stage's shape, or 9:16. */
  async toggleCapture(kind: CaptureKind, shape: ClipShape = 'screen') {
    const { capture, phase } = this.ui.get()
    if (phase !== 'running') return
    if (!capture) return this.startCapture(kind, shape)
    if (capture.kind === kind && !capture.saving) return this.stopCapture()
  }

  private async startCapture(kind: CaptureKind, shape: ClipShape) {
    try {
      // Paused audio is suspended, and a capture needs it running. This is a tap, so it can resume it.
      await engine.wake()
      if (kind === 'audio') {
        await engine.recorder.start()
      } else {
        const type = clipType()
        if (!type) return
        const { width, height } = this.world
        this.clip = new ClipRecorder(engine.stream.stream, width, height, type, shape)
        this.clip.start()
        this.clipTimer = window.setTimeout(() => {
          this.toast('Clips stop at 5 minutes')
          void this.stopCapture()
        }, MAX_CLIP_SECONDS * 1000)
      }
      this.ui.set({ capture: { kind, shape: kind === 'video' ? shape : undefined, since: Date.now(), saving: false } })
    } catch (err) {
      console.error(err)
      this.clip = null
      this.toast(kind === 'audio' ? 'Sorry, recording could not start' : 'Sorry, this browser could not record a clip')
    }
  }

  private async stopCapture() {
    const capture = this.ui.get().capture
    if (!capture || capture.saving) return
    this.ui.set({ capture: { ...capture, saving: true } })
    const base = `skyloom-${slug(this.ui.get().sceneName) || 'session'}-${stamp()}`
    try {
      if (capture.kind === 'audio') {
        const blob = await engine.recorder.stop()
        const decoded = await Tone.getContext().rawContext.decodeAudioData(await blob.arrayBuffer())
        const wav = await encodeWav(decoded as AudioBuffer)
        this.deliver(wav, `${base}.wav`, { kind: 'audio', seconds: decoded.duration })
      } else {
        window.clearTimeout(this.clipTimer)
        const clip = this.clip!
        this.clip = null
        const frames = { drawn: clip.frames, expected: clip.expectedFrames, width: clip.width, height: clip.height }
        const blob = await clip.stop()
        const suffix = clip.shape === 'vertical' ? '-vertical' : ''
        this.deliver(blob, `${base}${suffix}.${clip.extension}`, {
          kind: 'video',
          seconds: (Date.now() - capture.since) / 1000,
          frames,
          problem: clip.problem,
          type: clip.type,
          poster: clip.poster,
        })
      }
    } catch (err) {
      console.error(err)
      // While the app is being tested on devices, say why, so a failure can be reported.
      const why = err instanceof Error ? `: ${err.message}` : ''
      this.toast(`Sorry, that ${capture.kind === 'audio' ? 'recording' : 'clip'} could not be saved${why}`, why ? 10000 : 3800)
    } finally {
      this.ui.set({ capture: null })
      if (!this.ui.get().playing) engine.setPaused(true, this.settings.volume)
    }
  }

  /** The finished file behind the preview, and where it was written for sharing. */
  private previewBlob: Blob | null = null
  private shareUri: Promise<string> | null = null
  /** The scene was playing when the preview started playing, so it plays again when the preview closes. */
  private resumeAfterPreview = false

  /**
   * Download links do nothing inside the iOS app, so there the recording opens
   * in a preview with a Share button instead. The web build downloads it.
   */
  private deliver(
    blob: Blob,
    name: string,
    { poster, ...info }: Pick<Preview, 'kind' | 'seconds' | 'frames' | 'problem'> & { type?: string; poster?: Blob | null },
  ) {
    if (!Capacitor.isNativePlatform()) return this.download(blob, name)
    this.clearPreview()
    this.previewBlob = blob
    this.ui.set({
      preview: {
        ...info,
        url: URL.createObjectURL(blob),
        poster: poster ? URL.createObjectURL(poster) : undefined,
        name,
        type: info.type ?? blob.type,
        bytes: blob.size,
        sharing: false,
      },
    })
  }

  /** Opens the share sheet for the previewed file, writing it to disk the first time. */
  async share() {
    const preview = this.ui.get().preview
    const blob = this.previewBlob
    if (!preview || !blob || preview.sharing) return
    const setSharing = (sharing: boolean) =>
      this.ui.set((s) => (s.preview?.url === preview.url ? { preview: { ...s.preview, sharing } } : {}))
    setSharing(true)
    try {
      let uri: string
      try {
        // Clearing first also removes anything left by a share that was cut short.
        this.shareUri ??= clearShareFiles().then(() => writeShareFile(blob, preview.name))
        uri = await this.shareUri
      } catch (err) {
        console.error(err)
        this.shareUri = null
        const why = err instanceof Error ? `: ${err.message}` : ''
        this.toast(`Sorry, the file could not be written${why}`, 10000)
        return
      }
      try {
        await openShareSheet(uri)
      } catch (err) {
        console.error(err)
        // The share sheet reports every failure the same way, including Save
        // Video when Skyloom isn't allowed to add to Photos.
        this.toast(
          preview.kind === 'video'
            ? 'Sorry, that didn’t work. To save clips to Photos, allow Skyloom to add photos in Settings.'
            : 'Sorry, that recording could not be saved or shared',
          8000,
        )
      }
    } finally {
      setSharing(false)
    }
  }

  /** The preview's player started: pause the scene so it can be heard on its own. */
  previewPlaying() {
    if (!this.ui.get().playing) return
    this.resumeAfterPreview = true
    this.pause()
  }

  /** Closes the preview from a tap, and plays the scene again if the preview paused it. */
  closePreview() {
    if (!this.ui.get().preview) return
    this.clearPreview()
    if (this.resumeAfterPreview) this.play()
    this.resumeAfterPreview = false
  }

  private clearPreview() {
    const preview = this.ui.get().preview
    if (!preview) return
    URL.revokeObjectURL(preview.url)
    if (preview.poster) URL.revokeObjectURL(preview.poster)
    this.previewBlob = null
    if (this.shareUri) void clearShareFiles()
    this.shareUri = null
    this.ui.set({ preview: null })
  }

  private download(blob: Blob, name: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    this.toast(`Saved ${name}`)
  }

  /** Shows a short message, with an optional button (such as Undo) that also closes it. */
  toast(text: string, ms = 3800, action?: ToastAction) {
    window.clearTimeout(this.toastTimer)
    const id = Date.now()
    const run = action && {
      label: action.label,
      run: () => {
        if (this.ui.get().toast?.id === id) this.dismissToast()
        action.run()
      },
    }
    this.ui.set({ toast: { id, text, ms, action: run } })
    this.toastTimer = window.setTimeout(() => this.ui.set({ toast: null }), ms)
  }

  dismissToast() {
    window.clearTimeout(this.toastTimer)
    this.ui.set({ toast: null })
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const stamp = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

export const app = new Controller()
