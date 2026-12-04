import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import type { Licence } from '../../scripts/licences.d.mts'
import { app } from '../app/controller'
import { INSTRUMENT_CREDITS, TEXTURE_CREDITS, type Linked } from '../credits'
import { APP_STORE_URL, PRIVACY_URL, SUPPORT_EMAIL, SUPPORT_URL } from '../support'
import { CloseIcon } from './icons'

const NATIVE = Capacitor.isNativePlatform()

/** "1.0.0 (3)" in the iOS app, where the build number tells TestFlight builds apart; "1.0.0" on the web. */
const VERSION = NATIVE ? `${__APP_VERSION__} (${__APP_BUILD__})` : __APP_VERSION__

const LICENCE_NAMES: Record<string, string> = {
  'OFL-1.1': 'SIL Open Font License 1.1',
  'Apache-2.0': 'Apache License 2.0',
  '0BSD': 'BSD Zero Clause',
}

/** Links leave the app: the iOS app hands them to Safari or Mail. */
function Out({ href, children }: { href?: string; children: string }) {
  if (!href) return <>{children}</>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

const Link = ({ l }: { l: Linked }) => <Out href={l.url}>{l.text}</Out>

export function AboutPanel() {
  // The licence texts are 40 KB, so they load when the sheet opens, from the app's own files.
  const [licences, setLicences] = useState<Licence[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    fetch('/licences.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((l: Licence[]) => live && setLicences(l))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])

  return (
    <aside className="sheet panel about" aria-label="About Skyloom">
      <header className="sheet-head">
        <div className="sheet-title">
          <h2>Skyloom</h2>
          <p>Version {VERSION}</p>
        </div>
        <button className="icon-button" onClick={() => app.ui.set({ panel: 'none' })} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      <div className="sheet-body">
        {!NATIVE && (
          <p className="tip about-app">
            Skyloom is also an app for iPhone and iPad. There it keeps playing with the screen locked, has
            lock-screen controls, and shares recordings and clips straight to Messages, Photos and your other apps.
            {APP_STORE_URL && (
              <>
                {' '}
                <Out href={APP_STORE_URL}>Get it on the App Store</Out>
              </>
            )}
          </p>
        )}
        <nav className="about-links" aria-label="Help">
          <Out href={SUPPORT_URL}>Support</Out>
          <Out href={PRIVACY_URL}>Privacy policy</Out>
          <Out href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</Out>
        </nav>

        <section className="about-section" aria-labelledby="about-instruments">
          <h3 id="about-instruments" className="scene-group-title">
            Instruments
          </h3>
          <p className="about-what">{INSTRUMENT_CREDITS.map((c) => c.instrument).join(' · ')}</p>
          <p>Recorded by {list([...new Set(INSTRUMENT_CREDITS.map((c) => c.by.replace(/, for Skyloom$/, '')))])} for Skyloom.</p>
        </section>

        <section className="about-section" aria-labelledby="about-sounds">
          <h3 id="about-sounds" className="scene-group-title">
            Sounds
          </h3>
          <ul className="about-credits">
            {TEXTURE_CREDITS.map((c) => (
              <li key={c.recording.text}>
                <span className="about-what">{c.texture}</span>
                <span>
                  <Link l={c.recording} /> by {c.author}, <Link l={c.licence} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="about-section" aria-labelledby="about-licences">
          <h3 id="about-licences" className="scene-group-title">
            Open source
          </h3>
          <p>Skyloom is built with these, and is grateful for them. Tap one for its licence.</p>
          {failed && <p className="about-note">The licences didn't load. Close and open this again.</p>}
          {!licences && !failed && <p className="about-note">Loading…</p>}
          {licences && (
            <ul className="about-licences">
              {licences.map((p) => (
                <li key={p.name}>
                  <details>
                    <summary>
                      <span className="about-what">
                        {p.name}
                        {p.version && <span className="about-version"> {p.version}</span>}
                      </span>
                      <span className="about-licence">{LICENCE_NAMES[p.licence] ?? p.licence}</span>
                    </summary>
                    {p.within && <p className="about-note">Part of {list(p.within)}.</p>}
                    {p.url && (
                      <p className="about-note">
                        <Out href={p.url}>{p.url.replace(/^https:\/\//, '')}</Out>
                      </p>
                    )}
                    <pre>{p.text}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </aside>
  )
}

/** "a, b and c". */
function list(items: string[]) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
}
