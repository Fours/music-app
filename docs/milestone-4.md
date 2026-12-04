# Milestone 4: App Store ready

Source: [Skyloom for iPhone and iPad: plan](ios-app-plan.md), Milestones → 4.

## Outcome

Skyloom is approved on the App Store for iPhone and iPad at $1.99, paid up front, and held for release, so milestone 5 can pick the launch date. Before that, you can keep every scene you make instead of one autosave. The app has nothing left that blocks selling it: the waves recording is replaced, the privacy policy, support page and credits are in place, and the paid-app agreement, tax and banking are cleared. A TestFlight beta has run on devices older than the iPhone 14.

**Demo at the end:** install the TestFlight build on a fresh iPhone. Choose Rain on Glass, move a chime, and see "Rain on Glass 2" in the top bar and under Your scenes. Choose Open Sea, add a pulse, then go back to Rain on Glass 2 and find it as you left it. Rename it, duplicate it, delete the copy and undo. Force-quit and reopen: the same scene comes back. Then open App Store Connect and show the version as Pending Developer Release.

## Today

- **One autosave.** The scene on screen is saved under `drift:scene` (`{ v: 2, presetId, scene }`) 600 ms after each change, and when the app goes to the background ([controller.ts](../src/app/controller.ts), `autosave`), in Preferences in the iOS app and in localStorage on the web ([storage.ts](../src/app/storage.ts)).
- **Moods replace your work.** Choosing a mood or Empty sky in the Scenes sheet ([Panels.tsx](../src/components/Panels.tsx)) replaces the sky, and the next autosave overwrites what you'd built. The first edit of a mood appends " (edited)" to its name (`edited()`), which the top bar shows. `slug()` strips it again for recording and clip file names, and the dev-only Save as default matches it to find the mood.
- **Waves** is licensed CC BY-NC 4.0, non-commercial only ([CREDITS.md](../CREDITS.md)). Rain is CC0, and the five instruments are your own recordings.
- **No credits, privacy or support pages.** Nothing in the app shows its version, credits or third-party licences, and there's no public page for either. The app makes no network requests (`npm run check:offline`) and has no analytics.
- **Xcode project:** bundle ID `com.kylewillett.skyloom`, version 1.0 (build 1), iOS 17 minimum, iPhone and iPad, signed with team `Z22WUW2FXA`. Info.plist declares background audio and adding to Photos. The app has no privacy manifest of its own: Capacitor's core ships one, but `@capacitor/preferences` (UserDefaults) and `@capacitor/filesystem` don't.
- **Tested only on an iPhone 14**, plus the iPhone and iPad simulators.

## Scope

In scope: everything in the plan's milestone 4 outline, saved scenes first.

Out of scope:

| Item | Where |
| --- | --- |
| Landing page, Smart App Banner, featuring nomination, launch posts, keyword tuning | Milestone 5 |
| Releasing the approved version | Milestone 5, on launch day |
| Sync between devices, accounts | Not planned (would cost the "Data Not Collected" label) |
| In-app purchases | Not planned: Skyloom is paid up front |
| Promo codes for press, a launch-week price | Milestone 5 |
| Analytics in the iOS app | Not planned unless open question 2 says otherwise |

**Start T6's first steps now.** Enrolling in the Developer Program, reserving the name, and the paid-app agreement, tax and banking are your steps and don't depend on T1 to T5. Enrolment and the banking check can each take a few days, and the name isn't held until the App Store Connect record exists.

**Before T1 changes the save format,** leave the current build on the iPhone 14 with an edited scene in it, so T3 can check the migration on the device.

## Tasks

| Task | Status | Commit |
| --- | --- | --- |
| T1. One saved scene per sky you make | Done |  |
| T2. Your scenes in the Scenes sheet | Done |  |
| T3. Rename, duplicate and delete | Done |  |
| T4. Replace the waves recording | Done |  |
| T5. About, privacy policy and support | Done |  |
| T6. Developer account and first upload | In progress |  |
| T7. TestFlight beta | Not started |  |
| T8. App Store listing | Not started |  |
| T9. Submit for review | Not started |  |

### T1. One saved scene per sky you make

Saving stays automatic, with no Save button. The change is what it saves to.

- **When a scene is made:** the first edit of a mood or an empty sky makes it one of your scenes, and every later edit saves to that scene. An edit is what calls `edited()` today: placing, moving or removing an object, or changing a control or a setting other than Volume. Choosing a mood or Empty sky and only listening saves nothing.
- **Names:** an edited mood takes the mood's name and the lowest free number from 2 (the mood itself counts as the first): "Rain on Glass 2", then "Rain on Glass 3". An empty sky starts as "Untitled 1". The top bar shows the name, and " (edited)" is gone.
- **Storage:** an index under `skyloom:scenes` (each scene's id, name, the mood it came from, when it was made and last edited) and each scene under `skyloom:scene:<id>`, so an edit writes only its own scene and the index. Plus `skyloom:open`, what to reopen at launch: a saved scene's id, a mood's id, or the empty sky. Same `readSaved` and `writeSaved`, so the iOS app uses Preferences and the web localStorage. A scene is a few KB, so no limit is needed.
- **Launch** reopens what was open: a saved scene as it was saved, an unedited mood fresh from its preset, or an empty sky.
- **Migration:** if there's no index yet, read `drift:scene`. An edited sky (`presetId` null) becomes your first scene and is reopened: "Rain on Glass (edited)" becomes "Rain on Glass 2", "Untitled" becomes "Untitled 1". An unedited mood just reopens that mood. Leave `drift:scene` in place, unused, so an older build still finds it; remove it in a later version.
- **Everything that read the name:** file names (`slug()`), lock-screen Now Playing, and the dev-only Save as default, which should use the mood id stored with the scene instead of matching the name.
- Saving when the app goes to the background works as it does today.

**What's built.**

- **Library:** [scenes.ts](../src/app/scenes.ts) keeps the index, makes and names scenes (`nextName`), saves them, records what's open, and migrates the old save. It only talks to the storage it's given, so [scenes.test.ts](../src/app/scenes.test.ts) runs it against a Map. `npm test` runs Vitest, new in this task.
- **Keys:** `skyloom:scenes` is the index (`id`, `name`, `from`, `createdAt`, `editedAt`), `skyloom:scene:<id>` is `{ v: 1, scene }`, and `skyloom:open` is `{ v: 1, open, volume }`, where `open` is a scene id, a mood id, or the empty sky with its settings. A save writes the scene, then the index, then what's open, so the index never names a missing scene and what's open is always in it.
- **Volume (decided):** the listener's volume lives in `skyloom:open`, not in the scene. Turning it isn't an edit, so it never makes a scene or moves one up the list, and an unedited mood keeps your volume across launches.
- **Edits:** the first `edited()` on a mood or empty sky makes the scene; later ones mark it edited, and the 600 ms autosave writes it. Switching scenes saves an edit still waiting on that timer first. The UI store has `sceneId`, `from` (the mood a sky came from) and `scenes` (the index, for T2).
- **" (edited)" is gone:** `slug()` and Now Playing use the name as it is, and Save as default picks its mood from `from`.
- **Migration:** with no index, an edited `drift:scene` becomes the first scene ("Open Sea (edited)" → "Open Sea 2", "Untitled" → "Untitled 1") and an unedited mood reopens. The index is written at once, so it runs only once. `drift:scene` is left in place.

**Checks:**

- **Unit tests** (13): numbering, a second edit of the same mood ("Rain on Glass 3"), "Untitled 1" and up, the three Done-when items, an edit writing only its own scene, the index and what's open, reopening a mood or empty sky with its volume, a missing scene falling back to the default, and each migration case.
- **Web** (dev server, from empty storage): choosing Rain on Glass wrote only `skyloom:open`; adding a chime made "Rain on Glass 2" (8 objects), and a reload reopened it. Choosing Open Sea and adding a pulse made "Open Sea 2" and left Rain on Glass 2's stored scene and index entry byte for byte the same. A volume change didn't move `editedAt`. Removing an object and switching mood at once still saved the removal. The simulator's old save, put in `drift:scene`, reloaded as "Open Sea 2" with its 8 objects. No console errors.
- **Simulator** (iPhone 17 Pro): the build before this task, with "Open Sea (edited)" (8 objects) saved, then this build installed over it: it opened "Open Sea 2" with the same 8 objects, with `drift:scene` still there. Adding a chime, going to the home screen and force-quitting reopened it with the chime.

**Done when:** editing Rain on Glass makes "Rain on Glass 2" and a reload reopens it; editing another mood makes a second scene and leaves the first as it was; and a `drift:scene` save from the current build comes back as your first scene, on the web and in the simulator.

### T2. Your scenes in the Scenes sheet

- **Your scenes** sits above the moods, most recently edited first, and doesn't show until you have one. The moods and Empty sky follow under their own heading, as today.
- **Each card** has a small drawing of the scene's sky, its name and when it was last edited ("Just now", "12 min ago", "Yesterday", "14 Nov"). Draw the sky with [render.ts](../src/world/render.ts)'s `draw` into a canvas at the card's size: one still frame of the saved objects, cached by scene and edit time, so opening the sheet doesn't redraw every card.
- **The open scene** is marked as the mood cards are today (`on`), with `aria-current` for screen readers.
- Tapping a card opens the scene and closes the sheet, as a mood does. Opening a scene doesn't move it up the list; editing it does.

**What's built.**

- **Sheet:** [Panels.tsx](../src/components/Panels.tsx) shows **Your scenes** above the moods, sorted by `recent()`, and only once you have a scene. The moods and Empty sky follow under **Moods**; with no scenes of your own the sheet looks as it did, with no headings.
- **Cards:** each has a 52 px drawing of its sky, its name, and `editedLabel()`: "Just now" under a minute, "12 min ago" under an hour, "3 h ago" earlier today (decided), "Yesterday", then "14 Nov", with the year if it isn't this one. Times are as of opening the sheet.
- **Drawings:** [thumbnails.ts](../src/app/thumbnails.ts) draws each scene once per edit, keyed by id and `editedAt`, and keeps it while the app is open, so a second opening draws nothing. Drawings are made one per frame after the sheet is up, and a scene shows its last drawing until the new one arrives. Only the latest edit of a scene waiting in line is drawn. The open scene is drawn from the sky on screen, since its last edit can still be waiting on the 600 ms autosave.
- **Drawing size (decided):** square, like the mood swatches. The sky is drawn at 200 px and shrunk to the card: drawn at 52 px, an orbit's beads and marker, which have a minimum size in px, filled the card.
- **Opening:** `openScene(id)` reads the scene (`SceneLibrary.read`) and loads it, which closes the sheet. It doesn't touch `editedAt`, so the scene keeps its place; editing it moves it to the top. Tapping the open scene just closes the sheet. A scene still being read doesn't replace a mood or scene chosen after it.
- **Marked:** the open card, yours or a mood's, has `on` and `aria-current="true"`.

**Checks:**

- **Unit tests** (12 new, 25 in all): sort order, and that editing moves a scene up while opening doesn't; `read()` for a saved, unknown, unreadable and missing scene; each `editedLabel` case, including yesterday across a new year; and the drawings: 30 scenes get 30 different drawings in list order, a second opening draws nothing, an edit redraws and shows the old drawing meanwhile, only the latest waiting edit is drawn, and a scene that can't be read is skipped.
- **Sheet with 30 scenes** (headless Chrome against the dev server, seeded with 30 scenes from the six moods with their objects moved, timed with `requestAnimationFrame`; the in-app browser pane was hidden, so its timings weren't used):

| Viewport | Sheet on screen (first / second opening) | All 30 drawn (first / second) | Frames over 34 ms while drawing and scrolling |
| --- | --- | --- | --- |
| Desktop, 1280 × 800 @2x (3 runs) | 33 ms / 32-34 ms | 485-486 ms / 6 ms | 0 |
| Phone, 375 × 812 @3x | 34 ms / 31 ms | 971 ms / 6 ms | 0 |
| Phone, 4× CPU throttling | 69 ms / 30 ms | 524 ms / 24 ms | 0 |

  Scrolling the whole list down and up over 2 s held 60 fps in every run. Each run had 30 cards with 30 different drawings and one marked card, the open scene.
- **Behaviour** (desktop and phone): tapping Hearth 2 opened it, closed the sheet, wrote it to `skyloom:open` and left its `editedAt` and the list order alone; reopening the sheet marked it. Adding a chime to it saved 4 objects, moved it to the top as "Just now" and redrew its sky. Choosing Open Sea moved the mark to the mood. With no saved scenes the sheet shows no headings and marks the open mood. No console errors.
- The 30-scene check on the iPhone 14 is in T3's device table.

**Done when:** with 30 saved scenes, the sheet opens without a visible pause and scrolls smoothly on the desktop and at phone width, every card shows its own sky, and the open scene is marked.

### T3. Rename, duplicate and delete

- **A ••• button** on each of your scene cards (at least 44 pt to tap) opens a small menu: Rename, Duplicate, Delete. The same menu on phone and desktop. It works from the keyboard (arrow keys, Enter, Esc closes and puts focus back on the button).
- **Rename** turns the card's name into a text field. Enter or tapping away saves; Esc cancels; an empty name keeps the old one. Renaming the open scene updates the top bar and the lock screen. Names don't have to be unique.
- **Duplicate** copies the scene with the next free number on its base name ("Night walk" → "Night walk 2"), at the top of the list, without opening it.
- **Delete** happens at once, with a toast, "Deleted Rain on Glass 2 · Undo", for about 6 seconds instead of a confirmation. Undo puts it back as it was, in the same place. Toasts are text only today, so they need an action button. Deleting the open scene keeps the sky playing as an unsaved "Untitled"; Undo links it back to the scene if nothing has changed since.

**What's built.**

- **Library:** [scenes.ts](../src/app/scenes.ts) gains `rename`, `duplicate`, `remove` and `restore`, and storage can remove a key (`removeSaved` in [storage.ts](../src/app/storage.ts), queued with the writes, and clearing any older localStorage copy in the iOS app).
- **Rename** writes only the index, since a scene's name is read from there. The name is trimmed and capped at 60 characters (`MAX_NAME`, decided); an empty one keeps the old name. Renaming doesn't touch `editedAt` (decided): it changes the name, not the sky, so the card stays where you're looking. Renaming the open scene sets the top bar's name, which the lock screen follows.
- **Duplicate** takes the base name (`baseName()` drops a trailing number) and the lowest free number from 2: "Night walk" → "Night walk 2", "Rain on Glass 2" → "Rain on Glass 3". It's edited now, so it's at the top, and it isn't opened. Duplicating the open scene copies the sky on screen, including an edit still waiting on the autosave.
- **Delete** writes the index, then removes the scene, so the index never names a missing scene, and keeps the scene in memory for Undo. Deleting the open scene drops its waiting edit (it's in the copy kept for Undo), leaves the sky playing as "Untitled" with no scene, and saves what's open as an empty sky; its next edit makes "Untitled 1". **Undo** writes the scene back, then the index, at the same place in the index with the same `editedAt`, so the card returns to the same place. If the deleted scene was open and the sky hasn't changed since (same `version`, still no scene), the sky is linked back to it.
- **Toasts** can carry a button (`toast(text, ms, { label, run })`); pressing it closes the toast. The fade now lasts the toast's own time: before, a 6 s toast faded out at 3.8 s and stayed invisible. Toasts are as wide as their text, up to the old maximum, instead of wrapping at half the screen on a phone.
- **Card menu:** each of your scene cards is now a box holding two buttons, the scene and a 44 × 44 pt •••, since a button can't hold another button or a text field. The menu (`role="menu"`) opens below the button, or above it when the sheet has no room below. Arrow keys, Home and End move through it; Enter picks; Esc and Tab close it and put focus back on •••; a tap or click outside closes it. After Rename and Duplicate focus goes back to the card's •••, and after Delete to the next card's •••, but only when the menu was opened by keyboard or mouse: after a touch it left a focus ring on the button (found on the iPhone 14), so focus just ends.
- **Focus by touch (found in the simulator):** with the first item focused, the iOS app took a first tap on Duplicate or Delete as a hover and needed a second. Opened by touch, the menu now focuses nothing; opened by keyboard or mouse, the first item takes focus as before.
- **Rename field:** the card's name becomes a 20 px text field (16 px or more, so iOS doesn't zoom), mounted inside the tap (`flushSync`) so iOS brings up the keyboard. Enter or tapping away saves; Esc cancels without closing the sheet.
- **Keyboard (found on the iPhone 14):** the keyboard could cover the field on a card lower in the list, since iOS shifts the whole page by its own guess and the field is inside the sheet's own scrolling list. `@capacitor/keyboard` now resizes the web view to the space above the keyboard (`resize: 'native'` in [capacitor.config.ts](../capacitor.config.ts)), so the bottom sheet sits above it, and the field scrolls itself into view when the app resizes. While a text field has focus the sky keeps its height ([Stage.tsx](../src/components/Stage.tsx)), so its objects don't jump up behind the sheet and back. The plugin makes no network requests; T6's privacy report should still list what it uses.

**Checks:**

- **Unit tests** (8 new, 33 in all): `baseName`; rename writes only the index, keeps `editedAt` and the list order, and reloads with the new name; an empty name keeps the old one, names can repeat, and long names are cut; duplicate's numbering, place at the top, and the original left alone; duplicating the open scene copies the sky on screen; delete writes the index before removing the scene and reloads without it; Undo puts the scene back byte for byte in the same place, and a second Undo does nothing; deleting the open scene keeps its unsaved edit for Undo.
- **Web** (dev server; desktop 1280 × 800 and phone 375 × 812): the menu with the mouse and the keyboard (arrows wrap, Home, End, Esc back to ••• with the sheet still open); rename by keyboard and by clicking away, with the open scene's new name in the top bar and `navigator.mediaSession`; Esc and an all-spaces name keep the old name; Duplicate made "Night walk 2" at the top with the same 7 objects, without opening it; Delete and Undo of a scene that wasn't open restored the index byte for byte. Deleting the open scene with an unsaved drone kept playing (the audio clock ran 41 steps a second, with 40 expected) as "Untitled" with an empty sky saved as open; Undo linked it back, marked, with the drone saved. Deleting the open scene, then adding a chime, made "Untitled 1", and Undo brought the scene back without linking it. At phone width the menu of the lowest visible card opened upward, a second tap on ••• closed it, and the toast sat above the sheet on one line. No console errors.
- **Simulator** (iPhone 17 Pro): renaming the open scene to "Harbour lights" with the on-screen keyboard: the keyboard came up from the Rename tap, the field stayed above it, and the top bar changed. Deleting the open scene kept the sky playing as "Untitled"; Undo linked it back. After a relaunch "Harbour lights" reopened. After the touch focus fix, one tap each duplicated it and deleted the copy. With the Keyboard plugin, renaming the second card (below where the keyboard's top edge lands) put the sheet above the keyboard with the field in view, the sky stayed put, and the layout came back after Done.

**Device results** (iPhone 14, for T1 to T3):

| Check | Expected | Result |
| --- | --- | --- |
| Install over the current build, with an edited scene saved | It comes back as your first scene, named as T1 says | Passed. The saved "Morning Fog (edited)" (5 objects) came back as "Morning Fog 2" from Morning Fog; read back from the phone, with `drift:scene` still in place |
| Edit a mood, force-quit, reopen | The same scene reopens, with the last edit | Passed |
| Edit, then go to the home screen and force-quit at once | The edit is kept | Passed |
| 30 scenes in the sheet | Opens and scrolls smoothly | Passed |
| Rename with the on-screen keyboard | The field stays visible above the keyboard | Passed, after two fixes: the keyboard covered the field on a lower card (now the Keyboard plugin's resize), and a focus ring was left on ••• after Done (now no focus move after a touch) |
| Delete the open scene, then Undo | Music never stops; the scene comes back, still open | Passed |

**Done when:** the table is filled in, and any problem it finds is fixed or moved to a later task.

### T4. Replace the waves recording

Required now that Skyloom is paid: the current recording is licensed for non-commercial use only. Every other licence in the app (Rain CC0, the fonts' OFL, Tone.js, React and Capacitor MIT, your own instruments) allows a paid app.

- Find a replacement: a CC0 recording on Freesound (filter by licence), a royalty-free library whose licence allows use in a paid app, or your own field recording. Breaking waves with some low rumble suit the loop best.
- Run it through [prepare-textures.mjs](../scripts/prepare-textures.mjs), keeping the loop length and level close to today's, and listen for the seam.
- Listen to every mood that uses waves (Open Sea, at least) and adjust if it now sits louder or quieter.
- Update [CREDITS.md](../CREDITS.md) and remove the non-commercial warning.

**What's built.**

- **Recording:** [Ocean_coast_04](https://freesound.org/s/827530/) by YevgVerh, CC0, recorded on the Outer Banks. Four CC0 candidates were built into loops and compared, with a 45 s file for each spanning the loop point: this one (chosen by ear), a binaural recording (wide but bright, with little rumble), [535069](https://freesound.org/s/535069/) (narrow, with energy below 40 Hz that sounds like wind on the mic) and [426076](https://freesound.org/s/426076/) (a steady storm roar, its left channel 6.4 dB louder than its right). This one has the current recording's rise and fall, an even tone, wide stereo and no clipping (the old one had 1,062 clipped samples).
- **Loop:** 54.2 s from 29.95 s into the recording, set by [prepare-textures.mjs](../scripts/prepare-textures.mjs) like the others: −17.0 LUFS, limited by at most 0.2 dB (the old loop by 5.4 dB). The other loops came out byte for byte the same.
- **Level in Open Sea** (the one mood with waves, at height 0.8, which puts the texture's lowpass near 1.5 kHz): −17.6 LUFS through that filter against the old loop's −18.0, so its volume stays. Its loudness range is 11.6 LU against 15.9: the biggest waves stand out a little less.
- **Seam check:** `npm run check:loops` ([check-loops.mjs](../scripts/check-loops.mjs), needs ffmpeg, so it's a script rather than a test) decodes each loop and checks the player's view of it. The padding either side of the loop point must match the audio at the other end, best at exactly the loop length (AAC's error on noisy recordings leaves 15 to 20 dB; one sample out of line scores less, unrelated audio about −3 dB). The level change and the sample step across the loop point must be within what 99% of the rest of the loop does. A length 10 ms off and a 20 s cut with no crossfade both fail it.
- **Credits:** wind and the three fire recordings were never credited. Their sources were traced through the download links saved with the files and checked on Freesound: all four are CC0, and CREDITS.md now lists them. [credits.test.ts](../src/credits.test.ts) fails on a non-commercial licence or any licence other than CC0, CC BY or your own recording, and on a texture loop or instrument the app ships without a row.
- **Not committed:** the candidates and the old NC recording stay in `samples-src/waves/` (gitignored), with the four listening files in `samples-src/waves/auditions/`.

**Checks:**

- **Unit tests** (3 new, 36 in all): no non-commercial licence and only allowed ones; every texture loop credited, with the manifest and `public/samples/` agreeing; every instrument credited. Before the waves change, the first failed on the waves row and the second on the four missing rows.
- **Seam check:** all five loops pass, waves with a 16.6 dB match, a 1.00 dB level change across the loop point (limit 3.46) and a step of 0.0062 (limit 0.0657).
- **Listening:** the 45 s file across the new loop point, by you.
- **Web** (dev server): Open Sea loaded the new 55.2 s file (the loop and its padding), with no console errors.

**Done when:** CREDITS.md has no non-commercial licence, and the waves loop plays without an audible seam.

### T5. About, privacy policy and support

Apple wants the privacy policy linked from the App Store listing and from inside the app (guideline 5.1.1), and a support URL on the listing.

- **About sheet,** opened from a quiet "About Skyloom" line at the end of the Sound sheet: version and build, a link to the privacy policy and support pages, a support email, and credits: your instruments, the texture recordings, the fonts (OFL), and the open-source libraries with their licences (Tone.js, React, Capacitor and what they bundle). Generate the licence list from the runtime dependencies at build time rather than writing it by hand, so it stays current. Show the version from one place: set `package.json`'s version to 1.0.0 and keep Xcode's `MARKETING_VERSION` the same.
- **Privacy policy:** Skyloom collects nothing. Scenes are stored on the device, recordings and clips stay there until you share them, there are no accounts, analytics or ads, and the app makes no network requests. Photos access is only for adding clips you choose to save. Contact address. Dated.
- **Support page:** a contact address, and short answers to the questions people will have: playing with the silent switch on, playing with the screen locked, where recordings and clips go, how saved scenes work.
- **A support address** that isn't your personal email, for example a forwarding alias on kylewillett.com.
- **Hosting:** `skyloom.kylewillett.com`, set up like the portfolio with `/add-s3-deploy`, with the two pages at `/privacy` and `/support`. Whether the web app goes at the root depends on open question 1: a free web version of a paid app should say what the app adds and link to it. Milestone 5 adds the landing page there.

**What's built.**

- **About sheet** ([About.tsx](../src/components/About.tsx)), from "About Skyloom" at the end of the Sound sheet: the version, links to Support and the Privacy policy, the support address, the instruments and texture recordings (read from [CREDITS.md](../CREDITS.md) by [credits.ts](../src/credits.ts), so the two can't differ), and the open-source licences. On the web it also says what the iPhone and iPad app adds; the App Store link follows in T6, once the app has an ID. Links open in Safari.
- **Version:** `package.json` is 1.0.0 and Xcode's `MARKETING_VERSION` is now 1.0.0 too (was 1.0). [vite.config.ts](../vite.config.ts) reads the version from `package.json` and the build number from Xcode's `CURRENT_PROJECT_VERSION`. The iOS app shows "Version 1.0.0 (1)"; the web shows "Version 1.0.0".
- **Licence list,** generated at build time by [licences.mjs](../scripts/licences.mjs) into `licences.json`, which the sheet loads when it opens (38 KB, 7 KB gzipped). It's every production package in `package-lock.json` (18, all MIT, ISC, 0BSD or OFL-1.1) with its LICENSE file, plus:
  - **Apache Cordova** (Apache 2.0, with its NOTICE), which isn't a package of its own: Capacitor ships Cordova code in its iOS runtime, in `cordova.js` (which `cap sync` copies into the app) and in the keyboard plugin.
  - **The Swift packages the iOS app links,** from Xcode's `Package.resolved`: `capacitor-swift-pm` (Capacitor's runtime as a binary) and `ion-ios-filesystem` (pulled in by the filesystem plugin). Their checkouts aren't in the repo, so their licences are kept in [scripts/swift-licences/](../scripts/swift-licences/), and the list fails to build if a new pin has none.
  - **The build fails** if the bundle uses a package from `node_modules` that the list doesn't have. Checked by dropping `tone` from the list: the build stopped with "the bundle uses tone, which the licence list doesn't have".
- **Support address:** `skyloom.app@gmail.com`, a Gmail account of its own, so replies don't come from your personal address. It's in [support.ts](../src/support.ts) with the two URLs; the build writes it into both pages.
- **Pages:** [privacy/index.html](../privacy/index.html) and [support/index.html](../support/index.html), built by Vite as extra entry points, in the app's type with a stylesheet of their own. The privacy policy covers the app and the website, dated 1 December 2026. The support page answers the silent switch, playing with the screen locked, where recordings and clips go, how scenes are saved, and refunds (Apple's reportaproblem.apple.com).
- **Hosting:** `npm run deploy` ([deploy.sh](../scripts/deploy.sh), set up like the portfolio, prefix `skyloom`), with the one-time AWS steps in [DEPLOY.md](../DEPLOY.md). Two changes from the portfolio's script: only `assets/` gets the year-long immutable cache, because `samples/` and `licences.json` keep their names when they change; and a CloudFront Function, [index-rewrite.js](../deploy/index-rewrite.js), serves `/privacy` and `/support` from their `index.html`, since S3 behind OAC has no directory index. The policy says no visit logs are kept, so DEPLOY.md says to leave the distribution's logging off.
- **Offline check:** allows the links the About sheet opens (the site, freesound.org, creativecommons.org) and skips `licences.json` and the two pages, whose URLs are text the app never fetches. The pages ship inside the iOS app too, a few KB that are never opened there.

**Checks:**

- **Unit tests** (11 new, 47 in all):
  - The licence list matches `npm ls --omit=dev` exactly and has every Swift package in `Package.resolved`.
  - Every entry has an allowed licence and its full text.
  - Every package containing Apache-licensed code is covered by the Cordova entry.
  - Module ids map to their packages.
  - The About sheet's URLs are pages the build has.
  - `MARKETING_VERSION` equals `package.json`'s version in every configuration, and there's one build number.
  - CREDITS.md's rows all reach the About sheet.
- **Web** (dev server): the About sheet opens from the Sound sheet, lists 21 licences and opens each one's text, with no console errors. Both pages read well at desktop and phone width.
- **Simulator** (iPhone 17 Pro): "Version 1.0.0 (1)", no web note, and Privacy policy opens Safari at skyloom.kylewillett.com (not live yet, so Safari couldn't find the server).
- **Live** (4 December, after `npm run deploy`):
  - `/privacy`, `/privacy/`, `/support`, `/support/` and `/` all return 200 as `text/html` with `no-cache`, with the right titles and the support address filled in.
  - Hashed assets are cached for a year; `licences.json` (21 entries) and the icon for an hour.
  - HTTP redirects to HTTPS, on the `*.kylewillett.com` certificate.
  - The web app starts on the live site with no console errors, and every sound loop loads.
  - An unknown path gets S3's plain 403. A friendlier error page can come with milestone 5's landing page.

**Done when:** both pages are live at their final URLs, the About sheet links to them, and its licence list covers every runtime dependency in the build.

### T6. Developer account and first upload

Your steps first, then the project changes.

- **Enrol** in the Apple Developer Program ($99 a year), as an individual unless open question 3 says otherwise.
- **Check the name** in [WIPO's Global Brand Database](https://branddb.wipo.int) (the plan's last open check), then **create the app** in App Store Connect: name "Skyloom: Ambient Music Maker", bundle ID `com.kylewillett.skyloom` (register it as an explicit App ID first), SKU `skyloom`, primary language English (U.S.). That reserves the name.
- **Paid Applications agreement:** sign it in App Store Connect (Business), and fill in the tax form (a W-9 as a US individual) and the bank account. A paid app can't be submitted until all three are active, and the bank check can take a few days.
- **Small Business Program:** apply once the agreement is active. Apple's commission drops from 30% to 15% for developers earning under $1 million a year.
- **EU trader status:** selling an app makes you a trader under the EU's Digital Services Act, and Apple shows a trader's address, phone number and email on the EU store page. Either give contact details you're happy to have public (check what Apple accepts, such as a business address or mailbox service), or leave the EU storefronts out at first and add them later (open question 4).
- **Project:** switch signing to the paid team; add `ITSAppUsesNonExemptEncryption` = NO to Info.plist, since the app uses no encryption beyond what iOS provides; add a `PrivacyInfo.xcprivacy` to the app target declaring no tracking, no data collected, and the required-reason APIs the plugins use (likely UserDefaults, `CA92.1`, and file timestamps, `C617.1`). Confirm with Xcode's privacy report (Organizer → the archive → Generate Privacy Report).
- **Upload:** archive and upload from Xcode (Product → Archive → Distribute App → App Store Connect). If that gets tedious through the beta, add an `npm run ios:release` script that bumps the build number and runs `xcodebuild archive` and `-exportArchive` with an App Store Connect API key kept in a gitignored file.

**Done when:** the name is reserved, the Paid Applications agreement shows as active, a build has processed in App Store Connect without warnings, and it installs on the iPhone 14 through TestFlight internal testing.

**Decided (4 December):** enrol as an individual (open question 3), and add the `ios:release` script now rather than waiting for the beta, since T7 needs at least two builds.

**What's built (the project side).**

- **[Info.plist](../ios/App/App/Info.plist):** `ITSAppUsesNonExemptEncryption` is NO, so App Store Connect doesn't ask about export compliance for each build. `UIRequiredDeviceCapabilities` is `arm64` instead of `armv7`, which came from Capacitor's template: an iOS 17 build is arm64 only, and asking for armv7 risked an upload warning.
- **Privacy manifest** ([PrivacyInfo.xcprivacy](../ios/App/App/PrivacyInfo.xcprivacy)), in the App target's resources: no tracking, no tracking domains, no data collected, and two required-reason APIs:
  - UserDefaults, `CA92.1` (the app's own data): `@capacitor/preferences`, where scenes and settings are saved.
  - File timestamps, `C617.1` (files in the app's container): `@capacitor/filesystem` and its `ion-ios-filesystem` package read creation and modification dates.
  - Nothing else turned up: the keyboard, haptics and share plugins and the app's own Swift use none of the five categories, and Capacitor ships its own (empty) manifest.
- **`npm run ios:release`** ([ios-release.mjs](../scripts/ios-release.mjs)):
  1. Raises the build number. This goes first, because the About sheet reads it.
  2. Runs the build, the offline check and `cap sync`.
  3. Archives into Xcode's Archives folder, where the Organizer finds it for the privacy report.
  4. Exports for App Store Connect, uploading as it exports.
  - Signing and the upload use an App Store Connect API key, set in the gitignored `scripts/release.config.local` ([example](../scripts/release.config.local.example)). Xcode's own build-number management is off, so the number in git is the one uploaded.
  - `-- --no-upload` stops after the archive.
- **App Store link:** set `APP_STORE_ID` in [support.ts](../src/support.ts) to the app's Apple ID (App Store Connect → App Information) and the web's About sheet adds "Get it on the App Store". The offline check allows `apps.apple.com/app/id…`.

**Checks:**

- **Unit tests** (11 new, 58 in all):
  - Info.plist has the encryption key set to NO and requires arm64 only.
  - The manifest declares no tracking and no data collected, and is in the App target's resources build phase.
  - The categories the manifest declares are exactly the ones a scan of the app's and plugins' Swift sources finds. Checked by adding a `systemUptime` call to `AudioSessionPlugin.swift`: the test failed, naming System boot time and the file.
  - The release script raises the build number in every configuration and changes nothing else, and refuses a project whose configurations disagree. It reads the example config, and its real config is gitignored. Its export options are App Store Connect, uploading, with the build number left alone.
  - The App Store link is absent until the app has an ID.
- **Archive** (`npm run ios:release -- --no-upload`, Xcode 26.6, signed for development until the paid team exists): succeeded as "Skyloom 1.0.0 (2)". The app bundle has `PrivacyInfo.xcprivacy` beside Capacitor's and Cordova's, and its Info.plist has `ITSAppUsesNonExemptEncryption` false and `arm64`. The build number then went back to 1 and the test archive was deleted, so `npm run ios:release` uploads build 2 first.

**Your steps** (tick as they're done):

- [ ] Enrol in the Apple Developer Program as an individual. If the paid team's ID isn't `Z22WUW2FXA`, the project's `DEVELOPMENT_TEAM` changes to it.
- [ ] Check "Skyloom" in WIPO's Global Brand Database.
- [ ] Register the explicit App ID `com.kylewillett.skyloom`. Then create the app record: "Skyloom: Ambient Music Maker", SKU `skyloom`, English (U.S.). Put its Apple ID in `APP_STORE_ID`.
- [ ] Paid Applications agreement, W-9 and bank account, all three active.
- [ ] Small Business Program, once the agreement is active.
- [ ] EU trader status (open question 4).
- [ ] Create an App Store Connect API key (App Manager), and fill in `scripts/release.config.local`.
- [ ] Upload the first build with `npm run ios:release`, or with Xcode's Archive → Distribute App. Check that it processes without warnings.
- [ ] Generate the privacy report in Organizer (the archive → Generate Privacy Report). It should show no data collected, with the two API reasons above.
- [ ] Install from TestFlight on the iPhone 14 as an internal tester.

### T7. TestFlight beta

- **Yourself first,** as an internal tester, for a few days of normal use.
- **External group** of 10 to 20 people, ideally from the iOS music and ambient community, plus friends with older devices. Write the beta description and what to test (build a scene from a mood and from nothing, record a clip and share it, play with the screen locked). The first external build goes through Beta App Review, usually within a day.
- **Older devices:** at least one iPhone XS or XR and one 6th-generation iPad, the oldest that run iOS 17. Testers can read the debug badge (tap the wordmark five times) and send a screenshot. The iPad has 2 GB of memory, against milestone 3's 135.6 MB of decoded audio with every instrument loaded.
- Ship at least one build update during the beta, so the update path is tested too.
- Keep a table of what testers report and what was done about each.

**Device results:**

| Check | Expected | Result |
| --- | --- | --- |
| iPhone XS or XR: Begin listening with a 2-instrument scene | Within 2 s | |
| iPhone XS or XR: a busy scene for 10 minutes | No late ticks, no dropouts, not hot | |
| 6th-generation iPad: the same two checks | As above | |
| 6th-generation iPad: load every instrument | No crash or reload | |
| Crashes in App Store Connect | None open | |

If an older device can't keep up, the options are lower object limits on slower devices or a higher minimum iOS version; decide with the numbers.

**Done when:** at least 10 testers have used it for a week, the table is filled in, and every crash and blocking bug is fixed.

### T8. App Store listing

- **Screenshots:** 3 to 6 each for 6.9-inch iPhone (1320 × 2868) and 13-inch iPad (2064 × 2752); App Store Connect scales them down for smaller devices. Take them in the simulator (iPhone 17 Pro Max, the largest iPad Pro) with `xcrun simctl io booted screenshot`, with the status bar set to 9:41 and full battery (`xcrun simctl status_bar booted override`). Recommendation: real scenes with a short caption above each ("Place sounds on an open sky", "Always in tune", "Record a clip to share"). Check the sizes against Apple's screenshot specifications when you make them.
- **App preview,** 15 to 30 seconds, made from the app only: record the iPhone 14's screen and sound with QuickTime (File → New Movie Recording, the iPhone as the camera), then cut and scale to 886 × 1920 with ffmpeg. Show placing objects and the music building. The iPad preview is optional.
- **Text:** subtitle (30 characters), description, promotional text (170), and a first set of keywords (100 characters; milestone 5 tunes them). Category Music. Age rating questionnaire (all no, so 4+). Copyright "2026 Kyle Willett". Support and privacy URLs from T5.
- **App Privacy:** Data Not Collected.

**Done when:** every required field in App Store Connect is filled in and the screenshots and preview are uploaded.

### T9. Submit for review

- **Review notes** that show what's native, against guideline 4.2 ("minimum functionality"): the audio session (plays with the silent switch on, pauses for calls and when headphones disconnect), playback with the screen locked, lock-screen and Control Center controls, the share sheet and saving clips to Photos, haptics, saved scenes stored on the device, and that it works fully offline. Add how to try it in 30 seconds.
- **Price:** $1.99 (US) in Pricing and Availability; Apple sets the other storefronts' prices from it. Testers and reviewers don't pay.
- **Availability:** every country except China mainland, which needs an ICP filing number, and the EU if T6 left it out.
- **Family Sharing:** decide whether to turn it on, so one purchase covers a family. Once on, it can't be turned off.
- **Release:** choose "Manually release this version", so the approved version waits for milestone 5's launch date and its featuring nomination.
- If it's rejected, fix, reply in Resolution Center, and resubmit. Record each round here.

| Round | Submitted | Result | What changed |
| --- | --- | --- | --- |
| 1 | | | |

**Done when:** the version shows Pending Developer Release in App Store Connect.

## Open questions

Price is decided: **$1.99, paid up front** (no in-app purchases). That also settles the plan's open question 1.

1. **Decided: keep the web version as a free taster** ([0004](decisions/0004-free-web-version.md)). **The web version** (decide before T5 deploys): with a paid app, a free web version at the same domain can undercut it. Options: keep it free as a taster that says what the app adds (lock-screen play, the share sheet, clips saved to Photos) and links to the App Store; trim it; or don't host it, and put only the privacy and support pages on the domain until milestone 5. Recommendation: **keep it as a free taster** with an App Store link. It's the best demo of the app, and milestone 5's landing page is built on it.
2. **Analytics:** recommendation, **none in the app**, which keeps the label at Data Not Collected. App Store Connect's App Analytics already gives installs by source through campaign links, which is what milestone 5's review needs.
3. **Enrol as an individual or an organisation:** recommendation, **individual.** It's quicker, and your name as the seller fits a portfolio piece. An organisation needs a legal entity and a D-U-N-S number, which takes weeks.
4. **EU storefronts:** give Apple contact details you're happy to have shown on the EU store page, or leave the EU out of 1.0. Recommendation: **sell in the EU** with a business address or mailbox service, if Apple accepts one, since the EU is a large share of the iOS music audience. Otherwise leave it out at launch and add it later.
5. **Older devices:** do you know anyone with an iPhone XS or XR, or a 6th-generation iPad? If not, a used one costs little, or ask for them in the beta call.
6. **Decided: `skyloom.kylewillett.com`.** **Domain:** `skyloom.kylewillett.com` for now (the portfolio pattern, no new domain), or buy something like skyloommusic.com before the URLs go into the listing? Changing later means updating the listing and the app.

## Definition of done

- [ ] All tasks are Done.
- [ ] The milestone table in [ios-app-plan.md](ios-app-plan.md) is updated.
