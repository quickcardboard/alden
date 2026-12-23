    const STORAGE_KEY = 'alden_mvp_v15';
    let _entrySeq = 0;
    function nextEntryId(prefix = 'id') { _entrySeq = (_entrySeq + 1) % 100000; return `${prefix}_${Date.now()}_${_entrySeq}`; }
    const TAB_ORDER = ['timeline', 'log', 'notes', 'todos', 'export'];
    const MODES = ['auto', 'log', 'notes', 'todo'];
    const MODE_LABELS = { auto: 'Auto', log: 'Log', notes: 'Notes', todo: 'To-Do' };
    const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const DAY_RRULE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

    const THEMES = [
      { id: 'sage',       name: 'Sage',       accent: '#4d7c6f', palette: { log: '#2c7a6b', notes: '#5b5fc7', todo: '#d47a2a', done: '#4d7c6f' } },
      { id: 'cobalt',     name: 'Cobalt',     accent: '#3b6fd4', palette: { log: '#2e64c8', notes: '#9b4dca', todo: '#d97724', done: '#3b6fd4' } },
      { id: 'terracotta', name: 'Terracotta', accent: '#b85d43', palette: { log: '#b85d43', notes: '#3d7ab8', todo: '#c99728', done: '#b85d43' } },
      { id: 'plum',       name: 'Plum',       accent: '#7a5388', palette: { log: '#7a5388', notes: '#2e86ab', todo: '#d97b29', done: '#7a5388' } }
    ];

    function nowISO(offsetHours = 0) {
      return new Date(Date.now() + offsetHours * 3600 * 1000).toISOString();
    }

    function toLocalInputValue(date) {
      const pad = n => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function is24Hour() {
      return typeof db !== 'undefined' && db && db.settings && db.settings.timeFormat === '24h';
    }

    function formatShortTime(iso) {
      const h24 = is24Hour();
      const d = new Date(iso);
      if (h24) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0');
      return `${h % 12 || 12}:${m}${h < 12 ? 'a' : 'p'}`;
    }

    function formatHHMM(hhmm) {
      const [h, m] = String(hhmm || '09:00').split(':').map(Number);
      const d = new Date(); d.setHours(h, m, 0, 0);
      return is24Hour()
        ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
        : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    }

    function minutesToHHMM(totalMin) {
      const clamped = Math.max(0, Math.min(1410, totalMin));
      const h = Math.floor(clamped / 60), m = clamped % 60;
      const pad = n => String(n).padStart(2, '0');
      return `${pad(h)}:${pad(m)}`;
    }

    function formatTime(iso) {
      return is24Hour()
        ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
        : new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    }

    function formatDate(iso) {
      const d = new Date(iso);
      const today = new Date();
      if (d.toDateString() === today.toDateString()) return 'Today';
      if (d.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
      if (d.toDateString() === new Date(Date.now() + 86400000).toDateString()) return 'Tomorrow';
      return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() !== today.getFullYear() ? '2-digit' : undefined });
    }

    function formatShortMonthDay(iso) {
      const d = new Date(iso);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }

    function ordinal(n) {
      const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
      return n + (s[(v - 20) % 10] || s[v] || s[0]);
    }

    function formatByDayLabel(byDay) {
      const m = String(byDay || '').match(/^(-?\d)(SU|MO|TU|WE|TH|FR|SA)$/);
      if (!m) return byDay;
      const ordMap = { '1': '1st', '2': '2nd', '3': '3rd', '4': '4th', '-1': 'Last' };
      const dayIdx = DAY_RRULE.indexOf(m[2]);
      return `${ordMap[m[1]] || m[1]} ${DAY_SHORT[dayIdx] || m[2]}`;
    }

    function formatDuration(mins) {
      if (!mins || mins <= 0) return '';
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h > 0 && m > 0) return `${h}h ${m}m`;
      if (h > 0) return `${h}h`;
      return `${m}m`;
    }

    // How early an alert comes: "30 minutes", "1 day".
    function formatLead(mins) {
      const [n, unit] = mins % 1440 === 0 ? [mins / 1440, 'day'] : mins % 60 === 0 ? [mins / 60, 'hour'] : [mins, 'minute'];
      return `${n} ${unit}${n === 1 ? '' : 's'}`;
    }

    function repeatSummary(entry) {
      const freq = entry.repeat;
      if (!freq || freq === 'none') return '';
      const d = new Date(entry.timestamp);
      const interval = entry.repeatInterval && entry.repeatInterval > 1 ? entry.repeatInterval : 1;
      let base = '';
      if (freq === 'daily') base = interval > 1 ? `Every ${interval}d` : 'Daily';
      else if (freq === 'weekdays') base = 'M–F';
      else if (freq === 'weekends') base = 'Weekends';
      else if (freq === 'weekly') {
        const days = entry.repeatDays && entry.repeatDays.length ? entry.repeatDays : [d.getDay()];
        const dayStr = days.map(i => DAY_SHORT[i]).join(', ');
        base = interval > 1 ? `Every ${interval}w (${dayStr})` : dayStr;
      } else if (freq === 'monthly') {
        if (entry.repeatByDay) {
          base = `${formatByDayLabel(entry.repeatByDay)} monthly`;
        } else if (entry.repeatMonthDays && entry.repeatMonthDays.length) {
          const labels = entry.repeatMonthDays.map(x => x === -1 ? 'last' : ordinal(x));
          base = interval > 1 ? `Every ${interval}m (${labels.join(', ')})` : `Mthly (${labels.join(', ')})`;
        } else {
          base = interval > 1 ? `Every ${interval}m (${ordinal(d.getDate())})` : `Mthly (${ordinal(d.getDate())})`;
        }
      } else if (freq === 'yearly') {
        base = `Yearly (${MONTH_NAMES[d.getMonth()]} ${d.getDate()})`;
      }
      if (entry.repeatExcludeDays && entry.repeatExcludeDays.length) {
        base += ` (excl. ${entry.repeatExcludeDays.map(i => DAY_SHORT[i]).join(', ')})`;
      }
      if (entry.repeatCount) base += ` · ${entry.repeatCount} left`;
      if (entry.repeatUntil) base += ` · until ${formatDate(entry.repeatUntil)}`;
      return base;
    }

    function makeDemoSvg(accent = '#4d7c6f') {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="150" viewBox="0 0 240 150"><rect width="240" height="150" rx="12" fill="#1e293b"/><rect x="18" y="18" width="204" height="114" rx="8" fill="#f8fafc"/><text x="32" y="48" font-family="sans-serif" font-size="13" font-weight="600" fill="#0f172a">Whiteboard Sketch</text><line x1="32" y1="62" x2="176" y2="62" stroke="#cbd5e1" stroke-width="1.5"/><circle cx="72" cy="98" r="17" fill="${accent}" opacity="0.22"/><text x="59" y="102" font-family="sans-serif" font-size="11" fill="#0f172a">Idea</text><line x1="89" y1="98" x2="136" y2="98" stroke="${accent}" stroke-width="1.8"/><circle cx="158" cy="98" r="19" fill="${accent}" opacity="0.35"/><text x="143" y="102" font-family="sans-serif" font-size="11" fill="#0f172a">Action</text></svg>`;
      return 'data:image/svg+xml;base64,' + btoa(svg);
    }

    function makeDemoEntry(overrides) {
      return Object.assign({
        hasTime: true,
        isFuture: false,
        notify: false,
        repeat: 'none',
        repeatDays: [],
        repeatMonthDays: [],
        repeatInterval: 1,
        repeatByDay: null,
        repeatCount: null,
        repeatUntil: null,
        repeatExcludeDays: [],
        durationMinutes: null,
        reminderTimes: [],
        remindBefore: null, // minutes
        isDated: true,
        archived: false,
        photo: null
      }, overrides);
    }

    function dayOffsetISO(days, h = 9, m = 0) {
      const d = new Date();
      d.setDate(d.getDate() + days);
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    }

    function defaultData() {
      const nextTue = new Date();
      nextTue.setDate(nextTue.getDate() + ((2 - nextTue.getDay() + 7) % 7 || 7));
      nextTue.setHours(19, 0, 0, 0);
      const nextMonth1st = new Date();
      nextMonth1st.setMonth(nextMonth1st.getMonth() + 1, 1);
      nextMonth1st.setHours(9, 0, 0, 0);

      return {
        settings: {
          autoLogTodo: true,
          stripTitle: true,
          themeId: 'sage',
          customAccent: '#4d7c6f',
          feel: 'soft',
          widgetRows: 3,
          timelineUndatedCount: 3,
          timelineFutureCount: 10,
          widgetUndatedCount: 3,
          widgetFutureCount: 3,
          defaultNotify: true,
          morningTodoReminder: false,
          morningTodoTime: '08:00',
          gesturesEnabled: true,
          autoRollMissedTodos: true,
          fontScale: 'md',
          fontFamily: 'default',
          colorMode: 'system',
          hapticsEnabled: true,
          aldenCharacter: 'cat',
          biometricLock: false,
          timeFormat: '12h',
          weekStart: 0,
          dayHours: { morning: '09:00', afternoon: '15:00', evening: '18:00' },
          lastBackupAt: null,
          autoBackup: true,
          gcal: { connected: true, syncFutureTodos: true, pullFutureEvents: true, selectedCalendarIds: [], writeCalendarId: '', hashtagFilter: '' },
          autoTagRules: [
            { id: 'atr_bills', keywords: 'visa, rent, utility, electric, hydro', tag: '#bills', scope: 'all', enabled: true },
            { id: 'atr_health', keywords: 'dentist, doctor, clinic, physio, gym', tag: '#health', scope: 'all', enabled: true }
          ]
        },
        entries: [
          // --- FUTURE (Strictly To-Dos only!) ---
          makeDemoEntry({ id: 'f6', type: 'todo', text: 'Weekend cabin trip prep #personal', timestamp: dayOffsetISO(12, 10, 0), isFuture: true, notify: true, durationMinutes: 60, reminderTimes: ['10:00'] }),
          makeDemoEntry({ id: 'f5', type: 'todo', text: 'Pay rent #finance', timestamp: nextMonth1st.toISOString(), hasTime: false, isFuture: true, notify: true, repeat: 'monthly', repeatMonthDays: [1] }),
          makeDemoEntry({ id: 'f4', type: 'todo', text: 'Team architecture review #work', timestamp: dayOffsetISO(6, 14, 0), isFuture: true, notify: true, durationMinutes: 90, reminderTimes: ['14:00'] }),
          makeDemoEntry({ id: 'f3', type: 'todo', text: 'Dentist checkup #health', timestamp: dayOffsetISO(4, 10, 30), isFuture: true, notify: true, durationMinutes: 60, reminderTimes: ['10:30'] }),
          makeDemoEntry({ id: 'f2', type: 'todo', text: 'Take out garbage #home', timestamp: nextTue.toISOString(), isFuture: true, notify: true, repeat: 'weekly', repeatDays: [2, 4], repeatCount: 10, reminderTimes: ['19:00'] }),
          makeDemoEntry({ id: 'f1', type: 'todo', text: 'Exercise & stretch #health', timestamp: dayOffsetISO(1, 7, 0), isFuture: true, notify: true, repeat: 'daily', repeatExcludeDays: [0], durationMinutes: 45, reminderTimes: ['07:00'] }),

          // --- TODAY (5 Non-Dated To-Dos + Dated Entries) ---
          makeDemoEntry({ id: 'u5', type: 'todo', text: 'Reply to Maya about lunch spot #personal', timestamp: nowISO(-0.15), hasTime: false, isDated: false }),
          makeDemoEntry({ id: 'u4', type: 'todo', text: 'Email Alex about weekend hiking plans #personal', timestamp: nowISO(-0.35), hasTime: false, isDated: false }),
          makeDemoEntry({ id: 'u3', type: 'todo', text: 'Pick up prescription from pharmacy #health', timestamp: nowISO(-0.7), hasTime: false, isDated: false }),
          makeDemoEntry({ id: 'u2', type: 'todo', text: 'Order replacement water filter #home', timestamp: nowISO(-1.1), hasTime: false, isDated: false }),
          makeDemoEntry({ id: 'u1', type: 'todo', text: 'Organize tax receipts folder #finance', timestamp: nowISO(-1.8), hasTime: false, isDated: false }),
          makeDemoEntry({ id: 't4', type: 'notes', text: 'Product design notes #ideas — tap to expand!\n- Smooth **transform-based** drum pickers for time & year.\n- Press Enter to auto-continue `- ` or `1. ` lists.\n- Link example: https://github.com/wanasit/chrono', timestamp: nowISO(-1.2), isDated: true }),
          makeDemoEntry({ id: 't3', type: 'log', text: 'Captured architecture sketch from whiteboard #work', timestamp: nowISO(-2.1), durationMinutes: 30, photo: makeDemoSvg(), isDated: true }),
          makeDemoEntry({ id: 't2', type: 'log', text: 'Deep focus block on parser exclusions #work', timestamp: nowISO(-3.0), durationMinutes: 90, isDated: true }),
          makeDemoEntry({ id: 't1', type: 'log', text: 'Morning coffee and 20-minute walk #health', timestamp: nowISO(-4.0), durationMinutes: 20, isDated: true }),
          makeDemoEntry({ id: 'td1', type: 'todo', text: 'Water indoor plants #home', timestamp: nowISO(-5.0), archived: true, completedAt: nowISO(-2.5), isDated: true }),

          // --- YESTERDAY ---
          makeDemoEntry({ id: 'm1', type: 'todo', text: 'Return library books #personal', timestamp: dayOffsetISO(-1, 17, 0), hasTime: false, isDated: true }),
          makeDemoEntry({ id: 'y4', type: 'todo', text: 'Pay electric bill #finance', timestamp: dayOffsetISO(-1, 9, 0), archived: true, completedAt: dayOffsetISO(-1, 14, 20) }),
          makeDemoEntry({ id: 'y3', type: 'log', text: 'Had dinner at a cozy ramen spot downtown #food', timestamp: dayOffsetISO(-1, 19, 15), durationMinutes: 60 }),
          makeDemoEntry({ id: 'y2', type: 'notes', text: 'Reading takeaways: Atomic Habits #books\n1. Reduce friction to under 2 seconds.\n2. Track consistency visually on a calendar.\n3. Reward completion immediately.', timestamp: dayOffsetISO(-1, 21, 10) }),
          makeDemoEntry({ id: 'y1', type: 'log', text: 'Afternoon run along the seawall #health', timestamp: dayOffsetISO(-1, 16, 30), durationMinutes: 45 }),

          // --- 2 DAYS AGO ---
          makeDemoEntry({ id: 'm2', type: 'todo', text: 'Send reimbursement receipt #work', timestamp: dayOffsetISO(-2, 14, 0), hasTime: false, isDated: true }),
          makeDemoEntry({ id: 'd2b', type: 'log', text: 'Paired with Maya on calendar grid layout #work', timestamp: dayOffsetISO(-2, 11, 0), durationMinutes: 60 }),
          makeDemoEntry({ id: 'd2a', type: 'todo', text: 'Renew car insurance quote #finance', timestamp: dayOffsetISO(-2, 9, 0), archived: true, completedAt: dayOffsetISO(-2, 15, 0) }),

          // --- 3 DAYS AGO ---
          makeDemoEntry({ id: 'd3c', type: 'notes', text: 'Gift ideas for family #personal\n- Cast iron skillet\n- Pour-over coffee kettle\n- Trail running socks', timestamp: dayOffsetISO(-3, 20, 0) }),
          makeDemoEntry({ id: 'd3b', type: 'log', text: 'Grocery run at farmers market #food', timestamp: dayOffsetISO(-3, 17, 45), durationMinutes: 40 }),
          makeDemoEntry({ id: 'd3a', type: 'todo', text: 'Call mom to confirm holiday travel #personal', timestamp: dayOffsetISO(-3, 18, 0), archived: true, completedAt: dayOffsetISO(-3, 18, 35) }),

          // --- 4 DAYS AGO ---
          makeDemoEntry({ id: 'd4a', type: 'log', text: 'Switched home router firmware & checked backups #tech', timestamp: dayOffsetISO(-4, 13, 15), durationMinutes: 30 }),

          // --- 6 DAYS AGO ---
          makeDemoEntry({ id: 'd6b', type: 'todo', text: 'Submit quarterly expense report #work', timestamp: dayOffsetISO(-6, 10, 0), archived: true, completedAt: dayOffsetISO(-6, 16, 10) }),
          makeDemoEntry({ id: 'd6a', type: 'log', text: 'Coffee tasting flight with Sam #food', timestamp: dayOffsetISO(-6, 14, 0), durationMinutes: 45 }),

          // --- 10 DAYS AGO ---
          makeDemoEntry({ id: 'd10b', type: 'notes', text: 'Winter hiking checklist #outdoors\n- Microspikes & gaiters\n- Headlamp with spare batteries\n- Insulated thermos', timestamp: dayOffsetISO(-10, 19, 0) }),
          makeDemoEntry({ id: 'd10a', type: 'log', text: 'Cleared garage workbench & sorted cables #home', timestamp: dayOffsetISO(-10, 11, 30), durationMinutes: 120 }),

          // --- 14 DAYS AGO ---
          makeDemoEntry({ id: 'd14a', type: 'todo', text: 'Schedule winter tire swap #car', timestamp: dayOffsetISO(-14, 9, 0), archived: true, completedAt: dayOffsetISO(-14, 10, 45) })
        ]
      };
    }

    function makeComposerState(mode = 'auto') {
      return {
        mode,
        manualDateISO: null,
        manualHasTime: false,
        reminderTimes: [],
        remindBefore: null, // minutes
        repeatSet: false,
        repeat: 'none',
        repeatDays: [],
        repeatMonthDays: [],
        repeatInterval: 1,
        repeatByDay: null,
        repeatCount: null,
        repeatUntil: null,
        repeatExcludeDays: [],
        durationMinutes: null,
        photo: null,
        dismissedAutoTags: [],
        dismissedParse: [],
        noTime: null, // times ("15:00") in the text to ignore: "date only" was chosen
        picked: {} // day / time / repeat chosen by hand since the editor opened
      };
    }

    let state = {
      mobilePane: 'home',
      appTab: 'timeline',
      prevAppTab: 'timeline',
      lastNonSettingsTab: 'timeline',
      activeWidgetTab: 'auto',
      activeComposer: 'overlay',
      composers: {
        overlay: makeComposerState('auto'),
        inline: makeComposerState('auto'),
        rowedit: makeComposerState('auto')
      },
      expandedNotes: {},
      editingEntryId: null,
      overlayEditId: null,
      settingsDrumSlot: 'morningTodo',
      hashtagFilter: null,
      activeDateFilter: null,
      jumpedDateKey: null,
      timelineTopDays: 14,
      timelineBottomDays: 30,
      railShownDays: 0,
      railMore: null,
      jumpedTopExtra: 0,
      jumpedBottomExtra: 0,
      _extendingTimeline: false,
      _suppressExtendUntil: 0,
      gotoCalYear: new Date().getFullYear(),
      gotoCalMonth: new Date().getMonth(),
      photoTarget: 'overlay',
      activeNotifId: null,
      lastAddedId: null,
      recognition: null,
      isRecording: false,
      recordingTarget: null,
      simTimer: null,
      // Idea C 2D Calendar state
      modeHoldTimer: null,
      modeHoldTriggered: false,
      initialScrollDone: false,
      todoInitialScrollDone: false,
      // Smooth GPU Drum pickers state
      when: null,
      yearDrumBuilt: false,
      yearDrumYear: new Date().getFullYear(),
      yearHoldTimer: null,
      yearHoldActive: false,
      // Full-screen Notes editor & local backup handle
      notesFsEntryId: null,
      notesFsPhoto: null,
      notesFsKbdVisible: true,
      backupDirHandle: null,
      autoBackupTimer: null,
      autoBackupRunning: false,
      backupStatusSaving: false,
      backupNeedsFolder: false,
      backupWarned: false,
      lastUndoFn: null,
      lightboxEntryId: null,
      hiddenAt: 0,
      lockScreenPurpose: 'unlock',
      isOverlayOnly: false,
      markup: { mode: null, target: null, tool: 'red', strokes: [], drawing: false, cropStart: null, cropRect: null, origSrc: null, imgObj: null }
    };

