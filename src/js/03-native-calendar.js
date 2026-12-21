    function buildEntryRRULE(entry) {
      if (!entry || !entry.repeat || entry.repeat === 'none') return '';
      const iv = Math.max(1, parseInt(entry.repeatInterval || 1, 10) || 1);
      const parts = [];
      if (entry.repeat === 'daily') parts.push('FREQ=DAILY');
      else if (entry.repeat === 'weekly') {
        parts.push('FREQ=WEEKLY');
        if (Array.isArray(entry.repeatDays) && entry.repeatDays.length) {
          const map = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
          const days = entry.repeatDays.map(d => map[d]).filter(Boolean);
          if (days.length) parts.push('BYDAY=' + days.join(','));
        }
      } else if (entry.repeat === 'monthly') {
        parts.push('FREQ=MONTHLY');
        if (Array.isArray(entry.repeatMonthDays) && entry.repeatMonthDays.length) {
          parts.push('BYMONTHDAY=' + entry.repeatMonthDays.join(','));
        }
      } else if (entry.repeat === 'yearly') {
        parts.push('FREQ=YEARLY');
      } else {
        return '';
      }
      if (iv > 1) parts.push(`INTERVAL=${iv}`);
      if (entry.repeatCount && entry.repeatCount > 0) parts.push(`COUNT=${entry.repeatCount}`);
      else if (entry.repeatUntil) {
        const d = new Date(entry.repeatUntil);
        if (!isNaN(d)) {
          const pad = n => String(n).padStart(2, '0');
          parts.push(`UNTIL=${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T235959Z`);
        }
      }
      return parts.join(';');
    }

    async function syncEntryToNativeCalendar(entry) {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
        if (!plugin || typeof plugin.upsertEvent !== 'function' || !entry) return false;
        if (!db.settings || !db.settings.gcal || !db.settings.gcal.connected) return false;
        const canUpdateArchived = !!(entry.archived && entry.gcalEventId);
        if (!canUpdateArchived && (!isGCalSynced(entry) || entry.archived)) {
          return false;
        }
        const perm = await plugin.checkCalendarPermission();
        if (!perm || !perm.granted) return false;

        const d = new Date(entry.timestamp);
        if (isNaN(d)) return false;
        const allDay = entry.hasTime === false;
        let startMs, endMs;
        if (allDay) {
          startMs = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
          endMs = startMs + 86400000;
        } else {
          startMs = d.getTime();
          const durMin = Math.max(15, parseInt(entry.durationMinutes || 30, 10) || 30);
          endMs = startMs + durMin * 60000;
        }
        const res = await plugin.upsertEvent({
          eventId: entry.gcalEventId || '',
          calendarId: entry.gcalCalendarId || (db.settings.gcal && db.settings.gcal.writeCalendarId) || '',
          title: (entry.text || 'Alden entry').split('\n')[0].slice(0, 160),
          description: entry.text || '',
          startMs,
          endMs,
          allDay,
          notify: !!entry.notify,
          rrule: buildEntryRRULE(entry)
        });
        if (res && res.eventId && res.eventId !== entry.gcalEventId) {
          entry.gcalEventId = String(res.eventId);
          saveDB();
        }
        return !!(res && res.eventId);
      } catch (e) {
        return false;
      }
    }

    async function deleteEntryFromNativeCalendar(entry) {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
        if (!plugin || typeof plugin.deleteEvent !== 'function' || !entry || !entry.gcalEventId) return;
        await plugin.deleteEvent({ eventId: String(entry.gcalEventId) });
      } catch (e) {}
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
        const safeId = escapeHTML(String(c.id));
        return `
          <label class="flex items-center justify-between gap-2 px-2 py-1 ql-pill-radius bg-[var(--background)] border border-[var(--card-border)] cursor-pointer select-none">
            <span class="flex items-center gap-2 min-w-0">
              <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleSelectedCalendar('${safeId}')" style="accent-color: var(--ql-accent);" />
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

    async function pullNativeCalendarEvents() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
        if (!plugin || typeof plugin.pullFutureEvents !== 'function') return 0;
        const g = db.settings && db.settings.gcal;
        if (!g || !g.connected || g.pullFutureEvents === false) return 0;
        const perm = await plugin.checkCalendarPermission();
        if (!perm || !perm.granted) return 0;
        const selected = Array.isArray(g.selectedCalendarIds) ? g.selectedCalendarIds : [];
        const res = await plugin.pullFutureEvents({
          calendarIds: JSON.stringify(selected),
          daysAhead: 60
        });
        const events = (res && Array.isArray(res.events)) ? res.events : [];
        if (!events.length) return 0;

        let changedCount = 0;
        for (const ev of events) {
          const startMs = Number(ev.startMs || 0);
          if (!startMs) continue;
          const evId = String(ev.eventId || '');
          const instKey = `${evId}_${startMs}`;
          const existing = db.entries.find(e =>
            (e.gcalInstanceKey && e.gcalInstanceKey === instKey) ||
            (evId && e.gcalEventId === evId && Math.abs(new Date(e.timestamp).getTime() - startMs) < 60000)
          );
          const iso = new Date(startMs).toISOString();
          const durMin = ev.endMs && ev.endMs > startMs ? Math.max(15, Math.round((ev.endMs - startMs) / 60000)) : null;
          const text = ev.title || 'Calendar event';
          if (existing) {
            if (existing.text !== text || existing.timestamp !== iso || existing.hasTime === !!ev.allDay) {
              existing.text = text;
              existing.timestamp = iso;
              existing.hasTime = !ev.allDay;
              existing.isFuture = startMs > Date.now() + 5 * 60 * 1000;
              existing.durationMinutes = durMin;
              existing.gcalInstanceKey = instKey;
              existing.gcalCalendarId = String(ev.calendarId || '');
              changedCount++;
            }
          } else {
            db.entries.unshift({
              id: 'gcal_' + evId + '_' + startMs,
              type: 'todo',
              text,
              timestamp: iso,
              hasTime: !ev.allDay,
              isDated: true,
              isFuture: startMs > Date.now() + 5 * 60 * 1000,
              notify: !!ev.hasAlarm || !!db.settings.defaultNotify,
              repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null,
              repeatCount: null, repeatUntil: null, repeatExcludeDays: [],
              durationMinutes: durMin,
              reminderTimes: [],
              archived: false,
              photo: null,
              fromCalendar: true,
              gcalEventId: evId,
              gcalCalendarId: String(ev.calendarId || ''),
              gcalInstanceKey: instKey
            });
            changedCount++;
          }
        }
        if (changedCount > 0) {
          saveDB();
          renderAll();
        }
        return changedCount;
      } catch (e) {
        return 0;
      }
    }

    async function syncAllNativeCalendarEvents() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
        if (!plugin || typeof plugin.upsertEvent !== 'function') return;
        if (!db.settings || !db.settings.gcal || !db.settings.gcal.connected) return;
        const perm = await plugin.requestCalendarPermission();
        if (!perm || !perm.granted) {
          showToast('Calendar permission denied');
          return;
        }
        await loadDeviceCalendars();
        let pushed = 0;
        for (const e of db.entries) {
          if (e.isFuture && !e.archived && !e.fromCalendar && isGCalSynced(e)) {
            if (await syncEntryToNativeCalendar(e)) pushed++;
          }
        }
        const pulled = await pullNativeCalendarEvents();
        if (pushed > 0 || pulled > 0) {
          showToast(`Calendar synced (${pushed} sent · ${pulled} pulled)`);
        } else {
          showToast('Calendar is up to date');
        }
      } catch (e) {}
    }

    async function syncNowGoogleCalendar() {
      if (!isNativeApp()) {
        await loadDeviceCalendars();
        showToast('Preview calendars refreshed');
        return;
      }
      await syncAllNativeCalendarEvents();
    }

