# Alden

A minimal, privacy-first, local-only personal organizer (daily logs, notes, and to-dos) packaged for web and Android via Capacitor.

**Developers: read [DEVELOPMENT.md](DEVELOPMENT.md) first.** The source is in `src/`; `www/` is generated.

## Key Features
- **Widget-first capture + transparent overlay:** Resizable `4×1` to `4×4` widget with open-app shortcut, single morphing pill (`Auto`, `Log`, `Notes`, `To-Do`), scrollable **Today & Yesterday** feed with dated separators, voice dictation, camera/photo attach, and keyboard-safe overlay editing.
- **Continuous vertical timeline & To-Do view:** Both Timeline and To-Do default to the `TODAY` divider (scroll up for Upcoming), include search + `Today` jump bar, support **Auto-roll missed to-dos to today** with soft overdue highlight, and list finished to-dos under **Done** at the bottom (swipe or **Archive all** to put them away; nothing is deleted).
- **Natural-language date, time & recurrence parser:** Supports colonless/24-hour/dot/spoken times (`from 2pm until 330`, `1400-1530`, `2.30pm`, `half past 3`, `midday`), date ranges, multi-day monthly/weekly rules (`10th and 19th of every month`, `every tue and thur`, `every first monday`), exclusions, holiday offsets, durations, hashtags, and title stripping.
- **Fast custom pickers:** Idea C hold-and-glide 2D calendar (`-1 month` / `+5 months`), preset-triggered GPU-smoothed time drum wheel, 9:00 AM-anchored drag morning reminder picker in Settings, and year drum in the full-screen scrollable Calendar summary view.
- **Inline editing & full-screen Notes:** Double-tap Logs/To-Dos to edit inline with the same composer controls as `+ New`; creating or editing Notes opens a full-screen editor with formatting helpers and a keyboard visibility toggle.
- **Local-only privacy, backup & restore:** Everything stays on-device with zero accounts or servers, direct per-day local Markdown folder backup (`Back up now` + `_alden_backup.json`), **`Restore backup`** (folder or `.json`/`.md` files, backward-compatible with legacy QuickLog backups), JSON/CSV/Markdown export, and optional Google Calendar links (clickable accent dates appear only for synced entries).
- **Alden's cards:** The bottom-right button opens a playful, shareable card made on the phone from your own entries (who came up, busiest day, streaks, comebacks, best ideas, a mood check-in), at most one a week, plus three earlier ones. Alden is a cat or a puppy (Settings, Appearance). Hold **+** to speak an entry.
- **Customizable themes & gestures:** Accent themes, custom hex picker, `Corners: Soft` / `Corners: Sharp` toggle, pinned To-Do steppers (no free typing), and swipe gesture toggle + instructions in Settings.

## Web Usage
Run `npm run build`, then open `www/index.html` in any modern browser.

## Tests
```bash
npm test
```

## Android APK (Capacitor + GitHub Actions)
The APK build workflow (`.github/workflows/build-apk.yml`) runs **on demand only** (`workflow_dispatch`). Trigger it manually from the **Actions** tab (or `gh workflow run build-apk.yml`) whenever you want a fresh **`alden-debug-apk`** artifact.

To build locally (requires Node 22, Java 21, and the Android SDK with `ANDROID_HOME` set):
```bash
npm install
npm run build:apk
```
Output: `android/app/build/outputs/apk/debug/app-debug.apk`.
