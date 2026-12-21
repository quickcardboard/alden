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

    function idbPutPhoto(id, dataUrl) {
      if (!id || !dataUrl) return;
      PHOTO_CACHE.set(id, dataUrl);
      openPhotoIDB().then(dbInst => {
        if (!dbInst) return;
        try {
          const tx = dbInst.transaction(PHOTO_IDB_STORE, 'readwrite');
          tx.objectStore(PHOTO_IDB_STORE).put(dataUrl, id);
        } catch (e) {}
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
              if (updated && typeof renderAll === 'function') renderAll();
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

    function saveDB() {
      if (storageBlocked) {
        if (typeof showToast === 'function') showToast(storageProblem || 'Saving is paused', null, { duration: 6000 });
        return;
      }
      try {
        const useIdb = typeof indexedDB !== 'undefined';
        const serializable = useIdb
          ? {
              settings: db.settings,
              entries: (db.entries || []).map(e => {
                if (e && typeof e.photo === 'string' && e.photo.startsWith('data:') && e.photo.length > 4096) {
                  const key = e.id || ('p_' + Date.now());
                  idbPutPhoto(key, e.photo);
                  return Object.assign({}, e, { photo: `idb:${key}` });
                }
                return e;
              })
            }
          : db;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
      } catch (e) {
        if (typeof showToast === 'function') {
          showToast('Storage almost full — back up now and remove large photos');
        }
      }
      syncNativeWidget();
      syncNativeNotifications();
    }

    // The one in-memory database. Loaded here, after everything loadDB() uses is declared.
    let db = loadDB();
