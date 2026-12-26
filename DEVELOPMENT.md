# Alden — Development Guide

This is the one document to read before changing anything. It explains how the
project is laid out, how the app works at runtime, and the rules that keep
changes from breaking things that already work.

---

## 1. Quick start

```bash
npm ci            # once
npm test          # builds www/ from src/, then runs the test suite
```

Open `www/index.html` in a desktop browser to use the web build. On a desktop
the page shows a simulated phone home screen (widget + overlay) next to the
full app, which is the fastest way to work on UI.

Android (needs JDK 21 and the Android SDK; `ANDROID_HOME` must point at it):

```bash
npm run build:apk   # build → cap sync → gradle assembleDebug
```

### Release (Google Play)

`npm run build:release` makes `android/app/build/outputs/bundle/release/app-release.aab`,
signed with the upload key named in `android/keystore.properties` (`storeFile`,
`storePassword`, `keyAlias`, `keyPassword`; path relative to `android/`). Neither
that file nor the `.jks` is ever committed. Every upload needs a higher version in
`package.json`. Texts, pictures and form answers for the listing: `store/`.
A debug APK can't be installed over the Play version, or the other way round.

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`. CI can
build the same APK on demand: Actions → "Build Alden Android APK" → Run.

---

## 2. Repository layout

```
src/                     ← ALL web source lives here. Edit these files.
  index.html             page skeleton + build directives
  styles/NN-*.css        CSS, joined in file-name order
  markup/*.html          large HTML blocks (modals, popovers, app shell)
  js/NN-*.js             JavaScript, joined in file-name order
  tailwind.css           Tailwind entry (@tailwind directives)
  assets/                copied to www/ unchanged (icons)
scripts/build.mjs        joins src/ into www/index.html and compiles Tailwind
www/                     GENERATED. Never edit; not committed.
tests/                   node:test suites (run the built page inside Node's vm)
  harness.js, fakes.js   loadApp(), fake Capacitor / IndexedDB / storage
  app.test.js            legacy checks (many are source-text checks)
  *.test.js              one file per area: storage, restore, widget, boot,
                         parser, escaping, sheets, back-saves
android/                 Capacitor Android project + native Java code
  app/src/main/java/com/alden/app/   widget, overlay, plugins (see §5)
.github/workflows/       test.yml runs on every push; build-apk.yml on demand
```

### How the build works

`scripts/build.mjs` produces ONE `www/index.html` with one inline `<style>` and
one inline `<script>`. Tailwind is compiled at build time (`tailwindcss` CLI,
config in `tailwind.config.js`, which scans `src/`) and inlined as
`<style id="tailwind">`; there is no runtime CDN. That's on purpose: every function is global, and the
HTML calls them directly with `onclick="..."` attributes. Splitting the source
into files is for humans; the browser still sees one script.

Consequences you must respect:

* **The `NN-` prefix is the load order.** Function *declarations* are hoisted,
  so any file may call a function from any other file *inside a function body*.
  But top-level statements run in order, and a top-level `let`/`const` can't be
  read before its file has run. That's why `let db = loadDB();` sits at the end
  of `02-storage.js`, after the storage variables it uses. Boot code
  (`31-boot.js`) must stay in the last file.
* **Names are global.** Two files declaring the same function name means the
  later one silently wins. Search before adding a function name
  (`grep -rn "function myName" src/js`).
* New markup files must be referenced with `<!-- @include markup/x.html -->` in
  `src/index.html`; the build fails if a markup file is unused.

---

## 3. Runtime model

### Data

There is a single in-memory object, `db`:

```js
db = {
  settings: { ...see defaultData() in 01-core.js },
  entries:  [ Entry, ... ]          // newest first is NOT guaranteed; always sort
}
```

`Entry` fields (see `makeDemoEntry()` for defaults):

| field | meaning |
|---|---|
| `id` | unique string. New ids come from `nextEntryId(prefix)`. Never reuse. |
| `type` | `'log'`, `'notes'` or `'todo'` |
| `text` | raw text, may contain `#hashtags` and (notes) `**bold**`/`*italic*` |
| `timestamp` | ISO string. For future entries, when it is due or happens. |
| `hasTime` | false = all-day / date only. Stored as 9:00 local time; calendars give midnight UTC (`calendarStart()`), and copies saved that way before 17.15 are put right on load and restore (`fixOldAllDay()`) |
| `isDated` | false = undated to-do (pinned list) |
| `isFuture` | still to come: a to-do that is due later, or an event (a `log` with a date ahead). Never on notes |
| `madeTodo` | a calendar event the person turned into a to-do: `eventsToLogs()` leaves it alone |
| `archived`, `completedAt` | completed to-dos |
| `hiddenFromTodoArchive` | completed and archived off the Done section |
| `dismissedParse` | words the user tapped to keep as plain text |
| `repeat*`, `durationMinutes`, `reminderTimes`, `notify` | scheduling |
| `remindBefore` | minutes the alert comes before the entry's time ("remind me 30 minutes before …"), or null |
| `photo` | `null`, a `data:` URL, or `idb:<key>` (see storage) |
| `gcal*`, `fromCalendar` | link to a device calendar event — must be preserved |

### Events are logs with a date to come

There is no event type. "Dentist Tuesday 2pm" and everything pulled from the
calendar is a `log` with `isFuture`: a hollow dot, no checkbox. When its time
passes, `settleDueTodos()` clears `isFuture` and it is an ordinary log, never
overdue. What the parser takes for an event is decided by `looksLikeEvent()`
(`12-parser.js`); anything it isn't sure of stays a to-do, and so does anything
that repeats. All-day calendar events (holidays, birthdays) have no row of their
own: `isBesideDate()` puts them next to the date, and a tap opens them as rows.
The widget does the same from its stored rows (`AldenWidgetProvider.byDay`).

### The change cycle

Every user action follows the same three steps:

1. mutate `db` (or `state` for pure UI state),
2. `saveDB()` — persists and pushes data to the Android widget/notifications,
3. `renderAll()` (or the narrower `renderRailFeed()` / `renderTodos()`).

`state` (in `01-core.js`) holds UI-only state: open composers, the current
tab, picker positions, etc. It is never saved.

### The parser (`12-parser.js`)

Over-parsing is worse than under-parsing: a missed date costs one tap, a wrong
one silently rewrites the entry. So:

- `proseRangesIn` runs first and hides words that only look like a schedule
  ("sat with Mum", "paid 12.50", "the morning was rough", "Christmas presents")
  with the same placeholder as words the user tapped to dismiss.
- A new rule needs a clear cue (a bare "at 5" counts only at the end of a phrase,
  and only in a plan or something done), and **two** tests in
  `tests/over-parsing.test.js`: what it reads, and look-alikes it leaves alone.
- Notes are never parsed.

### Storage (`02-storage.js`)

* `localStorage['alden_mvp_v15']` holds `db` as JSON.
* Photos larger than 4 KB are moved to IndexedDB (`alden_photos_v1`). In
  `localStorage` the entry stores `photo: "idb:<entryId>"`; in memory the
  entry holds the real `data:` URL after `idbHydratePhotos()` has run.
  A photo is only replaced by an `idb:` reference *after* IndexedDB confirms the
  write, so a crash can never leave a reference to a photo that was not saved.
* `loadDB()` never discards data it can't read: an unreadable value is copied
  to a `alden_recovery_<time>` key and saving is blocked until the copy exists.
  See §6 rule 3.

**Backup folder** (`23-backup-restore.js`, `AldenStoragePlugin`). The user
picks a folder once; it survives uninstalling the app. Layout:
`_alden_backup.json` (format 14; photos are `file:photos/<name>` references),
`photos/<entry-id>.jpg`, and one `YYYY-MM-DD.md` per day. Photos are written
before the JSON and only when changed (index in
`localStorage['alden_backup_photos_v1']`). Every `saveDB()` marks a backup
pending; the main app writes it ~20 s later or when it goes to the
background. Automatic backups never open a folder picker; if access is lost,
Settings says so. Restore reads format 13 (photos inline) and 14, and a
backup that lacks a photo never removes the one on the phone.

**Google's backup** (same file; off until turned on). Alden writes one file,
`files/google-backup/alden.json` (format 14, photos only as names); Android puts
it in the person's own Google backup about once a day, only when it can be
encrypted with the screen lock (`res/xml/data_extraction_rules.xml`,
`xml-v28/backup_rules.xml`). Nothing else goes to Google. Installed again on a new
phone, the intro offers the copy. "Start fresh" sets `settings.googleCopyWaiting`:
then nothing overwrites the copy until it is brought back or removed in Settings.
Turning it off writes `{}`, so Google's copy is emptied too.

**Two WebViews share this storage on Android:** the main app
(`MainActivity`) and the widget overlay (`QuickCaptureActivity`) each run a
full copy of the page. Whenever a page becomes visible again it must re-read
`db` from storage (`31-boot.js`, `visibilitychange`) before writing, or it
will overwrite what the other copy saved.

### Boot (`31-boot.js`)

On Android the page starts hidden (`html.alden-booting`, set by a script in
`<head>`) so the overlay never flashes the full app. Boot first applies widget
check-offs, then asks native for the pending launch:

* overlay launch → `state.isOverlayOnly = true`, hydrate photos, open the
  composer. The app is **not** rendered (it's never visible there and costs
  ~0.5 s on a slow phone).
* app launch → `bootFullApp()` (tabs, `renderAll`, widget/calendar sync).

The page is revealed when that's done, or after 1.5 s as a safety net.

### Leaving an editor (`16-composer.js`)

Every text editor calls `rememberEditorStart(scope)` when it opens. Back,
swipe-back and tap-outside call `leaveEditor(scope)` (scopes: `overlay`,
`notesfs`, `rowedit`, `inline`), which saves if there is new or changed text
and otherwise just closes. Only the Cancel button discards.

### Rendering

`renderAll()` redraws only what is visible: the timeline always; the To-Do
list and Settings only on their tab (`setAppTab()` redraws them on opening,
and `updateTodoTabCount()` keeps the tab badge current); the simulated widget
only in the desktop preview.

The timeline is **windowed** (`27-render-feeds.js`): it draws the future
zone, today, and at least the last 21 days / 60 entries. A
`#rail-load-more` marker at the bottom makes `onRailScroll()` append the next
30 days (`loadMoreRailDays()`), without redrawing what is above. Go to date
always includes the target day. Search and tag filters draw all matches.
With ~2,000 entries a full redraw went from ~550 ms to ~60 ms (4x CPU
slowdown). Anything that looks up a row in the page must cope with that row
not being drawn.

All UI is built as HTML strings and assigned with `innerHTML`. Any value that
did not come from a constant **must** go through `escapeHTML()` (text) or
`jsArg()` (a value placed inside an inline `onclick="fn('...')"`). Entry text,
ids from backups and calendar titles are all user-controlled.

### Styling

Tailwind utility classes (compiled at build time) plus custom CSS in
`src/styles`; shared components are in `07-components.css`. All colours come from CSS variables
(`--ql-accent`, `--background`, `--card`, `--foreground`,
`--muted-foreground`, …) set by `applyTheme()` / `applyColorMode()`. Never
hard-code a colour in a component: use a variable so light/dark mode and
accent themes keep working.

Safe areas: Android injects `--alden-safe-top`, `--alden-safe-bottom` and
`--alden-kb-bottom` (keyboard height) in px. Any full-screen surface must pad
its header with `var(--alden-safe-top)` and its bottom bar with
`max(var(--alden-kb-bottom), var(--alden-safe-bottom))`.

Full-screen sheets that hold a text field (notes editor, auto-tag rules) are
listed in `KEYBOARD_SHEETS` (`15-notes-editor.js`). `syncSheetViewport()` pins
them to the visual viewport, so the header stays below the status bar and the
format bar stays on top of the keyboard, and locks page scroll while open.
Add any new sheet of that kind to the list.

---

## 4. Source map (`src/js`)

| file | what lives there |
|---|---|
| 01-core | constants, themes, date formatting, demo data, `db`, `state` |
| 02-storage | `loadDB`, `saveDB`, IndexedDB photo store, native notification sync |
| 03-native-calendar | Android calendar sync (RRULE build, push/pull events) |
| 04-native-bridge | widget data sync, widget toggles, Android back button, widget launches |
| 05-autotag | auto-tag rules |
| 06-settings | settings save, toast, haptics |
| 07-theme-lock | themes, font size, dark mode, 12/24h, biometric lock |
| 08-widget-preview | the simulated widget on desktop |
| 09-popovers | `closeAllFloatingPopovers` |
| 10-time-drum | When sheet (tap the date pill), scroll drum, Settings times (tap or hold; the drum opens below the button) |
| 11-repeat-section | Repeat section of the When sheet, `describeRepeat()` |
| 12-parser | `parseEntry()` natural-language parser |
| 13-gcal-link | Google Calendar links |
| 14/15-notes | notes formatting helpers and the full-screen notes editor |
| 16-composer | overlay + inline composers, save |
| 17-voice | dictation |
| 18-notifications-recurring | in-app notification banner, `advanceRecurringDate` |
| 19-gestures-lightbox | `attachSwipe` (swipe right = complete, left = delete, with a lane that shows the action before release), photo lightbox |
| 20-photo-markup | photo markup editor |
| 21-inline-edit | double-tap inline editing |
| 22-navigation | tabs, scrolling to today |
| 23-backup-restore | backup / restore |
| 24-export | export + clear data |
| 25-render-rows | row rendering, `escapeHTML`, `jsArg`, hashtags |
| 26-goto-date | full-screen calendar, year drum |
| 26-search | search in words: `readSearch(raw, entries)` gives the lists their test, the tints and the line below the field. Falls back to the plain search when it understands nothing, or would find nothing where the plain one does |
| 27-render-feeds | `renderRailFeed`, `renderTodos`, `renderAll` |
| 28-story-facts | Alden's cards: finds what to say, when a card is due, `db.settings.story` |
| 29-story-draw | draws the cards and Alden (cat / puppy) as SVG |
| 30-story | the Alden button, the card screen, sharing, hold + to speak |
| 30-saved-card | the card after saving in Auto: `showSavedCard()`, one tap reads the words again as another type (`savedAs`). A type picked by hand gets the ordinary toast |
| 30-welcome | Alden's intro (`maybeWelcome`: new, empty installs only; `settings.welcomeDone`) and tips (`ALDEN_TIPS`: one per opening, each once; `settings.tipsSeen`) |
| 31-boot | startup; must stay last |

---

## 5. Android

| Java class | role |
|---|---|
| `MainActivity` | the app. Forwards Back to JS as `alden-app-back`; injects safe-area CSS vars |
| `QuickCaptureActivity` | transparent overlay launched by the widget; its own WebView. Back → `alden-overlay-back` |
| `WidgetActionActivity` | invisible trampoline (`Theme.NoDisplay`) for widget taps: tap = show in full, double-tap = edit in the overlay, tap the circle = complete / undo |
| `AldenWidgetProvider` / `AldenWidgetService` | the home-screen widget (RemoteViews list) |
| `DictationActivity`, `ListeningBubble` | the listening bubble: speech to text that waits through pauses |
| `AldenWidgetPlugin` | JS ↔ native: widget data, pending launches/toggles, keyboard, biometrics, notifications, dictation, camera |
| `AldenCalendarPlugin` | device calendar read/write |
| `AldenStoragePlugin` | folder backup/restore via the Storage Access Framework |
| `Reminders` | the reminder list on the phone: storing it, the alarm, showing, Done, Snooze |
| `AldenNotificationReceiver` | wakes `Reminders`: alarm, notification buttons, phone restart, app update |

The widget never reads `localStorage`. JS pushes a ready-to-draw list with
`syncWidgetData` on every `saveDB()`. Widget actions that change data (checking
off a to-do) are queued in SharedPreferences as `{id, done, ts}` and applied by
`consumeNativeWidgetToggles()` the next time a page is visible. Applying a tap
is idempotent: `done` is the target state, and `ts` pins which occurrence of a
repeating to-do was tapped, so a replayed tap can't complete it twice.
The headings in that list go stale (the app may not be opened for days), so the
widget regroups the rows by the current date each time it draws
(`AldenWidgetProvider.byDay`), and draws again after midnight, a clock or time
zone change, and an app update.

A row ticked off in the widget stays for `DONE_LINGER_MS`, ticked and struck
through (`doneAt`), then `scheduleDonePurge` drops it; a second tap on the
circle in that time takes the check-off out of the queue. The row then becomes a
"Completed" log (`finishDone`, id `completed:<todo id>`), as the app will write it.

### Calendar

Alden reads and writes the phone's copy of the calendar; Google syncs that copy
with its servers in its own time. `AldenCalendarPlugin` asks it to sync now
(`syncAccounts`) and tells the page when the copy changes
(`alden-calendar-changed`). All calendar work goes through `calendarTurn`, one
at a time.

- `refreshCalendar` (open, resume, change) sends what is unsent (`sendUnsent`,
  compares with `gcalSent`), then pulls.
- **Alden's own events**: moved or renamed in the calendar, the to-do follows;
  deleted there, the to-do stays and is not sent again (`gcalOff`).
- **Events that came from the calendar** (`fromCalendar`): completing or removing
  them never touches the calendar. A changed time or title is sent only for a
  single event of the person's own; for a series or an invitation it is kept in
  Alden (`keptLocal`), because writing it would change it for every day or guest.
- The last check, or why it failed, is shown in Settings (`noteCalendarStatus`).

`QuickCaptureActivity.onCreate` takes the launch extras before
`super.onCreate`, and Capacitor's `BridgeActivity` then calls
`onNewIntent(getIntent())` itself. An intent without `alden_action` therefore
means "already handled". Never give it a default action: that turned every
widget edit into a blank composer.

### Reminders

`upcomingReminders()` (`02-storage.js`) lists every alert to come, repeats
included (next 30 occurrences, so they keep coming while Alden is closed), and
`saveDB` hands the list to `Reminders.store`. It is kept on the phone, and **one**
alarm is set for the soonest item. When it goes off, or the phone restarts, or
the app is updated, `Reminders.run` shows what is due (missed ones up to
`LATE_MS` old) and sets the next alarm.

- **Done** is queued like a widget check-off, with the occurrence's `ts`, and
  applied by `consumeNativeWidgetToggles`. **Snooze** adds a `snoozed` item, kept
  across syncs until the to-do is finished, muted or moved (`live` says which).
- Android shows a notification's own buttons only when it is unfolded, so the
  folded view (`layout/reminder.xml`) has Done and Snooze as well.
- Alarms are exact only when the person allows it (`SCHEDULE_EXACT_ALARM`, off by
  default from Android 14); otherwise they may come some minutes late. The tip
  `exact` and Settings > Phone check open that page. Not `USE_EXACT_ALARM`: Google
  Play keeps it for alarm, timer and calendar apps.
- Android 13+ shows nothing until the person allows notifications.
  `checkNotificationPermission` asks the first time there is an alert to set.
  Once Android no longer asks, a message and a line in Settings offer **Turn on**,
  which opens the phone's settings page (`turnOnNotifications`).

**Settings > Reminders & Sync > Phone check** (`phoneStatus`) shows the installed
version, permissions, the next and last reminder, and why the listening bubble
was not used. Ask for a screenshot of it first when something fails on a phone.

`isFuture` is stored, so it has to be ended: `settleDueTodos` does it on every
load and every 10 s while open, `markDue` does it in the widget when the
reminder goes off. A to-do is overdue as soon as its time has passed.

Native → JS events: `alden-reminder-done`, `alden-widget-launch` (detail: `action`, `mode`,
`entryId`, `transcript`, `overlayOnly`), `alden-app-back`,
`alden-overlay-back`.

---

## 6. Rules for every change

These exist because past changes repeatedly fixed one thing and broke another.

1. **One concern per commit.** A commit message says what changed and why. If
   you're fixing three bugs, that's three commits.
2. **Every bug fix comes with a test** in `tests/` that fails before the fix
   (check by running it against the old code). Prefer behaviour tests through
   `tests/harness.js` over checks on source text. Run `npm test` before every commit; CI runs it on every
   push.
3. **Storage code never fails silently.** No empty `catch {}` around anything
   that reads or writes `db`. If data can't be read, keep the raw copy and tell
   the user. Never fall back to defaults and then save over the original.
4. **Never drop fields you don't know about.** When normalising an entry
   (restore, migration, calendar sync), start from `{...original}` and override.
5. **Escape everything rendered** (`escapeHTML`, `jsArg`); see §3.
6. **Back = save.** Leaving any text editor by Back, by swiping or by tapping
   outside saves the text via `leaveEditor()`. Only the Cancel button throws
   text away.
7. **Use the design tokens** (§3 Styling, §7). No new one-off button styles.
8. **Don't edit `www/`.** Edit `src/` and run `npm run build`.
9. When Java changes, confirm it compiles:
   `cd android && ./gradlew compileDebugJavaWithJavac --no-daemon -q`
   (needs `android/local.properties` with `sdk.dir=...`, git-ignored).

---

## 7. Design system

* Colour comes only from the theme variables.
* `ql-card-radius` / `ql-pill-radius` follow the Soft/Sharp corners setting.
* Actions in full-screen editors (notes, photo markup, auto-tag rules) use the
  shared header bar `.ql-sheet-header` with `.ql-btn-quiet` (Cancel) and
  `.ql-btn-primary` (Save/Done) so every editor looks the same.
* Toasts (`.ql-toast`) are theme cards with a short accent rail and node, like
  the timeline. Call `showToast(msg, onUndo, {duration})`.
* Buttons use the **Track** style (`07-components.css`): a capsule carrying a
  node, like the timeline rail.
  * `.ql-btn` + `.ql-btn-primary` (main action), `.ql-btn-quiet` (Cancel,
    secondary), `.ql-btn-soft` (accent secondary), `.ql-btn-danger`;
    `.ql-btn-sm` for compact rows. Put an icon in `<span class="ql-btn-icon">`
    to replace the node.
  * `.ql-btn-hold` for destructive actions: wire it with `holdToConfirm()` /
    `holdToConfirmClick()` and follow up with an Undo toast.
  * `.ql-icon-btn` for icon-only buttons (always give an `aria-label`).
  * `.ql-seg` for a choice group; mark the chosen option with
    `setSegActive(buttons, predicate)`, never by painting inline colours.
  * Corners follow the Soft/Sharp setting via `--ql-btn-radius`.
* Picking a date and time: tapping a composer's date pill opens the **When
  sheet** (`.ql-when`, `openWhenSheet(scope)`) below that composer, so the text
  and Save stay visible. It shows two calendar weeks (from the week-start
  setting; the weeks around the chosen day when it is further out), a Calendar
  button (any month), Morning/Afternoon/Evening/No time and an exact-time
  **scroll drum** (30-minute steps). A preset sets the time and leaves the sheet
  open; holding a preset also opens the drum at it. Tapping the pill again or
  **Done** closes the sheet; only **Clear** resets to what the text says. A
  value set from a drum must not re-render that drum (re-rendering resets its
  scroll): refresh only the labels, as `whenRefreshTimes()` does. Any new
  picker of a value should reuse `mountScrollDrum()` (swipe to scroll, tap a
  value), not a hold-and-drag control.
* Repeat is a section of the same sheet (`11-repeat-section.js`), collapsed to
  one row showing the rule until tapped; the date pill shows the rule after
  the date. It shows what the parser read from the text. The first change
  copies that into the composer and sets `composer.repeatSet`; from then on the
  sheet's choice wins (the parser still reads the text, so a typed "every
  monday" leaves the title, then applies the composer's repeat at the end).
  Editing a saved repeating entry starts with `repeatSet` true.
* Row taps (timeline and widget alike): one tap shows a cut-off row in full
  (or folds it back; a row with a photo shows the photo, which opens the
  lightbox); a second tap on the same row within a short window edits it
  (`rowTap`, `widgetRowTap`, `WidgetActionActivity.handleRowTap`). Don't use
  `ondblclick`: the first tap re-renders the list, so the second tap lands on a
  new element. Only the capture bar / + New opens a new composer.
* Photos: show them with `getEntryPhotoSrc(entry)`, never `entry.photo`
  directly — after `loadDB()` (e.g. on a widget launch) it is an `idb:`
  reference until `applyPhotoCache()` / `idbHydratePhotos()` run.
* Keyboard: `keyboardHeight()` reads the visual viewport, or on Android the
  native `--alden-kb-bottom` (sent with an `alden-insets` event). When the
  visual viewport already ends at the keyboard, `html.ql-vv-keyboard` zeroes
  `--alden-kb-bottom` so the height isn't added twice. The bottom bar is
  allowed to sit under the keyboard.
* + New and the entry editor open in the same fixed place, above the list:
  `#app-inline-composer` and `#app-rowedit-slot`. Never draw an editor inside a
  scrolling list: it can end up under the keyboard or the bottom bar. The list
  scrolls so the entry being edited (`.is-being-edited`) is right below the box,
  and `state.editScrollTop` puts it back. `fitComposerText(scope)` limits the
  text box so Save/Cancel always stay above the keyboard and the bottom bar.
* One editor at a time: opening one calls `closeOtherEditors(scope)`, which
  saves the others. A tap outside an open editor saves and closes it and does
  nothing else (`EDITOR_KEEP` in `27-render-feeds.js` lists what is not
  "outside"; add new editor popups there). `revealEntry(id)` then scrolls to
  the entry and flashes it.
* Bottom bar: Settings, the + (`.ql-fab`, turns into x while an editor is
  open; holding it runs `quickVoice()`: opens the composer, or the note editor
  in Notes, and starts dictation) and Alden's cards (`openStory()`). Today is left of the search bar in both lists
  (`app-today-btn`, `todo-today-btn`). The calendar is top right: a day summary;
  tapping a day goes there.
* Alden's cards (`28`-`30-story*.js`). `checkStory()` runs when the app opens
  or comes back: at most one card per calendar week, on a day that varies, at
  least four days apart, and only when a fact is worth it (the same subject again
  after six weeks at the earliest; a card about one entry never returns). `month` and `photo`
  share one place per month. `HEAVY_RE` and rough days keep sad entries out of memories and photos. A card stores its
  facts when it is made (`card.data`), so later edits don't change it; a card
  about an entry disappears with that entry (`storyCards()`). New kind of card = one
  `fact...()` function, one `STORY_CARDS` entry and a test in
  `tests/story.test.js`. Everything stays on the phone; sharing goes through
  `AldenWidgetPlugin.shareImage`, with names hidden by default.
* Daily mood: the panel on top of Alden's screen (`moodPanelHTML()`), stored in
  `db.settings.story.days`. It never asks: no dot, no reminder, and a missed day
  stays an empty ring. With four or more days logged, `factMood()` can sum the week up.
* Save to Alden: `ShareActivity` (the only part open to other apps) passes text, title
  and one picture to `QuickCaptureActivity` as the action `share`; `openShared()` in
  `04-native-bridge.js` makes a note tagged `#saved`, without tracking codes in links.
  Nothing is parsed from it and Alden's cards skip it. No page is ever fetched.
* The widget's button is the one place the logo follows the settings: the chosen
  character on a light tone of the accent (`aldenTones`; Alden is dark, so never
  the accent itself). `alden_widget.xml` stacks sky, ground and
  `ic_widget_cat`/`ic_widget_puppy`; `AldenWidgetProvider` colours them.
* Dictation is `DictationActivity`, not Google's dialog, which ends at the first
  short pause. It restarts the speech engine after each phrase until 5 seconds of
  silence (`SILENCE_MS`) or Done. It looks like a bubble
  that grows out of the pressed button (`voiceStartPoint`; in the widget, the
  launcher's source bounds) and shrinks back: `ListeningBubble` draws it, with
  the shapes of `29-story-draw.js` (a test compares them). Its colour and light/dark come from the
  settings, through `syncWidgetData`. Without microphone permission it falls back to
  Google's dialog.
* Fonts (Settings > Appearance): the phone's own, Nunito, Literata. To add one:
  the woff2 and its licence in `src/assets/`, `@font-face` and `data-font` rules
  in `01-base-theme.css`, the name in `APP_FONTS`, a button in `app.html`.
  Times stay monospaced; the widget uses the phone's font.
* The logo is the cat looking over the timeline, on fixed mint (except
  in the widget, above). Source: `design/alden-logo.svg`.
  Copies to keep in step: `<symbol id="alden-logo">` in `src/index.html`, the
  `ic_alden_*` drawables (foreground, logo, mono, notification), the
  `mipmap-*` PNGs and `src/assets/alden-icon.png`.
* "Add widget" shows `alden_widget_preview.xml` (Android 12+) or the PNG of the
  same name (older). Change them together with `alden_widget.xml`.
* Alden is drawn from the front only, with eyes only: no side view, mouth, nose
  or pink. Card colours are fixed (a card is a picture, the same in light and
  dark), the one exception to "colour comes from the theme". Names of moving
  parts start with `al-`; they only move inside `.al`.
* Search bar: when the whole query is a date, `searchDateKeys()` offers to jump
  there (Enter takes the first). Any other word makes it a normal search.
* Parsed words: tapping an underlined word turns its parsing off, tapping again
  turns it on (`tapParsedWord`, `composer.dismissedParse`, saved on the entry as
  `dismissedParse`). `parseEntry()` hides those words from `parseEntryText()`.
* Notes are never parsed (also when Auto decides it is a note). Dictated notes
  get spoken formatting (`applySpokenFormatting`: "next line", "bullet point",
  "full stop"...); logs and to-dos keep the words as said.
* To-Do list order: upcoming (limited by `timelineFutureCount`, "Show all" lifts
  it), today and open ones, Done (swipe left = archive, right = not done,
  Archive all), then Archived, folded. Archived = `archived` +
  `hiddenFromTodoArchive`; nothing is deleted.
* Done has no colour of its own: `palette.done` is the theme accent, in the app
  and the widget.
* Widget rows: `syncNativeWidget()` sends separators `{ isDivider, label }`
  before each day; the one with `isToday` is where the widget opens. Check boxes
  are vector drawables (`ic_widget_*`) tinted in `AldenWidgetService`.
* Completing a to-do, anywhere, goes through `noteCompletion(item, now)` first:
  it stores `doneFrom` (old date and repeat count) and links the auto
  "Completed: ..." log (`completedTodoId` / `completedLogId`).
  `undoCompletion(item)` reverses it. Used by swipe right on a "Completed:"
  log, the Done section in To-Do, and the widget. For a repeating to-do only the
  latest completion can be undone.
* Past or planned: `detectPastTense()` (verb first) and `tellsWhatHappened()` (a date
  first, any subject: "On Dec 21, plumber came"). A month and day without a year or
  tense that went by in the last 30 days is taken as past (`isJustPast()`), except for
  tasks and birthdays. Cases: `tests/tense.test.js`.
* Auto type: `classifyEntryScores()` scores log / to-do / notes and
  `classifyEntryType()` picks. Add a case to `tests/classify.test.js` before
  changing a rule.
* Motion: lists are redrawn as HTML, so wrap the redraw in `morphHeight()` /
  `morphRow()` / `whenMorph()` (`06-settings.js`, `10-time-drum.js`) to animate
  the height change. Respect `prefers-reduced-motion` (`motionOn()`).
* Holding a time button opens its drum and the same finger turns it
  (`startDrumHold`, `slideDrum`), in the When sheet and in Settings.
* "Date only" sets `composer.noTime` to the times the text has, so the parser
  drops them but still accepts one typed later.
* **Clear** in a log goes to Now, turning off any date words. In a to-do it first
  drops what was picked by hand, then (tapped again) the date words.
* "today" in a log without a time is not read as a date: it would only drop the time.
* Turning a parsed word off also drops the date, time or repeat it had set
  (`dropWhatWordSet`), except what was picked by hand (`composer.picked`).
* Buttons in the When sheet act on finger-up, and the browser's own click
  still follows (`whenGhostClick`); don't treat that click as a new tap.

---

## 8. Versioning

`package.json` `version` is the app version (semver). Bump it when you build an
APK you intend to install; the README's feature list describes the current
version. Commit messages don't carry version numbers.

The numbers went up to 17.16.0 in development and started again at 1.0.0 for
Google Play. `versionCode` adds 200001 (1.0.0 is 210001; 210000 was turned down by Play), so it never goes below a
build already installed or uploaded; don't remove that.
