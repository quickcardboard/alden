    function isNativeApp() {
      return !!(typeof window !== 'undefined' && window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
    }

    // Set by loadDB() when the saved data could not be read.
    //   storageProblem: message shown to the user once the UI is up.
    //   storageBlocked: saving is refused, because the unreadable original
    //                   could not be copied somewhere safe first.
    let storageProblem = null;
    let storageBlocked = false;

    function emptyDB() {
      if (isNativeApp()) {
        const s = defaultData().settings;
        s.gcal.connected = false;
        return { settings: s, entries: [] };
      }
      return defaultData();
    }

    function migrateLoadedDB(parsed) {
      const defSettings = defaultData().settings;
      const saved = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
      parsed.settings = Object.assign(defSettings, saved);
      parsed.settings.gcal = Object.assign(defaultData().settings.gcal, saved.gcal || {});
      parsed.settings.dayHours = Object.assign(defaultData().settings.dayHours, saved.dayHours || {});
      if (!Array.isArray(parsed.settings.autoTagRules)) parsed.settings.autoTagRules = defSettings.autoTagRules.slice();
      parsed.entries = parsed.entries.filter(e => e && typeof e === 'object');
      parsed.entries.forEach(e => {
        if (e.type !== 'todo' && e.isDated === false) {
          e.isDated = true;
          if (e.hasTime === false) e.hasTime = true;
        }
        eventsToLogs(fixOldAllDay(e));
      });
      return parsed;
    }

    // Never returns defaults in place of data it could not read without first
    // keeping a copy of that data (see DEVELOPMENT.md, rule 3).
    function loadDB() {
      let raw = null;
      try {
        raw = localStorage.getItem(STORAGE_KEY);
      } catch (e) {
        storageBlocked = true;
        storageProblem = 'Alden cannot open its storage right now. Changes will not be saved until you restart the app.';
        return emptyDB();
      }
      if (!raw) return emptyDB();

      let parsed = null;
      try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.entries)) {
        try {
          const loaded = migrateLoadedDB(parsed);
          settleDueTodos(loaded.entries);
          return loaded;
        } catch (e) { /* fall through to recovery */ }
      }

      const recoveryKey = 'alden_recovery_' + Date.now();
      try {
        localStorage.setItem(recoveryKey, raw);
        storageProblem = 'Your saved data could not be read, so Alden started empty. The unreadable data was kept as a recovery copy and nothing was deleted.';
      } catch (e) {
        storageBlocked = true;
        storageProblem = 'Your saved data could not be read. Saving is paused so nothing gets overwritten. Please contact support before adding entries.';
      }
      return emptyDB();
    }

    // --- INDEXEDDB PHOTO STORE (avoids ~5MB localStorage quota limit) ---
    const PHOTO_CACHE = new Map();
    const PHOTO_IDB_NAME = 'alden_photos_v1';
    const PHOTO_IDB_STORE = 'photos';
    let _photoIdbPromise = null;

    function openPhotoIDB() {
      if (_photoIdbPromise) return _photoIdbPromise;
      if (typeof indexedDB === 'undefined') return Promise.resolve(null);
      _photoIdbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(PHOTO_IDB_NAME, 1);
          req.onupgradeneeded = () => {
            const dbInst = req.result;
            if (!dbInst.objectStoreNames.contains(PHOTO_IDB_STORE)) {
              dbInst.createObjectStore(PHOTO_IDB_STORE);
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
      return _photoIdbPromise;
    }

    // Photos IndexedDB has confirmed it stored: key -> the exact data URL stored.
    // saveDB() only replaces a photo with an "idb:" reference when it is in here,
    // so localStorage never points at a photo that was not actually written.
    const PHOTO_PERSISTED = new Map();
    const PHOTO_WRITING = new Map();

    // Resolves true once the photo is committed to IndexedDB, false otherwise.
    function idbPutPhoto(id, dataUrl) {
      if (!id || !dataUrl) return Promise.resolve(false);
      PHOTO_CACHE.set(id, dataUrl);
      if (PHOTO_PERSISTED.get(id) === dataUrl) return Promise.resolve(true);
      if (PHOTO_WRITING.get(id) === dataUrl) return Promise.resolve(false);
      PHOTO_WRITING.set(id, dataUrl);
      return openPhotoIDB().then(dbInst => new Promise(resolve => {
        if (!dbInst) { resolve(false); return; }
        try {
          const tx = dbInst.transaction(PHOTO_IDB_STORE, 'readwrite');
          tx.objectStore(PHOTO_IDB_STORE).put(dataUrl, id);
          tx.oncomplete = () => { PHOTO_PERSISTED.set(id, dataUrl); resolve(true); };
          tx.onerror = tx.onabort = () => resolve(false);
        } catch (e) { resolve(false); }
      })).then(ok => {
        if (PHOTO_WRITING.get(id) === dataUrl) PHOTO_WRITING.delete(id);
        return ok;
      });
    }

    function getEntryPhotoSrc(entry) {
      if (!entry || !entry.photo) return '';
      if (entry.photo.startsWith('idb:')) {
        const key = entry.photo.slice(4);
        return PHOTO_CACHE.get(key) || '';
      }
      return entry.photo;
    }

    // After db is reloaded from localStorage, entries hold "idb:" references
    // again; put back the photos already loaded this session.
    function applyPhotoCache() {
      if (!db || !Array.isArray(db.entries)) return;
      db.entries.forEach(e => {
        if (e && typeof e.photo === 'string' && e.photo.startsWith('idb:')) {
          const hit = PHOTO_CACHE.get(e.photo.slice(4));
          if (hit) e.photo = hit;
        }
      });
    }

    function idbHydratePhotos() {
      if (!db || !Array.isArray(db.entries)) return Promise.resolve();
      const refs = db.entries.filter(e => e && typeof e.photo === 'string' && e.photo.startsWith('idb:'));
      if (!refs.length) return Promise.resolve();
      return openPhotoIDB().then(dbInst => {
        if (!dbInst) return;
        return new Promise(resolve => {
          let pending = refs.length;
          let updated = false;
          const done = () => {
            if (--pending <= 0) {
              if (updated && typeof renderAll === 'function' && !state.isOverlayOnly) renderAll();
              resolve();
            }
          };
          refs.forEach(e => {
            const key = e.photo.slice(4);
            try {
              const tx = dbInst.transaction(PHOTO_IDB_STORE, 'readonly');
              const rq = tx.objectStore(PHOTO_IDB_STORE).get(key);
              rq.onsuccess = () => {
                if (rq.result) {
                  PHOTO_CACHE.set(key, rq.result);
                  PHOTO_PERSISTED.set(key, rq.result);
                  e.photo = rq.result;
                  updated = true;
                }
                done();
              };
              rq.onerror = done;
            } catch (err) { done(); }
          });
        });
      });
    }

    // Every alert to come, soonest first. A repeating to-do lists its next
    // occurrences too, so it keeps reminding on days Alden isn't opened.
    const REMINDER_LIMIT = 200, REPEATS_AHEAD = 30;
    function upcomingReminders(nowMs = Date.now()) {
      const items = [];
      db.entries.forEach(e => {
        if (!e || e.archived || !e.notify) return;
        const repeats = !!(e.repeat && e.repeat !== 'none');
        if (!e.isFuture && !repeats) return;
        const body = (e.text || 'Alden Reminder').split('\n')[0].slice(0, 200);
        const lead = (e.remindBefore || 0) * 60000;
        const occ = { ...e };
        let left = repeats ? (e.repeatCount || Infinity) : 1, listed = 0;
        for (let guard = 0; left > 0 && listed < REPEATS_AHEAD && guard < 1500; guard++, left--) {
          const base = new Date(occ.timestamp);
          if (isNaN(base)) return;
          const main = minutesToHHMM(base.getHours() * 60 + base.getMinutes());
          const extra = Array.isArray(e.reminderTimes) && e.reminderTimes.includes(main) ? e.reminderTimes : [];
          const times = e.hasTime === false ? ['09:00'] : [...new Set([main, ...extra])];
          let any = false;
          times.forEach(t => {
            const [h, m] = t.split(':').map(Number);
            const at = t === main && e.hasTime !== false ? base.getTime() : new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m).getTime();
            const triggerMs = at - lead;
            if (triggerMs <= nowMs) return;
            any = true;
            items.push({
              id: String(e.id || ''),
              title: !lead ? (e.type === 'todo' ? 'To-Do Reminder' : 'Alden Reminder')
                : `Coming up ${e.hasTime === false || lead >= 86400000 ? formatDate(occ.timestamp) + (e.hasTime === false ? '' : ' · ') : ''}${e.hasTime === false ? '' : formatTime(new Date(at).toISOString())}`,
              body,
              triggerMs,
              ts: occ.timestamp, // which occurrence, for Done
              done: e.type === 'todo',
              due: !lead // the widget moves it out of "Later today"
            });
          });
          if (any) listed++;
          if (!repeats) break;
          const next = advanceRecurringDate(occ);
          if (!next || new Date(next) <= base) break;
          occ.timestamp = next;
        }
      });
      // "Morning reminder for non-dated to-dos"
      if (db.settings.morningTodoReminder) {
        const open = db.entries.filter(e => e.type === 'todo' && !e.archived && e.isDated === false);
        const [h, m] = (db.settings.morningTodoTime || '08:00').split(':').map(Number);
        const now = new Date(nowMs);
        for (let day = 0; open.length && day <= 14; day++) {
          const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, h, m);
          if (at.getTime() <= nowMs) continue;
          items.push({
            id: MORNING_REMINDER_ID,
            title: open.length === 1 ? '1 to-do without a date' : `${open.length} to-dos without a date`,
            body: open.slice(0, 5).map(e => (e.text || '').split('\n')[0].slice(0, 60)).join(' · '),
            triggerMs: at.getTime(), ts: '', done: false
          });
        }
      }
      return items.sort((a, b) => a.triggerMs - b.triggerMs).slice(0, REMINDER_LIMIT);
    }
    const MORNING_REMINDER_ID = 'alden-morning';

    function syncNativeNotifications() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (!plugin || typeof plugin.scheduleNotifications !== 'function' || !db || !Array.isArray(db.entries)) return;
        const items = upcomingReminders();
        // What a snoozed or just-missed alert may still be about.
        const live = db.entries.filter(e => e && !e.archived && e.notify)
          .map(e => ({ id: String(e.id), ts: e.timestamp, repeats: !!(e.repeat && e.repeat !== 'none') }));
        if (db.settings.morningTodoReminder) live.push({ id: MORNING_REMINDER_ID, ts: '', repeats: true });
        Promise.resolve(plugin.scheduleNotifications({ items: JSON.stringify(items), live: JSON.stringify(live) }))
          .then(res => {
            if (!res || !res.permission) return;
            noteNotificationPermission(res.permission);
            state.exactReminders = res.exact !== false;
            state.remindersWaiting = items.length;
            checkNotificationPermission(plugin, res.permission);
          })
          .catch(() => {});
      } catch (e) {}
    }

    // Android 13+ shows no notification until the person allows it. Asked when
    // Alden opens, whether or not anything is scheduled yet; once per run.
    let _askedNotifications = false;
    function checkNotificationPermission(plugin, permission) {
      if (_askedNotifications || state.isOverlayOnly || permission === 'granted') return;
      // Not over the intro; a new person is asked once there is something to remind of.
      const newHere = state.newHere || (!db.settings.welcomeDone && !db.entries.length);
      if ((newHere && !state.remindersWaiting) || isWelcomeOpen()) return;
      _askedNotifications = true;
      if (permission === 'prompt') return turnOnNotifications();
      explainNotificationsOff();
    }

    function explainNotificationsOff() {
      showToast('Notifications are off, so reminders can’t show', turnOnNotifications, { action: 'Turn on', duration: 10000 });
    }

    // Android's own question while it will still ask it, then its settings page.
    function turnOnNotifications() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      if (!plugin) return;
      if (state.notifPermission !== 'prompt') return plugin.openNotificationSettings().catch(() => {});
      return plugin.requestNotificationPermission().then(r => {
        noteNotificationPermission(r.permission);
        if (r.permission !== 'granted') explainNotificationsOff();
      }).catch(() => {});
    }

    // The line in Settings stays for as long as notifications are off.
    function noteNotificationPermission(permission) {
      state.notifPermission = permission;
      const row = document.getElementById('setting-notif-off');
      if (row) row.classList.toggle('hidden', permission === 'granted');
    }

    // --- PHONE CHECK (Settings > Reminders & Sync) ---
    // Says in words what would stop a reminder or the listening bubble here.
    function phoneCheckLines(s) {
      const when = ms => `${formatDate(new Date(ms).toISOString())} · ${formatTime(new Date(ms).toISOString())}`;
      return [
        { ok: true, text: `Alden ${s.version}` },
        { ok: s.notifications === 'granted', text: s.notifications === 'granted' ? 'Notifications are on' : 'Notifications are off' },
        { ok: s.exact, text: s.exact ? 'Reminders come on the minute' : 'Reminders may come some minutes late', fix: s.exact ? '' : 'openExactAlarms()' },
        s.batteryRestricted && { ok: false, text: 'Battery use is Restricted: set it to Optimised or Unrestricted' },
        { ok: true, text: s.waiting ? `Next reminder: ${when(s.next)}` : 'No reminder is waiting' },
        s.lastShown && { ok: true, text: `Last reminder shown: ${when(s.lastShown)}` },
        !s.speechService ? { ok: false, text: 'Listening bubble: this phone offers no speech service to apps' }
          : s.speechNote ? { ok: false, text: `Listening bubble not used last time: ${s.speechNote}` }
          : { ok: true, text: s.microphone ? 'Listening bubble is ready' : 'Listening bubble: will ask for the microphone' }
      ].filter(Boolean);
    }
    function refreshPhoneCheck() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      const box = document.getElementById('phone-check'), list = document.getElementById('phone-check-list');
      if (!isNativeApp() || !box || !list || !plugin || typeof plugin.phoneStatus !== 'function') return;
      box.classList.remove('hidden');
      return plugin.phoneStatus().then(s => {
        list.innerHTML = phoneCheckLines(s).map(l =>
          `<p class="flex gap-2"><span aria-hidden="true" style="color: var(${l.ok ? '--ql-accent' : '--error'});">${l.ok ? '✓' : '!'}</span><span>${escapeHTML(l.text)}${l.fix ? ` <button type="button" onclick="${l.fix}" class="underline font-medium" style="color: var(--ql-accent);">Turn on</button>` : ''}</span></p>`).join('');
      }).catch(err => { list.textContent = `The check failed: ${(err && err.message) || err}`; });
    }
    function sendTestReminder() {
      if (state.notifPermission && state.notifPermission !== 'granted') return turnOnNotifications();
      return window.Capacitor.Plugins.AldenWidget.testReminder().then(() => {
        showToast('Coming in 10 seconds. You can lock the phone.', null, { duration: 4000 });
        setTimeout(refreshPhoneCheck, 12000);
      }).catch(err => showToast(`Could not set it: ${(err && err.message) || err}`));
    }

    // Builds what goes into localStorage. Large photos become "idb:<id>"
    // references, but only once IndexedDB has confirmed storing them
    // (or when forceRefs is set, as a last resort when localStorage is full).
    function serializeForStorage(forceRefs) {
      const unconfirmed = [];
      const entries = (db.entries || []).map(e => {
        if (!(e && typeof e.photo === 'string' && e.photo.startsWith('data:') && e.photo.length > 4096 && e.id)) return e;
        if (PHOTO_PERSISTED.get(e.id) === e.photo || forceRefs) return Object.assign({}, e, { photo: `idb:${e.id}` });
        unconfirmed.push(e);
        return e;
      });
      return { json: JSON.stringify({ settings: db.settings, entries }), unconfirmed };
    }

    let _photoResaveTimer = null;
    function saveDB() {
      if (storageBlocked) {
        if (typeof showToast === 'function') showToast(storageProblem || 'Saving is paused', null, { duration: 6000 });
        return;
      }
      const useIdb = typeof indexedDB !== 'undefined';
      try {
        if (!useIdb) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
        } else {
          const { json, unconfirmed } = serializeForStorage(false);
          try {
            localStorage.setItem(STORAGE_KEY, json);
          } catch (quotaErr) {
            // Too big with the new photos inline: store references instead.
            // The photo writes below are already under way.
            localStorage.setItem(STORAGE_KEY, serializeForStorage(true).json);
          }
          // Move new photos into IndexedDB, then save again so they become references.
          unconfirmed.forEach(e => {
            idbPutPhoto(e.id, e.photo).then(ok => {
              if (!ok) return;
              clearTimeout(_photoResaveTimer);
              _photoResaveTimer = setTimeout(saveDB, 50);
            });
          });
        }
      } catch (e) {
        if (typeof showToast === 'function') {
          showToast('Could not save: storage is full. Back up now and remove large photos.', null, { duration: 6000 });
        }
      }
      syncNativeWidget();
      syncNativeNotifications();
      if (typeof noteDataChanged === 'function') noteDataChanged();
    }

    // The one in-memory database. Loaded here, after everything loadDB() uses is declared.
    let db = loadDB();
