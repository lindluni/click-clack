# Click Clack ⌨️✨

A joyful, toddler-safe keyboard playground built with [Tauri 2](https://tauri.app) and Rust.

Every **letter** and **number** plays a musical note and pops a cheerful, wide-eyed friend onto the
screen: stars, hearts, flowers, clouds, balloons, suns, balls and bubbles. Every other key does
nothing at all.

## What it does

- **Giant candy letters.** Each key shows its character as a big glossy letter that bounces in.
- **Pop-up friends with faces.** Toys spring in with squash-and-stretch, blink, follow the newest
  letter with their eyes, float upward, and burst into confetti and sparkles. Tap or click a toy to
  pop it.
- **Counting.** Pressing a number spawns that many toys in a row, with a rising counting melody
  (`0` makes ten).
- **Early literacy.** Letters that start a toy's name get that toy: **B**alloon, **C**loud,
  **F**lower, **H**eart, **S**tar/**S**un. Letters and numbers can also be spoken aloud (off by default; turn it on in the grown-up corner).
- **Always sounds good.** Notes are synthesized live (celesta, marimba, glass, kalimba) on a
  pentatonic scale mapped to the physical keyboard. Low notes are on the bottom row and high notes
  on the number row, so any mashing sounds musical. Sound is panned to where each toy appears,
  with hall reverb, a soft echo and an optional dreamy chord pad underneath.
- **A living world.** A slowly shifting aurora sky, twinkling stars, drifting bokeh and rolling
  hills. Bubbles drift by when nobody is playing.
- **Mash-proof.** Effects scale down automatically during frantic mashing so the screen never turns
  into a white blur.

## Toddler lock

The app opens fullscreen and refuses to close or quit. While it is focused, **only `A–Z` and `0–9`
(including the numpad) do anything**. Every other key is swallowed at the operating-system level,
before the OS or other apps can act on it:

| Platform | How | Still works (reserved by the OS) |
|---|---|---|
| macOS | A system-wide keyboard intercept (Quartz event tap) drops all other keys, including Cmd+Space, Mission Control, Launchpad, media, brightness and Fn/globe keys. Cmd/Ctrl/Option are stripped, so Cmd+Q arrives as a plain "Q". The Dock and menu bar are hidden and app switching is disabled. | Power button, Touch ID |
| Windows | A low-level keyboard hook drops every other key, including the Windows key, Alt+Tab, Alt+F4, Ctrl+Esc and media keys. | Ctrl+Alt+Del, Win+L |
| Linux | An active keyboard grab sends every key to Click Clack, so desktop shortcuts never fire. | On Wayland, some compositor shortcuts |

**macOS needs a one-time permission.** On first launch macOS asks to allow Click Clack under
*System Settings → Privacy & Security → Accessibility*. Until it's granted, the grown-up corner
shows a button that opens that page. When you run from a terminal with `npm run dev`, grant the
permission to your terminal app instead.

**It can't trap you.** The guard only works while the app is alive and responding: the window
sends a heartbeat every second. If the app ever freezes, the keyboard is released within three
seconds. The guard also switches off whenever another window has focus.

### Grown-up corner

**Press and hold the lock button in the top-right corner for 3 seconds.** A panel opens where you
can change the volume, turn notes, background music and spoken letters on or off, or **exit**
the app. Settings are remembered.

## Development

Prerequisites: [Rust](https://rustup.rs), Node.js 26+, and the
[Tauri system dependencies](https://tauri.app/start/prerequisites/) for your OS.

```sh
npm install
npm run dev        # run the app (toddler lock ON — use the grown-up corner to exit)
CLICK_CLACK_WINDOWED=1 npm run dev   # run in a normal window with the lock off
npm test           # unit tests for key filtering and note mapping
npm run build      # build installers for the current OS
```

The frontend is plain HTML, CSS and JavaScript modules in [`src/`](src) with no build step, so you
can also open it in a browser (`python3 -m http.server -d src`) to iterate on visuals and sound.

| Path | Purpose |
|---|---|
| `src/js/scene.js` | Sky, hills, toys, letters, particles and physics |
| `src/js/draw.js` | Vector drawing of toys, faces and glossy letters |
| `src/js/audio.js` | Web Audio synth: instruments, reverb, echo, pops, sparkles, pad |
| `src/js/keymap.js` | Which keys are allowed and which note each plays |
| `src/js/parent.js` | Grown-up corner (press-and-hold, settings, exit) |
| `src-tauri/src/lib.rs` | Window setup, close/quit prevention, `quit_app` command |
| `src-tauri/src/lock.rs` | Per-OS keyboard guard (macOS event tap, Windows hook, Linux grab) and heartbeat watchdog |

## Building for macOS, Windows and Linux

Tauri apps use each platform's native webview, so installers are built on GitHub Actions runners
for each OS. The [`Build` workflow](.github/workflows/build.yml) checks every push and pull request.

## Releasing

The [`Release` workflow](.github/workflows/release.yml) builds a separate installer for each
architecture (no universal binaries) and attaches them to a **draft** GitHub release:

| Platform | Architectures | Installers |
|---|---|---|
| macOS | Apple Silicon (aarch64), Intel (x86_64) | `.dmg`, `.app` |
| Windows | x64, ARM64 | x64: `.msi`, `.exe`; ARM64: `.exe` |
| Linux | x64, ARM64 | `.deb`, `.rpm`, `.AppImage` |

1. Bump the version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`.
2. Tag and push: `git tag v1.0.1 && git push origin v1.0.1` (or run the workflow manually with a tag).
3. Review the draft release on GitHub and publish it.

The workflow fails early if the tag doesn't match the app version. The Linux ARM64 build uses a
native ARM runner, which is free for public repositories but billed for private ones. Builds are
unsigned; add Apple and Windows signing secrets before distributing widely.

## Credits

The [Fredoka](https://github.com/hafontia/Fredoka-One) typeface is used under the SIL Open Font
License ([`src/fonts/OFL.txt`](src/fonts/OFL.txt)). Static Medium and Bold instances were generated
from the variable font with overlaps removed.
