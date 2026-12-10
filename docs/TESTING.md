# Testing

This page says how chiptrackr is tested, what those tests cover and, just as
plainly, what they do not. Every number here comes from a check in this
repository that you can run yourself, and all of them except the last section
run in CI on every pull request.

Numbers are from 2026-12-10. The CI job summaries always show the current ones:
[CI](../.github/workflows/ci.yml) (unit tests, coverage, browser smoke and end-to-end tests) and
[Replayer vs libopenmpt](../.github/workflows/reference.yml).

## At a glance

| Check | What it proves | Result |
| --- | --- | --- |
| Unit tests (Vitest) | Loaders, writers, every replayer effect on all three playback paths, the effect conversions of every foreign format, the replayer API, editing, sharing, Jam sync and links, the song library, the editors and dialogs, the audio and video export workers, encoders, the service worker hooks | 898 tests in 80 files, all passing |
| Code coverage (V8) | Which source lines those tests execute; CI fails below a floor per package | 98 % of lines overall; engine 99 %, replayer 98 %, formats 96 %, app 99 % |
| Replayer vs libopenmpt | XM and MOD playback against an independent player on the OpenMPT test suite | XM 78 of 84 match; MOD 22 of 22 match on the ProTracker side-by-side check |
| Browser smoke test (Playwright) | The built site loads, plays and stops at six screen sizes, with no errors and no sideways scrolling; typing notes changes the saved XM; WAV and MP3 export produce files; video export produces an MP4 or WebM file (in Chromium also through the real-time MediaRecorder fallback); the replayer page plays; playback follows the order list; Stats shows the play time and optimizes; a German browser gets the German language pack; after one visit the site works offline and a new version offers a reload | 19 of 19 checks passing in headless Chromium; in headless Firefox the order list check and the recorded video fallback are skipped (its audio clock does not run on the CI runners) |
| End-to-end tests (Playwright Test) | Typing, undo, blocks and order list edits with a real keyboard, checked in the saved XM; every format opened through the file picker; MOD saved back unchanged; a share link opened in another browser; the autosave surviving a reload; the WAV export equal to the reference render in Node; stems; live playback keeping tempo in the AudioWorklet; two browsers jamming over a real WebRTC connection | 20 tests in Chromium, 19 in Firefox (the live tempo test needs a running audio clock) |
| iPhone / iPad smoke test (Playwright WebKit) | Picking, loading and saving files, tap to play, IndexedDB and the replayer page on emulated iPhone 15, iPhone SE and iPad Mini | 4 of 4 checks passing in headless WebKit |
| Dialogs on phones (Playwright) | Every dialog at 320 to 639 px wide, on a phone on its side and on a touch tablet, in English, German and Finnish: nothing outside the screen or the dialog, no sideways scrolling, nothing cut off, buttons, fields and checkbox rows at least 24 px high | 0 problems in headless Chromium |
| Type check | TypeScript in strict mode (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) across all packages | Clean |

## Running it

The quickest way is the [dev container](../.devcontainer/devcontainer.json) (VS Code
Dev Containers, GitHub Codespaces or any tool that follows containers.dev). It is
built on the same Playwright Docker image as CI, with Node 22 and pnpm, so every
browser the tests use is already there. In it:

```sh
pnpm check             # every check CI runs, in the same order, with a summary at the end
pnpm check --quick     # types and unit tests only
pnpm check --no-build  # everything, against the build already in packages/app/dist
```

In VS Code, *Terminal > Run Task* lists each check on its own
([.vscode/tasks.json](../.vscode/tasks.json)), and *Run Test Task* runs `pnpm check`.
The Vitest and Playwright extensions it installs run single unit tests and single
end-to-end tests from the Testing panel. The
[Dev container workflow](../.github/workflows/devcontainer.yml) builds the container
the way VS Code does and runs `pnpm check` in it, whenever the container, the
dependencies or the test tooling change and once a week, so the container and CI
cannot drift apart unnoticed. CI itself runs the same steps in the same image
without building the container first, which keeps pull requests fast.

The single commands:

```sh
pnpm install
pnpm test              # all unit tests
pnpm test:coverage     # the same with coverage; HTML report in coverage/index.html
pnpm typecheck

pnpm build
pnpm smoke [shots/]    # browser smoke test against packages/app/dist, optional screenshots
pnpm smoke [shots/] --firefox  # the same in Firefox
pnpm smoke:ios [shots/]  # the same for iPhone and iPad in WebKit
pnpm smoke:dialogs [shots/]  # every dialog on phone screens in en/de/fi, in Chromium
pnpm e2e               # end-to-end tests in Chromium and Firefox (--project=chromium for one)
pnpm e2e:report        # the HTML report of the last end-to-end run, with traces of failures
pnpm screenshots:manual  # retake the screenshots of the manual page (packages/app/public/manual)
```

Outside the dev container, the browser tests need Playwright's Chromium, Firefox and
WebKit (`pnpm exec playwright install chromium firefox webkit`);
`pnpm smoke:ios --chromium` runs the iOS checks in Chromium with an iPhone user agent
where WebKit is missing.

CI runs in Playwright's Docker image (`mcr.microsoft.com/playwright`), which has all
three browsers and their system libraries; its tag follows the `playwright` and
`@playwright/test` versions in `package.json` files (Renovate updates all three together).

The replayer comparison needs an `ffmpeg` built with libopenmpt (the Ubuntu and
Debian packages are) and the OpenMPT test modules, which are not checked in:

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/libxmp/libxmp
git -C libxmp sparse-checkout set test-dev/openmpt
pnpm --filter @webtracker/formats reference-check libxmp/test-dev/openmpt/xm xm-report.md
pnpm --filter @webtracker/formats reference-check libxmp/test-dev/openmpt/mod mod-report.md
```

A robustness run over any folder of real MOD and XM files (each must load or be
rejected cleanly, then render 10 seconds without NaN):

```sh
MODULE_DIR=~/mods pnpm test
```

## Code coverage

Measured with `pnpm test:coverage` (V8 coverage over `packages/*/src`, test
helpers excluded):

| Package | Lines | Statements | Branches | Functions |
| --- | ---: | ---: | ---: | ---: |
| engine | 98.7 % | 97.1 % | 89.4 % | 99.8 % |
| replayer | 98.3 % | 96.6 % | 90.0 % | 100.0 % |
| formats | 96.1 % | 92.6 % | 80.6 % | 97.3 % |
| app | 98.6 % | 97.0 % | 90.6 % | 96.9 % |
| app, `main.ts` alone | 97.1 % | 95.1 % | 88.8 % | 96.2 % |
| **all** | **98.1 %** | **96.1 %** | **87.8 %** | **97.6 %** |

`vitest.config.ts` sets a floor a little under these numbers for each package
(lines and branches), so `pnpm test:coverage` and CI fail when coverage drops.

How to read this:

- **engine** (song model, replayer, mixer, editing) is where the logic lives.
  `player.ts` is at 98 % of lines: every effect and volume column command is
  tested on each of its three playback paths (FastTracker 2 for XM,
  ProTracker 2 for MOD, and the shared path for S3M and IT) in
  `player-ft2-effects.test.ts`, `player-pt-effects.test.ts` and
  `player-compat.test.ts`. These tests play a constant-level sample, so the
  output frame is the channel's gain and the voice position gives the exact
  pitch, tick by tick, with no estimating from waveforms (`test-probe.ts`).
  What is left are a few guards for values the loaders never produce.
- **formats** (loaders, writers, encoders) is at 96 %. The effect conversions
  of S3M, IT, Oktalyzer and 669 are pinned command by command in
  `effect-tables.test.ts`, and damaged ZIP, gzip and UMX containers must say
  what is wrong (`unpack.test.ts`). The gaps left are mostly rarely used header
  fields of old formats (IT before 2.00 instruments, Oktalyzer channel splits).
- **app**: the pattern, sample and instrument editors, the piano, the dialogs
  and the help run under [happy-dom](https://github.com/capricorn86/happy-dom)
  with a 2D canvas that records what is drawn and pointer events at known
  positions (`test-dom.ts`), so selecting, cutting, drawing a waveform,
  dragging loop markers and envelope points are tested through the UI, with a
  real `SongEditor` behind it. The song library and autosave run against
  [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB), including the
  upgrade from version 1 and a tab that blocks it. Jam links run over a fake
  `RTCPeerConnection` that pairs two ends through the codes they swap and
  delivers messages a task later, like a network (`test-rtc.ts`). The
  tracker's AudioWorklet processor and the audio and video export workers run
  in-process; for video encoding, Mediabunny and WebCodecs are stand-ins, so
  what is tested is which codecs are picked, the fallbacks and that every frame
  and its audio go out in step, not the encoded file.
  `main.ts` (about 3,200 lines) wires the page together and holds the app's
  state. `test-app.ts` boots it whole on the real `index.html`, with fresh
  modules, an empty IndexedDB and local storage for each test, and stand-ins
  for the audio context, workers, downloads, the clipboard, pop-ups and
  animation frames. The `main-*.test.ts` files then use the page the way a
  person does, by keys, clicks and file picks, and check the pattern, the
  status line, the dialogs, the downloads and the messages sent to the audio
  engine: editing and FT2 keys (`main-editing`), playback, scopes and panels
  (`main-playback`), opening, saving, exporting, autosave, the song library,
  share links and song tabs (`main-files`), hosting and joining a jam and
  transfers, with the other browser played by the test over the fake WebRTC
  link or BroadcastChannel (`main-jam`), and Setup, colours, MIDI, the edit
  tools and help (`main-setup`). What is left there are guards for states the
  page cannot reach by hand and the service worker, which only exists in the
  build.
- What the fakes cannot show: that canvas pixels look right (the tests check
  what is drawn, not how it looks), sound from a real AudioWorklet thread,
  encoded video from a real WebCodecs encoder, WebRTC across real networks,
  and real MIDI devices. The browser smoke tests cover the first three in the
  browsers they run in.
- **replayer**: the public API (`replayer.ts`), the AudioWorklet processor
  (`worklet.ts`) and the core run together in `replayer.test.ts` against a fake
  AudioContext whose clock the test moves (`test-audio.ts`): play, pause, stop,
  seek, loop and end, row callbacks timed to the output latency, volume,
  scopes, mono output, loading from bytes and URLs, and the lite build. A real
  browser's audio thread is only exercised by the smoke test, which plays the
  replayer page.

## End-to-end tests

`packages/e2e` holds [Playwright Test](https://playwright.dev/docs/intro) specs
that use the built site the way a person does: with a real keyboard, the real file
picker, real downloads, the browser's own IndexedDB, AudioWorklet, workers and
WebRTC. Where the unit tests show that each piece works with stand-ins, these show
that the pieces work together in a browser. The specs import the engine and the
loaders, so they check what the page saves, not only what it shows:

- `editing.spec.ts`: notes, instruments, volumes and effects typed into the pattern,
  undo and redo, copy, paste and transpose, pattern length, title and order list,
  each read back from the XM the page saves.
- `files.spec.ts`: a MOD, XM, S3M, IT, MTM, 669, Oktalyzer and zipped MOD opened
  through the file picker; a file that is no module; a MOD saved back with the
  same notes and sample; a share link opened in a second browser; the song still
  there after a reload.
- `audio.spec.ts`: the WAV export of the demo song is compared sample by sample
  with the same song rendered by the engine in Node (they must agree within
  0.0001, so the export worker plays exactly what the engine plays); stems give one
  file per channel; and live playback in the AudioWorklet moves through the
  pattern at the tempo the song asks for (Chromium only, see below).
- `jam.spec.ts`: two browsers start and join a jam through the invite link and
  answer code over a real WebRTC connection, edit the same pattern from both
  sides, end with the same song, and the host sees the guest leave.

They run in Chromium and Firefox. Tests tagged `@audio-clock` need sound to move on
in real time, and headless Firefox on machines without a sound device keeps its
audio clock stopped, so they run in Chromium only. In CI a failing test is retried
once and shows as flaky; the HTML report with a trace of each failure is kept as the
`e2e-report` artifact.

The older smoke scripts (`scripts/smoke*.mjs`, below) stay as they are: they check
every screen size and the offline and update paths of the service worker. New
browser checks go into `packages/e2e`.

## Replayer accuracy against FastTracker 2 and ProTracker

The OpenMPT project publishes test modules for player bugs it found over the
years. Most of them play the tested feature on the left and a plain version of
the same sound on the right, so a correct player gives matching sides (or
silence for the "should stay quiet" tests). libxmp mirrors them in
`test-dev/openmpt`.

`packages/formats/scripts/reference-check.ts` plays every module with our
replayer and with libopenmpt (through ffmpeg), and scores the match as the mean
cosine similarity of per-frame log spectra: 1 is the same sound, and a module
passes at 0.9. XM files are labelled as "FastTracker v2.00" first so libopenmpt
uses its FT2 rules. As a control, each render is also scored against the
previous module's reference: unrelated sounds average about 0.5, and 4 of 83
such pairs in the XM set reach 0.9 (0 of 21 for MOD), so the metric is not
blind, but a pass is evidence rather than proof.

| Set | vs libopenmpt | Left vs right (our own output) | Either |
| --- | ---: | ---: | ---: |
| XM, 84 modules | 78 | 59 | 82 |
| MOD, 22 modules | 17 | 22 | 22 |

The CI job fails if XM drops below 76 matches against libopenmpt or MOD below 22
on the left-vs-right check.

Known differences, all on purpose or under review:

- **XM**: `SampleChange.xm` and `PanMemory`-style cases follow the code of
  [ft2-clone](https://github.com/8bitbubsy/ft2-clone) (an exact port of FT2's
  replayer) where it disagrees with libopenmpt. `FineVol-LinkMem.xm`,
  `Porta-LinkMem.xm` and `Porta-LinkMem_old.xm` score low against libopenmpt
  but give identical left and right sides. `PatternDelays.xm` and
  `FT2PanLaw.xm` are just under the mark on both checks and are open.
- **MOD**: the MOD replayer is a port of the ProTracker 2 replay routine and
  Paula, checked against [pt2-clone](https://github.com/8bitbubsy/pt2-clone).
  libopenmpt is not ProTracker-exact, so the left-vs-right check (ProTracker's
  side against ours) is the meaningful one for MOD; it passes 22 of 22. The four
  modules that score under 0.9 against libopenmpt are sample-swap, pattern jump
  and portamento-target quirks where the two players differ.

On top of this, `ft2.test.ts` (10 tests) and `pt2.test.ts` (7 tests) pin down
individual FT2 and ProTracker quirks with exact numbers (arpeggio order, Rxy
tick counting, glissando, sample swap at loop end, 9xx offset doubling, EFx
invert loop, E8x Karplus-Strong and more), so they are checked in every CI run
without network access.

S3M and IT files are loaded into the XM-shaped song model and play with simpler
rules. Their loaders are unit tested, including the IT 2.14/2.15 sample
decompressor, but their playback is **not** compared with Scream Tracker or
Impulse Tracker.

## Browser smoke test

`scripts/smoke.mjs` serves the production build and opens it in headless
Chromium at 1440×900, 1280×720, 820×1180 (tablet), 390×844 (phone),
844×390 (phone landscape) and 320×568 (small phone). At each size it checks
that:

- the page loads with no JavaScript errors and no console errors,
- nothing makes the page scroll sideways,
- Play starts the AudioWorklet and keeps playing, and Stop stops it,
- the Help dialog opens.

It also opens the replayer page and plays its demo. Screenshots of every size
are kept as a CI artifact. It is a smoke test: it shows the app starts and its
main loop works at each size, not that every control does the right thing.

### iPhone and iPad

`scripts/smoke-ios.mjs` opens the build in Playwright's WebKit, the engine of
every iOS browser, emulating an iPhone 15, an iPhone SE and an iPad Mini (touch,
screen size, user agent). It checks that:

- no file input carries an `accept` filter, since iOS turns that into file types
  it has none of for tracker formats and greys the files out in the picker,
- Load opens the file picker and a picked `.mod` opens, and any other file
  explains itself in a dialog,
- the sample importer takes a picked file,
- a tap on Play starts the AudioWorklet and the song,
- Save XM starts a download,
- the song library is in IndexedDB,
- the replayer page loads a picked module and plays it.

Playwright's WebKit is a Linux build, not iOS. It cannot show the real iOS file
picker, the ring/silent switch or the iOS audio session, so those stay checked by
hand on a real device: the files must be selectable in the picker, sound must play
with the silent switch on (Safari 17 and later), and Save must offer the share
sheet or Save to Files.

## Feature coverage

✅ automated check in CI · ◐ partly, see notes · ✋ checked by hand during development only · ✗ not verified

| Feature | Unit tests | Reference / browser | Notes |
| --- | :---: | :---: | --- |
| XM playback (FT2 rules) | ✅ | ✅ libopenmpt | 78 of 84 OpenMPT tests, plus `xm.test.ts`, `ft2.test.ts` |
| MOD playback (ProTracker 2 rules, Paula, A500/LED filter) | ✅ | ✅ libopenmpt | 22 of 22 side-by-side, plus `mod.test.ts`, `pt2.test.ts`, `render.test.ts` |
| S3M / IT playback | ✅ | ✗ | Loaders and every effect of the shared playback path tested (`player-compat.test.ts`); not compared with ST3/IT |
| Effects | ✅ | ✅ libopenmpt | One test per effect and volume column command on each playback path, plus the OpenMPT suite and the FT2/PT2 quirk tests |
| Envelopes, fadeout, auto-vibrato | ✅ | ✅ libopenmpt | `xm.test.ts`, `ft2.test.ts`, `preview.test.ts`, OpenMPT envelope tests |
| Resamplers and stereo separation | ✅ | – | `render.test.ts` (none, linear, cubic, sinc, Amiga) |
| Load MOD, XM, S3M, IT, MTM, 669, OKT | ✅ | ✅ | One test file per format with built test modules, effect conversions in `effect-tables.test.ts`; every format opened through the file picker in `files.spec.ts` |
| Containers: ZIP, gzip, MMCMP, PowerPacker, UMX | ✅ | ◐ | `unpack.test.ts`, inflate checked against zlib, damaged archives; a zipped MOD in `files.spec.ts` |
| Save XM, MOD, XI, 8SVX, XP, XT | ✅ | ✅ | Round trips: save, load back, compare; in the browser, XM after editing and MOD after loading |
| Sample import (WAV, AIFF, 8SVX, XI, PAT, raw) | ✅ | – | `sample-import.test.ts`; FLAC/MP3/OGG import is left to the browser and not tested |
| Export WAV | ✅ | ✅ | 16-bit, 24-bit and float read back; in the browser the float export equals the Node render of the same song |
| Export FLAC | ✅ | – | Own encoder, bit-exact round trip of 16 and 24 bit |
| Export MP3 | ◐ | – | Frame headers, ID3 and rate cap checked; audio quality judged by ear only |
| Export video | ◐ | ✅ | `video/frames.test.ts` (frame audio equals the audio export, order list, scopes), `video/draw.test.ts` (layout fits 1 to 32 channels at every size), the worker and the real-time recorder with stand-ins for WebCodecs and MediaRecorder; smoke test checks the file container; picture judged by eye |
| Pattern editing, blocks, transpose, interpolate | ✅ | ✅ | `edit.test.ts`, `entry.test.ts`; typing and blocks with a real keyboard in `editing.spec.ts` |
| Undo / redo, song settings | ✅ | ✅ | `song-editor.test.ts`, `editing.spec.ts` |
| Sample editor | ✅ | ✗ | The operations (`sample-edit.test.ts`) and the editor itself: selection, clipboard, every tool, loop markers, Quick Draw, zoom (`sample-editor.test.ts`); on real touch screens only by hand |
| Instrument editor, envelope drawing | ✅ | ✗ | Presets, adding, dragging and deleting envelope points, sustain and loop points, keymap (`instrument-editor.test.ts`) |
| Song stats and optimize (cleanup, half rate, 8-bit, play time) | ✅ | ✅ | `cleanup.test.ts`, `stats.test.ts`, `render.test.ts`, `song-stats.test.ts`; the smoke test opens Stats and optimizes |
| Keyboard layout and octave keys | ✅ | – | `keyboard.test.ts` |
| Touch keypad entry | ✅ | ◐ | `entry-pad.test.ts`; phone layout in the smoke test |
| Responsive layout | – | ✅ | Six sizes in the smoke test, Chromium only |
| Autosave and song library (IndexedDB) | ✅ | ✅ | `db.test.ts` against fake-indexeddb: upgrades, a blocking tab, the demo song, versions kept; the iOS smoke test checks the real IndexedDB, `files.spec.ts` a reload |
| Share links | ✅ | ✅ | `share.test.ts`; a link opened in a second browser in `files.spec.ts` |
| Jam (live editing together) | ✅ | ◐ | Sync logic tested with simulated peers, including conflicting edits and message reordering; invite codes, message splitting and back pressure over a fake WebRTC connection, tab jams over BroadcastChannel; hosting, joining and transfers on the page itself (`main-jam.test.ts`); two browsers on one machine over real WebRTC in `jam.spec.ts`. Across networks and NAT it is not tested |
| Replayer for demos and intros | ✅ | ✅ | API, worklet and core tested against a fake AudioContext; the page plays its demo in the smoke test |
| MIDI input | ✅ | ✗ | Note and velocity mapping, and the page playing and recording from MIDI inputs, including devices plugged in later (`main-setup.test.ts`); no real MIDI device |
| Offline use and updates (service worker) | ✅ | ✅ | `pwa.test.ts` covers what Setup offers for installing, registering, the update and offline hooks, the hourly update check and files opened with the installed app, against a stand-in service worker container; the smoke test reloads offline, fetches every cached file, opens the manual and the replayer offline, and switches to a new service worker through the update bar. Installing itself and opening files with the installed app are not tested |
| Help and manual | ✅ | ◐ | Every effect has a help entry, links and anchors resolve |

## Not verified

To be clear about the limits:

- **Browsers.** Automated checks run in Chromium, Firefox and WebKit, all
  headless on Linux. Real Safari on macOS and iOS is not tested automatically;
  Playwright's WebKit is close, but not the same browser, and headless Firefox
  plays no sound in CI, so its real-time playback is unchecked.
- **Real phones and tablets.** The phone sizes are emulated. Touch gestures,
  the on-screen keyboard and audio latency on real devices have not been
  checked systematically.
- **MIDI hardware.** Only the mapping from MIDI messages to notes is tested,
  never a real keyboard or controller.
- **Jam across networks.** Two browsers on one machine jam over real WebRTC
  in CI. A connection between two machines, especially behind NAT (only a
  public STUN server is used, no TURN relay), has not been tested.
- **Long sessions.** Memory use and timing drift over hours of playback or
  editing are not measured.
- **Exact sound.** Matching libopenmpt and ProTracker within the score above
  means the same notes, effects and timing; it does not mean bit-identical
  output. Resampling and ramping differ by design.
- **S3M and IT playback** against their original trackers, as said above.
