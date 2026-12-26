    // The repeat as calendars write it (RFC 5545), for the device calendar and the link.
    function buildEntryRRULE(entry) {
      if (!entry || !entry.repeat || entry.repeat === 'none') return '';
      const start = new Date(entry.timestamp);
      const pad = n => String(n).padStart(2, '0');
      const parts = [];
      const excl = new Set(entry.repeatExcludeDays || []);
      const interval = entry.repeatInterval && entry.repeatInterval > 1 ? entry.repeatInterval : 1;
      if (entry.repeat === 'daily') {
        if (excl.size > 0 && excl.size < 7) {
          const allowed = [0, 1, 2, 3, 4, 5, 6].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
          parts.push('FREQ=WEEKLY', `BYDAY=${allowed}`);
        } else {
          parts.push('FREQ=DAILY');
        }
      } else if (entry.repeat === 'weekdays') {
        const allowed = [1, 2, 3, 4, 5].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
        parts.push('FREQ=WEEKLY', `BYDAY=${allowed || 'MO,TU,WE,TH,FR'}`);
      } else if (entry.repeat === 'weekends') {
        const allowed = [6, 0].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
        parts.push('FREQ=WEEKLY', `BYDAY=${allowed || 'SA,SU'}`);
      } else if (entry.repeat === 'weekly') {
        const rawDays = (entry.repeatDays && entry.repeatDays.length ? entry.repeatDays : [start.getDay()]);
        const filtered = rawDays.filter(d => !excl.has(d));
        const days = (filtered.length ? filtered : rawDays).map(i => DAY_RRULE[i]).join(',');
        parts.push('FREQ=WEEKLY', `BYDAY=${days}`);
      } else if (entry.repeat === 'monthly') {
        parts.push('FREQ=MONTHLY');
        if (entry.repeatByDay) parts.push(`BYDAY=${entry.repeatByDay}`);
        else if (entry.repeatMonthDays && entry.repeatMonthDays.length) parts.push(`BYMONTHDAY=${entry.repeatMonthDays.join(',')}`);
        else parts.push(`BYMONTHDAY=${start.getDate()}`);
      } else if (entry.repeat === 'yearly') {
        parts.push('FREQ=YEARLY');
      }
      if (interval > 1) parts.push(`INTERVAL=${interval}`);
      if (entry.repeatCount) parts.push(`COUNT=${entry.repeatCount}`);
      else if (entry.repeatUntil) {
        const u = new Date(entry.repeatUntil);
        parts.push(`UNTIL=${u.getFullYear()}${pad(u.getMonth() + 1)}${pad(u.getDate())}T235959Z`);
      }
      return parts.join(';');
    }

    // --- TALKING TO THE PHONE'S CALENDAR ---
    // Google Calendar keeps a copy of its events on the phone and syncs it when it
    // likes. Alden reads and writes that copy, and asks Google to sync now.
    // Alden owns the events it made; events that came from the calendar
    // (entry.fromCalendar) are never moved or deleted by completing or removing
    // them here. Fields: gcalEventId (link), gcalSent (what was last written, so an
    // unsent change shows), gcalOff (deleted in the calendar: don't write again),
    // gcalEdited (changed here, not sent yet), keptLocal (changed in Alden only: the calendar won't take or overwrite it).
    let calendarQueue = Promise.resolve();
    let calendarBusy = 0;
    // One at a time: two writes of the same new entry would make two events.
    function calendarTurn(fn) {
      calendarBusy++;
      const run = calendarQueue.then(fn).finally(() => { calendarBusy--; });
      calendarQueue = run.catch(() => {});
      return run;
    }

    function calendarPlugin() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
      return plugin && db.settings && db.settings.gcal && db.settings.gcal.connected ? plugin : null;
    }

    async function calendarAllowed(plugin) {
      const perm = await plugin.checkCalendarPermission();
      const ok = !!(perm && perm.granted);
      if (!ok) noteCalendarStatus('Alden is not allowed to use your calendar. Tap Sync now.');
      return ok;
    }

    // Shown in Settings, so a sync that fails doesn't fail in silence.
    function noteCalendarStatus(error = '') {
      state.calendarStatus = { error, at: error ? null : Date.now() };
      renderCalendarStatus();
    }
    function renderCalendarStatus() {
      const el = document.getElementById('gcal-status-line'), st = state.calendarStatus;
      if (!el) return;
      el.textContent = !st ? '' : st.error || `Last checked ${formatTime(new Date(st.at).toISOString())}`;
      el.style.color = st && st.error ? 'var(--error)' : '';
    }

    const calendarTitle = entry => (entry.text || 'Alden entry').split('\n')[0].trim().slice(0, 160);

    function calendarEventFor(entry) {
      const d = new Date(entry.timestamp);
      const allDay = entry.hasTime === false;
      const startMs = allDay ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : d.getTime();
      const minutes = Math.max(15, parseInt(entry.durationMinutes || 30, 10) || 30);
      return {
        title: calendarTitle(entry), description: entry.text || '', startMs,
        endMs: startMs + (allDay ? 86400000 : minutes * 60000),
        allDay, notify: !!entry.notify, rrule: buildEntryRRULE(entry)
      };
    }
    const unsentToCalendar = e => !!e.gcalSent && e.gcalSent !== JSON.stringify(calendarEventFor(e));

    function syncEntryToNativeCalendar(entry) {
      if (!entry || !calendarPlugin()) return Promise.resolve(false);
      if (entry.type === 'notes' && entry.gcalEventId && !entry.fromCalendar) return unlinkNoteFromCalendar(entry.id);
      // Once it has happened it is part of the journal: what is written there stays here.
      if (entry.type === 'log' && !entry.isFuture) {
        if (entry.fromCalendar && !entry.keptLocal) { entry.keptLocal = true; saveDB(); }
        return Promise.resolve(false);
      }
      // Until it is sent, a pull already under way must not overwrite the change.
      if (entry.fromCalendar && !entry.archived && !entry.keptLocal) { entry.gcalEdited = true; saveDB(); }
      return calendarTurn(() => sendToCalendar(entry.id)).catch(() => false);
    }

    async function sendToCalendar(id) {
      const find = () => db.entries.find(e => e.id === id); // db may be reloaded while waiting
      const plugin = calendarPlugin();
      let entry = find();
      if (!plugin || !entry || isNaN(new Date(entry.timestamp)) || entry.gcalOff) return false;
      if (entry.fromCalendar ? (entry.archived || entry.keptLocal || !entry.gcalEventId)
        : entry.gcalEventId ? !db.settings.gcal.syncFutureTodos : (entry.archived || !isGCalSynced(entry))) return false;
      if (!(await calendarAllowed(plugin))) return false;
      if (!entry.fromCalendar && entry.gcalEventId && entry.isDated === false) { // no date any more
        await plugin.deleteEvent({ eventId: String(entry.gcalEventId) });
        entry = find();
        if (entry) { delete entry.gcalEventId; delete entry.gcalSent; saveDB(); }
        return true;
      }
      const event = calendarEventFor(entry);
      let sent = {};
      try { sent = JSON.parse(entry.gcalSent || '{}'); } catch (e) {}
      let res;
      try {
        res = await plugin.upsertEvent({
          ...event,
          eventId: entry.gcalEventId || '',
          calendarId: entry.gcalCalendarId || db.settings.gcal.writeCalendarId || '',
          fromCalendar: !!entry.fromCalendar,
          sentTitle: sent.title || '', sentStartMs: sent.startMs || 0, sentDescription: sent.description || ''
        });
      } catch (err) {
        noteCalendarStatus(`Not sent to the calendar: ${(err && err.message) || err}`);
        return false;
      }
      entry = find();
      if (!entry || !res) return false;
      delete entry.gcalEdited;
      if (res.refused) entry.keptLocal = true;
      else if (res.gone) entry.gcalOff = true;
      else {
        entry.gcalEventId = String(res.eventId);
        entry.gcalSent = JSON.stringify(event);
      }
      saveDB();
      return !!res.eventId;
    }

    function deleteEntryFromNativeCalendar(entry) {
      const plugin = calendarPlugin();
      if (!plugin || !entry || !entry.gcalEventId || entry.fromCalendar || entry.gcalOff) return Promise.resolve();
      return calendarTurn(() => plugin.deleteEvent({ eventId: String(entry.gcalEventId) })).catch(() => {});
    }

    // Made a note after all: Alden's own event for it goes.
    function unlinkNoteFromCalendar(id) {
      const plugin = calendarPlugin();
      if (!plugin) return Promise.resolve();
      return calendarTurn(async () => {
        const e = db.entries.find(x => x.id === id);
        if (!e || e.type !== 'notes' || !e.gcalEventId || e.fromCalendar) return;
        const eventId = String(e.gcalEventId);
        delete e.gcalEventId; delete e.gcalSent;
        saveDB();
        if (!e.gcalOff) await plugin.deleteEvent({ eventId });
      }).catch(() => {});
    }

    // Removing an event of the calendar's own only hides it in Alden.
    function hideCalendarEntry(entry, hidden = true) {
      const list = (db.settings.gcalHidden || []).filter(k => k !== entry.gcalInstanceKey);
      if (hidden && entry.gcalInstanceKey) list.push(entry.gcalInstanceKey);
      db.settings.gcalHidden = list.slice(-500);
    }

    // Everything that should be on the calendar and isn't yet: saved while the
    // widget was closing, without permission, or in an older version.
    async function sendUnsent() {
      const ids = db.entries.filter(e => !e.archived && !e.gcalOff && !(e.type === 'log' && !e.isFuture)
        && (e.fromCalendar ? e.gcalEdited : e.gcalEventId ? unsentToCalendar(e) : isGCalSynced(e))).map(e => e.id);
      let n = 0;
      for (const id of ids) if (await sendToCalendar(id)) n++;
      return n;
    }

    // On opening, coming back, and when the phone's calendar changes.
    let calendarNudgedAt = 0;
    function refreshCalendar(nudge = true) {
      if (!calendarPlugin() || state.isOverlayOnly) return Promise.resolve();
      return calendarTurn(async () => {
        const plugin = calendarPlugin();
        if (!plugin || !(await calendarAllowed(plugin))) return;
        await sendUnsent();
        if (nudge && typeof plugin.requestSync === 'function' && Date.now() - calendarNudgedAt > 60000) {
          calendarNudgedAt = Date.now();
          await plugin.requestSync();
        }
        await pullCalendar();
      }).catch(() => {});
    }

    const DEMO_CALENDARS = [
      { id: 'cal_primary', name: 'Primary', accountName: 'personal@gmail.com', color: '#4d7c6f', isPrimary: true, canWrite: true },
      { id: 'cal_family', name: 'Family (Shared)', accountName: 'shared@gmail.com', color: '#3b6fb6', isPrimary: false, canWrite: true },
      { id: 'cal_work', name: 'Work', accountName: 'work@company.com', color: '#c6834c', isPrimary: false, canWrite: false }
    ];

    function toggleAndroidPreviewMode() {
      if (isNativeApp()) return;
      const active = document.body.classList.toggle('is-android-preview');
      document.body.classList.toggle('is-native-app', active);
      const btn = document.getElementById('preview-android-btn');
      if (btn) {
        btn.style.background = active ? 'var(--ql-accent)' : 'var(--card)';
        btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--ql-accent)';
      }
      requestAnimationFrame(moveAppUnderline);
    }

    async function loadDeviceCalendars() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
      if (plugin && typeof plugin.listCalendars === 'function') {
        try {
          const perm = await plugin.checkCalendarPermission();
          if (!perm || !perm.granted) {
            state.availableCalendars = [];
            renderCalendarPickerList();
            return [];
          }
          const res = await plugin.listCalendars();
          state.availableCalendars = (res && Array.isArray(res.calendars)) ? res.calendars : [];
          renderCalendarPickerList();
          return state.availableCalendars;
        } catch (e) {
          state.availableCalendars = [];
          renderCalendarPickerList();
          return [];
        }
      }
      state.availableCalendars = DEMO_CALENDARS.slice();
      renderCalendarPickerList();
      return state.availableCalendars;
    }

    function renderCalendarPickerList() {
      const el = document.getElementById('gcal-calendar-list');
      if (!el) return;
      const g = (db.settings && db.settings.gcal) || {};
      const selected = new Set(Array.isArray(g.selectedCalendarIds) ? g.selectedCalendarIds : []);
      const cals = Array.isArray(state.availableCalendars) ? state.availableCalendars : (isNativeApp() ? [] : DEMO_CALENDARS);
      if (!cals.length) {
        el.innerHTML = `<div class="text-[11px] text-[var(--muted-foreground)] px-1">${g.connected ? 'Tap Sync now to grant permission and list calendars.' : 'Connect to choose calendars.'}</div>`;
        return;
      }
      el.innerHTML = cals.map(c => {
        const checked = selected.size === 0 ? true : selected.has(String(c.id));
        return `
          <label class="flex items-center justify-between gap-2 px-2 py-1 ql-pill-radius bg-[var(--background)] border border-[var(--card-border)] cursor-pointer select-none">
            <span class="flex items-center gap-2 min-w-0">
              <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleSelectedCalendar('${jsArg(c.id)}')" style="accent-color: var(--ql-accent);" />
              <span class="w-2 h-2 rounded-full shrink-0" style="background: ${escapeHTML(c.color || '#4d7c6f')};"></span>
              <span class="truncate">${escapeHTML(c.name || 'Calendar')}</span>
            </span>
            <span class="text-[10px] text-[var(--muted-foreground)] shrink-0">${c.isPrimary ? 'Primary' : (c.canWrite ? 'Shared' : 'Read-only')}</span>
          </label>
        `;
      }).join('');
    }

    function toggleSelectedCalendar(calId) {
      const g = db.settings.gcal || (db.settings.gcal = {});
      const cals = Array.isArray(state.availableCalendars) && state.availableCalendars.length
        ? state.availableCalendars : DEMO_CALENDARS;
      let ids = Array.isArray(g.selectedCalendarIds) ? g.selectedCalendarIds.slice() : [];
      if (ids.length === 0) ids = cals.map(c => String(c.id));
      const key = String(calId);
      const idx = ids.indexOf(key);
      if (idx >= 0) ids.splice(idx, 1);
      else ids.push(key);
      g.selectedCalendarIds = ids;
      saveDB();
      renderCalendarPickerList();
    }

    function pullNativeCalendarEvents() {
      return calendarTurn(pullCalendar).catch(() => 0);
    }

    // An all-day event starts at midnight UTC, which is the day before in America.
    function calendarStart(ev) {
      const at = new Date(Number(ev.startMs));
      return ev.allDay ? new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), 9) : at;
    }

    // An all-day event is upcoming until its day is over, not until 9:00.
    function isUpcoming(start, allDay) {
      return allDay ? toLocalDateKey(start) >= toLocalDateKey(new Date()) : start.getTime() > Date.now();
    }

    // Versions before 17.15 kept that midnight UTC as the time, so west of Greenwich
    // a holiday sat on the day before until a sync put it right. Alden's own all-day
    // time is 9:00 here, so only those old copies change.
    function fixOldAllDay(e) {
      const at = new Date(e.timestamp);
      if (!e.fromCalendar || e.hasTime !== false || isNaN(at) || at.getTime() % 86400000 !== 0) return e;
      const day = calendarStart({ startMs: at.getTime(), allDay: true });
      if (day.getTime() === at.getTime()) return e;
      e.timestamp = day.toISOString();
      if (!e.archived) e.isFuture = isUpcoming(day, true);
      return e;
    }

    // Calendar events are logs, with no checkbox and never overdue. Before 1.0.6 they
    // were to-dos; one the person made a to-do (madeTodo) stays one.
    function eventsToLogs(e) {
      if (e.fromCalendar && e.type === 'todo' && !e.archived && !e.madeTodo) { e.type = 'log'; e.isDated = true; }
      return e;
    }
    // Holidays, birthdays: shown beside the date instead of in a row of their own,
    // until the person changes one or adds a photo to it.
    function isBesideDate(e) {
      return !!e.fromCalendar && e.type === 'log' && e.hasTime === false && !e.photo && !e.gcalEdited && !e.keptLocal;
    }

    // Puts what the calendar says into an entry. Returns whether anything changed.
    function takeFromCalendar(entry, ev) {
      const start = calendarStart(ev), timed = !ev.allDay;
      const iso = start.toISOString();
      const minutes = timed && ev.endMs > ev.startMs ? Math.max(15, Math.round((ev.endMs - ev.startMs) / 60000)) : null;
      const before = JSON.stringify([entry.text, entry.timestamp, entry.hasTime, entry.durationMinutes]);
      const title = String(ev.title || '').trim();
      if (title && title !== calendarTitle(entry)) entry.text = [title, ...String(entry.text || '').split('\n').slice(1)].join('\n');
      if (minutes !== (timed ? entry.durationMinutes || 30 : null)) entry.durationMinutes = minutes;
      const sameTime = timed ? entry.timestamp === iso : toLocalDateKey(entry.timestamp) === toLocalDateKey(start);
      if (!sameTime || entry.hasTime !== timed) {
        entry.timestamp = iso;
        entry.hasTime = timed;
        entry.isFuture = isUpcoming(start, !timed);
        if ((entry.reminderTimes || []).length) entry.reminderTimes = timed ? [minutesToHHMM(start.getHours() * 60 + start.getMinutes())] : [];
      }
      return before !== JSON.stringify([entry.text, entry.timestamp, entry.hasTime, entry.durationMinutes]);
    }

    async function pullCalendar() {
      const plugin = calendarPlugin();
      const g = db.settings.gcal;
      if (!plugin || typeof plugin.pullFutureEvents !== 'function') return 0;
      if (!(await calendarAllowed(plugin))) return 0;
      const isOwn = e => !e.fromCalendar && !!e.gcalEventId && !e.gcalOff;
      const DAYS = 60;
      let res;
      try {
        res = await plugin.pullFutureEvents({
          calendarIds: JSON.stringify(Array.isArray(g.selectedCalendarIds) ? g.selectedCalendarIds : []),
          daysAhead: DAYS,
          check: JSON.stringify(db.entries.filter(e => isOwn(e) && !e.archived).map(e => String(e.gcalEventId)))
        });
      } catch (err) {
        noteCalendarStatus(`Could not read the calendar: ${(err && err.message) || err}`);
        return 0;
      }
      // Nothing below waits: db can't be swapped halfway.
      const editing = [state.editingEntryId, state.overlayEditId];
      const now = Date.now();
      let changed = 0;

      // 1. Alden's own events: moved, renamed or deleted in the calendar.
      const own = new Map(((res && res.own) || []).map(ev => [String(ev.eventId), ev]));
      db.entries.forEach(e => {
        const ev = isOwn(e) && !e.archived && !editing.includes(e.id) && own.get(String(e.gcalEventId));
        if (!ev) return;
        if (ev.gone) { e.gcalOff = true; changed++; return; } // the to-do itself stays
        if (unsentToCalendar(e) || (e.repeat && e.repeat !== 'none')) return;
        let sent = null;
        try { sent = JSON.parse(e.gcalSent || 'null'); } catch (err) {}
        // Another event altogether (a backup from another phone): unlink.
        if (sent && sent.title !== String(ev.title || '').trim() && sent.startMs !== ev.startMs
          && sent.description !== (ev.description || '')) { delete e.gcalEventId; delete e.gcalSent; changed++; return; }
        if (takeFromCalendar(e, ev)) changed++;
        const sig = JSON.stringify(calendarEventFor(e));
        if (e.gcalSent !== sig) { e.gcalSent = sig; changed++; }
      });

      const seen = new Set();
      if (g.pullFutureEvents !== false) {
        // 2. The calendar's other events.
        const hidden = new Set(db.settings.gcalHidden || []);
        const ownIds = new Set(db.entries.filter(isOwn).map(e => String(e.gcalEventId)));
        for (const ev of (res && res.events) || []) {
          const evId = String(ev.eventId || '');
          if (!Number(ev.startMs) || ownIds.has(evId)) continue;
          const instKey = `${evId}_${ev.startMs}`;
          if (hidden.has(instKey)) continue;
          const existing = db.entries.find(e => e.gcalInstanceKey && e.gcalInstanceKey === instKey)
            || (ev.repeats ? null : db.entries.find(e => e.fromCalendar && String(e.gcalEventId) === evId));
          if (existing) {
            seen.add(existing.id);
            if (existing.archived || existing.keptLocal || existing.gcalEdited || editing.includes(existing.id)) continue;
            existing.gcalInstanceKey = instKey;
            existing.gcalCalendarId = String(ev.calendarId || '');
            if (takeFromCalendar(existing, ev)) changed++;
            continue;
          }
          const start = calendarStart(ev), title = String(ev.title || 'Calendar event').trim();
          // Alden's own, with the link lost: link it again instead of doubling it.
          const lost = db.entries.find(e => (e.type === 'todo' || (e.type === 'log' && e.isFuture)) && !e.archived && !e.fromCalendar && (!e.gcalEventId || e.gcalOff)
            && calendarTitle(e) === title && (e.hasTime === false) === !!ev.allDay
            && (ev.allDay ? toLocalDateKey(e.timestamp) === toLocalDateKey(start) : e.timestamp === start.toISOString()));
          if (lost) {
            lost.gcalEventId = evId; lost.gcalCalendarId = String(ev.calendarId || ''); lost.gcalSent = JSON.stringify(calendarEventFor(lost));
            delete lost.gcalOff;
            ownIds.add(evId);
            changed++;
            continue;
          }
          const entry = {
            id: 'gcal_' + evId + '_' + ev.startMs, type: 'log', text: title,
            timestamp: start.toISOString(), hasTime: !ev.allDay, isDated: true, isFuture: isUpcoming(start, !!ev.allDay),
            notify: !!ev.hasAlarm || !!db.settings.defaultNotify,
            repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null,
            repeatCount: null, repeatUntil: null, repeatExcludeDays: [],
            durationMinutes: null, reminderTimes: [], archived: false, photo: null,
            fromCalendar: true, gcalEventId: evId, gcalCalendarId: String(ev.calendarId || ''), gcalInstanceKey: instKey
          };
          takeFromCalendar(entry, ev);
          seen.add(entry.id);
          db.entries.unshift(entry);
          changed++;
        }

        // 3. Pulled earlier and gone from the calendar now, or a copy of an event
        // that is Alden's own (older versions made those).
        const calendars = new Set(((res && res.calendars) || []).map(String));
        const picked = new Set((g.selectedCalendarIds || []).map(String));
        const count = db.entries.length;
        db.entries = db.entries.filter(e => {
          if (!e.fromCalendar || e.archived || e.photo || e.keptLocal || e.gcalEdited || seen.has(e.id) || editing.includes(e.id)) return true;
          if (ownIds.has(String(e.gcalEventId))) return false;
          const at = new Date(e.timestamp).getTime(), cal = String(e.gcalCalendarId || '');
          return !(res && res.complete && calendars.has(cal) && (!picked.size || picked.has(cal))
            && at > now + 60000 && at < now + (DAYS - 1) * 86400000);
        });
        changed += count - db.entries.length;
      }
      noteCalendarStatus();
      if (changed) {
        saveDB();
        if (!state.editingEntryId) renderAll();
      }
      return changed;
    }

    async function syncAllNativeCalendarEvents() {
      const plugin = calendarPlugin();
      if (!plugin || typeof plugin.upsertEvent !== 'function') return;
      try {
        const perm = await plugin.requestCalendarPermission();
        if (!perm || !perm.granted) {
          noteCalendarStatus('Alden is not allowed to use your calendar. Allow it in the phone\'s settings for Alden.');
          showToast('Calendar permission denied');
          return;
        }
        await loadDeviceCalendars();
        const [pushed, pulled] = await calendarTurn(async () => {
          const sent = await sendUnsent();
          if (typeof plugin.requestSync === 'function') await plugin.requestSync();
          return [sent, await pullCalendar()];
        });
        if (state.calendarStatus && state.calendarStatus.error) showToast(state.calendarStatus.error, null, { duration: 5000 });
        else showToast(pushed || pulled ? `Calendar synced (${pushed} sent · ${pulled} updated)` : 'Calendar is up to date');
      } catch (e) {
        noteCalendarStatus(`Sync failed: ${(e && e.message) || e}`);
      }
    }

    async function syncNowGoogleCalendar() {
      if (!isNativeApp()) {
        await loadDeviceCalendars();
        showToast('Preview calendars refreshed');
        return;
      }
      await syncAllNativeCalendarEvents();
    }

