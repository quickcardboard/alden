# QuickLog (Journal MVP)

A minimal, privacy-first, local-only daily logging, notes, and to-do organizer prototype (**v13**).

## Key Features
- **Widget-first capture + transparent overlay:** Resizable `4×1` to `4×4` widget with single morphing pill (`Auto`, `Log`, `Notes`, `To-Do`), voice dictation, camera/photo attach, and double-tap entry editing in the overlay.
- **Continuous vertical timeline rail:** Opens directly at the `TODAY` divider with future dated To-Dos above, pinned non-dated To-Dos below (configurable separately for Timeline and Widget via steppers), and past dated entries scrolling chronologically below.
- **Natural-language date, time & recurrence parser:** Supports colonless/24-hour/dot/spoken times (`from 2pm until 330`, `1400-1530`, `2.30pm`, `half past 3`, `midday`), date ranges (`from Jan 15 to Feb 10`), multi-day monthly/weekly rules (`10th and 19th of every month`, `every tue and thur`, `every first monday`), exclusions (`every weekday except friday`), holiday offsets, durations, hashtags, and title stripping.
- **Fast custom pickers:** Idea C hold-and-glide 2D calendar (`-1 month` left rail, `+5 months` right rail), preset-triggered GPU-smoothed time drum wheel, matching year drum in the full-screen scrollable Calendar summary view, and matching drum wheel for the morning reminder time in Settings.
- **Inline editing & full-screen Notes:** Double-tap Logs/To-Dos to edit inline with the same composer controls as `+ New`; creating or editing Notes opens a full-screen editor with formatting helpers and a keyboard visibility toggle.
- **Local-only privacy & export:** Everything lives in `localStorage` with zero accounts or servers, direct per-day local Markdown folder backup (`Back up now`), JSON/CSV/Markdown export, and optional Google Calendar links (clickable accent dates appear only for synced entries; archived future To-Dos move to today instead of being deleted).
- **Customizable themes & microanimations:** Accent color themes, custom hex picker, `Corners: Soft` / `Corners: Sharp` toggle, and spring transitions.

## Usage
Open `index.html` directly in any modern browser. No build step or backend is required.

## Tests
Requires Node.js 18+.

```bash
node tests/test_v13.js
```
