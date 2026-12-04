# Skyloom

Ambient music you shape by hand. Skyloom is a generative canvas: you place glowing objects on an open sky, and they play off each other to make slow, evolving music that's always in tune.

## Objects

| Object      | What it does                                                                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Drone**   | A held, breathing tone. Height picks the note (root, third or fifth of the key). Further right sounds brighter.                                                                                  |
| **Chime**   | A bead that drifts around and rings when it hits the edges or other objects. You can flick it to throw it.                                                                                       |
| **Pulse**   | Breathes out ripples. Each ripple plays a note, and ripples ring any chimes they pass.                                                                                                           |
| **Orbit**   | An ostinato. Beads around a ring sound as they pass the marker. Drag a bead outward to raise its note, or mute a step from its panel. Every step lands on an eighth-note grid; bigger rings step slower (16ths up to quarters), and Offset nudges one ahead of or behind the beat. |
| **Texture** | Rain, wind, waves or embers. It tints the sky and sounds brighter higher up.                                                                                                                      |

Each object's panel has a few controls. The **Sound** panel sets the mood (scale), key, tempo, reverb space and volume. **Scenes** lists your scenes, most recently edited first, each with a small drawing of its sky, then six moods to start from. Each scene's ••• menu renames, duplicates or deletes it, and a delete can be undone for a few seconds. **Record** captures what you hear and downloads it as a WAV file. **Clip** records a video of the sky with the music, ready to share: MP4 in Safari and Chrome, WebM in Firefox. It leaves out selection and editing marks, adds a small wordmark, and stops itself at five minutes. Saving is automatic: the first change to a mood or an empty sky makes it one of your scenes ("Rain on Glass 2", "Untitled 1"), every later change saves to it, and the app reopens whatever was open.

**Canvas controls**

- Drag objects to move them.
- To resize, drag the handle on the selection ring, pinch, or use the scroll wheel.
- Delete or Backspace removes the selected object, Space plays or pauses, and Esc closes panels.

## Development

```bash
npm install
npm run dev
```

- `npm run build`: typecheck and production build.
- `npm run lint`: oxlint.
- `npm test`: unit tests (Vitest).
- `npm run check:offline`: checks that the build in `dist/` loads nothing from the network, which the iOS app needs.
- `npm run ios`: builds, runs the offline check, copies the build into the iOS project with `cap sync`, and opens it in Xcode.
- `npm run ios:release`: raises the build number, builds, archives (into Xcode's Archives, so the Organizer lists it) and uploads to App Store Connect for TestFlight. Signing and the upload use an App Store Connect API key, set in the gitignored `scripts/release.config.local` (copy the `.example`). Commit the new build number afterwards. `-- --no-upload` stops after the archive.
- `npm run deploy`: builds and publishes the website at skyloom.kylewillett.com: the web app, plus the privacy policy and support page (`privacy/index.html`, `support/index.html`) that the App Store listing and the About sheet link to. Setup is in [DEPLOY.md](DEPLOY.md).
- **Version:** `package.json`'s version is the app's; Xcode's `MARKETING_VERSION` must match it, and a test checks that it does. The About sheet shows it, with Xcode's build number in the iOS app. Its licence list is generated from the production dependencies at build time (`scripts/licences.mjs`), and the build fails if the bundle uses a package that isn't on it.
- `node scripts/prepare-instruments.mjs`: turns the note recordings in `samples-src/instruments/<id>/` into the sampled instruments in `public/samples/instruments/` and their manifest, `src/audio/instruments.ts`. Needs ffmpeg. As with the textures, only the prepared files are in git. The format is in [docs/decisions/0003-instrument-format.md](docs/decisions/0003-instrument-format.md).
- **Moods from the app:** on the dev server, the Scenes panel ends with "Developer: save this sky as", which writes the sky you've built into `src/world/preset-scenes.json` as that mood's scene. Commit the file and the app ships with it. Without an entry there, a mood uses its scene in `src/world/presets.ts`.
- `node scripts/prepare-textures.mjs`: rebuilds the texture loops from the field recordings in `samples-src/`. Needs ffmpeg. The recordings themselves aren't in git (they're large), only the loops made from them.

### iOS app

The iPhone and iPad app, Skyloom, wraps the same build with [Capacitor](https://capacitorjs.com). The Xcode project is in `ios/`. The plan is in [docs/ios-app-plan.md](docs/ios-app-plan.md).

- Needs full Xcode, selected with `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`, plus the iOS simulator platform (Xcode → Settings → Components).
- `npm run ios`, then pick a simulator or a connected device in Xcode and press Run. To run on your own device, choose your team under Signing & Capabilities.
- **Privacy manifest:** `ios/App/App/PrivacyInfo.xcprivacy` declares no tracking and no data collected, plus the required-reason APIs the plugins use (UserDefaults and file timestamps). A test scans the app's and plugins' Swift sources and fails if one starts using an API the manifest doesn't declare.
- The app's settings live in `capacitor.config.ts`. `cap sync` copies the web build into `ios/App/App/public/`, which isn't committed.

## How it works

- **Audio** (`src/audio/`): Tone.js. Every object gets its own voice, which feeds a shared reverb, a tempo-synced delay, and a compressor and limiter on the master. Recording uses `Tone.Recorder`, and the result is re-encoded to WAV in the browser. Clips (`src/app/clip.ts`) redraw the scene onto their own canvas at up to 1920 × 1080 and 30 fps, and the browser's `MediaRecorder` encodes it with the master output.
- **Simulation** (`src/world/sim.ts`): runs on Tone's transport, so it advances on the audio clock in steady 25 ms ticks. That keeps timing exact and keeps the music playing in a background tab. Every note is stamped with its exact audio time. The canvas uses those timestamps to light objects up at the moment they sound.
- **Rendering** (`src/world/render.ts`): drawn in code on a 2D canvas. Drones and textures use multiply blending for a soft, watercolour look.
- **Textures** (`scripts/prepare-textures.mjs`): rain, wind, waves and embers are field recordings. The script cuts a steady stretch of each, moving each cut to a quiet moment, and crossfades the end into the start so the loop has no seam. It then matches their loudness, limits peaks and encodes stereo AAC. Sources and licences are in [CREDITS.md](CREDITS.md). Fire has two layers on different loop lengths, a steady roar and crackle, so the repeat is hard to hear. The script writes `src/audio/texture-loops.ts`, which tells the player where each loop sits in its file. `npm run check:loops` (needs ffmpeg) checks each loop against that file and fails if the loop point jumps in level or waveform more than the rest of the loop does.
- **Sampled instruments** (`scripts/prepare-instruments.mjs`, `src/audio/sounds.ts`): recorded notes, soft and hard (or one strength), every 6 semitones. A strike's strength picks the layer, and Tone's sampler repitches the nearest note. They load when a scene first needs them. The script also measures each recording's pitch and warns when one is out of tune.
- **Music theory** (`src/music/theory.ts`): each mood is a scale. Pitch comes from an object's height, snapped to that scale. Drones are limited to chord tones, so held notes never clash.
