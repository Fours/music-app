import { useEffect } from 'react'
import { app } from './app/controller'
import { perfSwitches } from './app/perf'
import { useStore } from './app/store'
import { ClipPreview } from './components/ClipPreview'
import { DebugBadge } from './components/DebugBadge'
import { Inspector } from './components/Inspector'
import { AboutPanel } from './components/About'
import { RecordPanel, ScenesPanel, SettingsPanel } from './components/Panels'
import { Stage } from './components/Stage'
import { TopBar } from './components/TopBar'
import { Tray } from './components/Tray'
import { Welcome } from './components/Welcome'

export default function App() {
  const phase = useStore(app.ui, (s) => s.phase)
  const panel = useStore(app.ui, (s) => s.panel)
  const selectedId = useStore(app.ui, (s) => s.selectedId)
  const toast = useStore(app.ui, (s) => s.toast)
  const dragging = useStore(app.ui, (s) => s.dragging)
  const noBlur = useStore(perfSwitches, (s) => s.noBlur)
  const noGrain = useStore(perfSwitches, (s) => s.noGrain)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, [role="slider"]')) return
      if (e.key === ' ' && !t.closest('button')) {
        e.preventDefault()
        app.togglePlay()
      } else if (e.key === 'Escape') {
        app.select(null)
        app.ui.set({ panel: 'none' })
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && app.ui.get().selectedId) {
        app.remove(app.ui.get().selectedId!)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const running = phase === 'running'
  return (
    <div
      className={`app ${running ? 'is-running' : ''} ${dragging ? 'is-dragging' : ''} ${noBlur ? 'perf-no-blur' : ''} ${noGrain ? 'perf-no-grain' : ''}`}
    >
      <Stage />
      <div className="grain" aria-hidden />
      {running && (
        <>
          <TopBar />
          <Tray />
          {selectedId && <Inspector />}
          {!selectedId && panel === 'settings' && <SettingsPanel />}
          {!selectedId && panel === 'scenes' && <ScenesPanel />}
          {!selectedId && panel === 'record' && <RecordPanel />}
          {!selectedId && panel === 'about' && <AboutPanel />}
        </>
      )}
      {toast && (
        <div
          className={`toast ${toast.action ? 'has-action' : ''}`}
          key={toast.id}
          role="status"
          style={{ animationDuration: `${toast.ms}ms` }}
        >
          <span>{toast.text}</span>
          {toast.action && (
            <button className="toast-action" onClick={toast.action.run}>
              {toast.action.label}
            </button>
          )}
        </div>
      )}
      <ClipPreview />
      <Welcome />
      <DebugBadge />
    </div>
  )
}
