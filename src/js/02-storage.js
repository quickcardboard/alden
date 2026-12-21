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
          return migrateLoadedDB(parsed);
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

    function syncNativeNotifications() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (!plugin || typeof plugin.scheduleNotifications !== 'function' || !db || !Array.isArray(db.entries)) return;
        const nowMs = Date.now();
        const horizonMs = nowMs + 30 * 86400000;
        const items = [];
        db.entries.forEach(e => {
          if (!e || e.archived || !e.isFuture || !e.notify) return;
          const base = new Date(e.timestamp);
          if (isNaN(base)) return;
          const triggerMs = e.hasTime === false
            ? new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9, 0, 0).getTime()
            : base.getTime();
          if (triggerMs <= nowMs + 5000 || triggerMs > horizonMs) return;
          const title = (e.text || 'Alden Reminder').split('\n')[0].slice(0, 80);
          items.push({
            id: String(e.id || ''),
            title: e.type === 'todo' ? 'To-Do Reminder' : 'Alden Reminder',
            body: title,
            triggerMs
          });
        });
        plugin.scheduleNotifications({ items: JSON.stringify(items.slice(0, 50)) });
      } catch (e) {}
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
