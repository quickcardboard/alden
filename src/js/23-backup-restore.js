    // --- LOCAL MARKDOWN FOLDER BACKUP ("Back up now") ---
    function groupEntriesByDayMarkdown() {
      const byDay = {};
      for (const e of db.entries) {
        const key = toLocalDateKey(e.timestamp);
        if (!byDay[key]) byDay[key] = [];
        byDay[key].push(e);
      }
      const files = {};
      Object.keys(byDay).sort().forEach(dayKey => {
        const lines = byDay[dayKey]
          .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
          .map(e => {
            const tLabel = e.hasTime === false ? 'All day' : formatTime(e.timestamp);
            const prefix = e.type === 'todo' ? (e.archived ? '- [x] ' : '- [ ] ') : '- ';
            const rep = repeatSummary(e);
            const meta = `[${e.type.toUpperCase()}${e.isFuture ? ' UPCOMING' : ''} · ${tLabel}${rep ? ` · ↻ ${rep}` : ''}]`;
            return `${prefix}${meta} ${e.text}`;
          });
        files[`${dayKey}.md`] = `# Alden · ${dayKey}\n\n${lines.join('\n')}\n`;
      });
      return files;
    }

    // ---------------------------------------------------------------
    // Backup folder (Android). Layout of the folder the user picked:
    //   _alden_backup.json   entries + settings (format 14: photos are
    //                        "file:photos/<name>" references)
    //   photos/<name>.jpg    one image file per photo
    //   YYYY-MM-DD.md        one readable file per day
    // Photos are written before the JSON, so the JSON never points at a
    // photo that is not there. A photo is only rewritten when it changed.
    // ---------------------------------------------------------------
    const BACKUP_FORMAT = 14;

    function backupPhotoName(entry, dataUrl) {
      const mime = (String(dataUrl).match(/^data:([^;,]+)/) || [])[1] || 'image/jpeg';
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg';
      return `${String(entry.id).replace(/[^A-Za-z0-9_-]/g, '_')}.${ext}`;
    }

    // Cheap fingerprint of a photo; cached per string so unchanged photos cost nothing.
    const _photoHashCache = new Map();
    function photoFingerprint(id, dataUrl) {
      const hit = _photoHashCache.get(id);
      if (hit && hit.src === dataUrl) return hit.hash;
      let h = 5381;
      for (let i = 0; i < dataUrl.length; i++) h = ((h * 33) ^ dataUrl.charCodeAt(i)) >>> 0;
      const hash = `${dataUrl.length}:${h.toString(36)}`;
      _photoHashCache.set(id, { src: dataUrl, hash });
      return hash;
    }

    function readBackupPhotoIndex() {
      try { return JSON.parse(localStorage.getItem('alden_backup_photos_v1') || '{}') || {}; } catch (e) { return {}; }
    }
    function writeBackupPhotoIndex(index) {
      try { localStorage.setItem('alden_backup_photos_v1', JSON.stringify(index)); } catch (e) {}
    }

    // Writes the whole backup through the native plugin.
    // opts.silent: never open a folder picker (automatic backups).
    // Resolves { ok, needsFolder, cancelled, written, folderName }.
    async function writeNativeBackup(plugin, { silent = false, forcePick = false } = {}) {
      let needPick = forcePick;
      if (!needPick) {
        const current = await plugin.getBackupFolder();
        if (!current || !current.uri) {
          if (silent) return { needsFolder: true };
          needPick = true;
        }
      }
      if (needPick) {
        const picked = await plugin.pickBackupFolder();
        if (!picked || picked.cancelled || !picked.uri) return { cancelled: true };
        writeBackupPhotoIndex({}); // a new folder needs every photo
      }
      await idbHydratePhotos();
      const index = readBackupPhotoIndex();
      const entries = [];
      const toWrite = [];
      for (const e of db.entries) {
        const src = getEntryPhotoSrc(e);
        if (src && src.startsWith('data:')) {
          const name = backupPhotoName(e, src);
          const hash = photoFingerprint(e.id, src);
          if (index[name] !== hash) toWrite.push({ name, hash, base64: src.slice(src.indexOf(',') + 1) });
          entries.push(Object.assign({}, e, { photo: `file:photos/${name}` }));
        } else {
          entries.push(e);
        }
      }

      // Photos first, in batches that stay well under the bridge's message size.
      let photosWritten = 0;
      for (let i = 0; i < toWrite.length;) {
        const batch = {};
        let bytes = 0;
        const names = [];
        while (i < toWrite.length && (names.length === 0 || bytes + toWrite[i].base64.length < 3e6)) {
          batch[toWrite[i].name] = toWrite[i].base64;
          bytes += toWrite[i].base64.length;
          names.push(toWrite[i]);
          i++;
        }
        const res = await plugin.writeBackupPhotos({ photosJson: JSON.stringify(batch) });
        if (res && res.needsFolder) return { needsFolder: true };
        names.forEach(p => { index[p.name] = p.hash; });
        writeBackupPhotoIndex(index);
        photosWritten += names.length;
      }

      const stamp = new Date().toISOString();
      const files = Object.assign({}, groupEntriesByDayMarkdown(), {
        '_alden_backup.json': JSON.stringify({ version: BACKUP_FORMAT, exportedAt: stamp, settings: db.settings, entries }, null, 2)
      });
      // Always silent: the folder was settled above, and the JSON must land next to the photos.
      const res = await plugin.writeBackupFiles({ filesJson: JSON.stringify(files), forcePick: false, silent: true });
      if (res && res.needsFolder) return { needsFolder: true };
      if (res && res.cancelled) return { cancelled: true };
      state.backupStatusSaving = true;
      try {
        db.settings.lastBackupAt = stamp;
        if (res && res.folderName) db.settings.backupFolderName = String(res.folderName);
        saveDB();
      } finally {
        state.backupStatusSaving = false;
      }
      try { localStorage.removeItem('alden_backup_pending'); } catch (e) {}
      state.backupNeedsFolder = false;
      renderExportStats();
      return { ok: true, written: (res && res.written) || 0, photosWritten, folderName: res && res.folderName };
    }

    // --- Automatic backup -------------------------------------------------
    // saveDB() calls noteDataChanged(). The main app backs up ~20 s after the
    // last change and right away when it goes to the background. The widget
    // overlay only marks the backup as pending; the app picks it up later.
    function autoBackupPlugin() {
      const p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenStorage;
      return (p && typeof p.writeBackupPhotos === 'function') ? p : null;
    }
    function autoBackupEnabled() {
      return isNativeApp() && !state.isOverlayOnly && db.settings.autoBackup !== false
        && !!db.settings.backupFolderName && !!autoBackupPlugin();
    }
    function noteDataChanged() {
      if (state.backupStatusSaving) return;
      try { localStorage.setItem('alden_backup_pending', '1'); localStorage.setItem('alden_google_pending', '1'); } catch (e) {}
      scheduleAutoBackup();
      scheduleGoogleBackup();
    }
    function scheduleAutoBackup(delayMs = 20000) {
      if (!autoBackupEnabled()) return;
      clearTimeout(state.autoBackupTimer);
      state.autoBackupTimer = setTimeout(runAutoBackup, delayMs);
    }
    function autoBackupPending() {
      try { return localStorage.getItem('alden_backup_pending') === '1'; } catch (e) { return false; }
    }
    async function runAutoBackup() {
      clearTimeout(state.autoBackupTimer);
      if (!autoBackupEnabled() || state.autoBackupRunning || !autoBackupPending()) return;
      state.autoBackupRunning = true;
      try {
        const res = await writeNativeBackup(autoBackupPlugin(), { silent: true });
        if (res.needsFolder) {
          state.backupNeedsFolder = true;
          renderExportStats();
          if (!state.backupWarned) {
            state.backupWarned = true;
            showToast('Auto backup paused: choose the backup folder again in Settings', null, { duration: 6000 });
          }
        }
      } catch (err) {
        if (!state.backupWarned) {
          state.backupWarned = true;
          showToast('Auto backup failed. Your entries are safe on this phone.', null, { duration: 6000 });
        }
      } finally {
        state.autoBackupRunning = false;
      }
    }
    function setAutoBackup(on) {
      db.settings.autoBackup = !!on;
      saveDB();
      renderExportStats();
      if (on) scheduleAutoBackup(1000);
    }

    // --- The copy in Google's backup (Settings, off until turned on) --------
    // Alden writes one file; Android puts it in the person's own Google backup
    // about once a day, and puts it back when Alden is installed again, where the
    // intro offers it (30-welcome.js). Entries and settings only: Google takes
    // 25 MB per app, too little for photos.
    const googleBackup = { supported: false, screenLock: false, problem: '' };
    function googleBackupPlugin() {
      const p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenStorage;
      return isNativeApp() && p && typeof p.writeGoogleBackup === 'function' ? p : null;
    }

    // The entries Android put back or Alden wrote; null when there are none.
    async function readGoogleCopy() {
      const plugin = googleBackupPlugin();
      if (!plugin) return null;
      try {
        const res = await plugin.readGoogleBackup();
        googleBackup.supported = !!res.supported;
        googleBackup.screenLock = !!res.screenLock;
        const copy = res.json ? JSON.parse(res.json) : null;
        return copy && Array.isArray(copy.entries) && copy.entries.length ? copy : null;
      } catch (e) {
        googleBackup.problem = 'The copy could not be read';
        return null;
      }
    }

    const googleBackupOn = () => !!db.settings.googleBackup && !db.settings.googleCopyWaiting && !state.isOverlayOnly && !!googleBackupPlugin();
    let googleBackupTimer = null;
    function scheduleGoogleBackup(delayMs = 20000) {
      if (!googleBackupOn()) return;
      clearTimeout(googleBackupTimer);
      googleBackupTimer = setTimeout(runGoogleBackup, delayMs);
    }
    const googleBackupPending = () => { try { return localStorage.getItem('alden_google_pending') === '1'; } catch (e) { return false; } };

    async function runGoogleBackup() {
      clearTimeout(googleBackupTimer);
      if (!googleBackupOn() || !googleBackupPending()) return;
      const entries = db.entries.map(e => {
        const src = e.photo ? getEntryPhotoSrc(e) : '';
        return e.photo ? { ...e, photo: `file:photos/${backupPhotoName(e, src || '')}` } : e;
      });
      try { localStorage.removeItem('alden_google_pending'); } catch (e) {} // a change from here on marks it again
      try {
        await googleBackupPlugin().writeGoogleBackup({ json: JSON.stringify({ version: BACKUP_FORMAT, exportedAt: new Date().toISOString(), settings: db.settings, entries }) });
        googleBackup.problem = '';
      } catch (err) {
        googleBackup.problem = /too big/.test((err && err.message) || '') ? 'Too many entries for Google’s backup. Use the backup folder' : 'The last copy could not be written';
        try { localStorage.setItem('alden_google_pending', '1'); } catch (e) {}
      }
      renderGoogleBackup();
    }

    async function setGoogleBackup(on) {
      db.settings.googleBackup = !!on;
      saveDB();
      renderGoogleBackup();
      if (on) return runGoogleBackup();
      clearTimeout(googleBackupTimer);
      try { await googleBackupPlugin().writeGoogleBackup({ json: '{}' }); } // empties Google's too, at its next backup
      catch (e) { googleBackup.problem = 'The copy could not be removed. Turn this on and off again'; renderGoogleBackup(); }
    }

    const googleBackupWords = () => googleBackup.screenLock
      ? 'Encrypted with your screen lock, about once a day. Photos are not included.'
      : 'This needs a screen lock on your phone, so the copy can be encrypted. Photos are not included.';

    function renderGoogleBackup() {
      const box = document.getElementById('google-backup');
      if (!box) return;
      box.classList.toggle('hidden', !googleBackup.supported);
      const waiting = !!db.settings.googleCopyWaiting, on = !!db.settings.googleBackup;
      document.getElementById('google-copy-waiting').classList.toggle('hidden', !waiting);
      document.getElementById('google-backup-row').classList.toggle('hidden', waiting);
      document.getElementById('setting-google-backup').checked = on;
      const words = document.getElementById('google-backup-words');
      words.textContent = on && googleBackup.problem ? googleBackup.problem
        : `${googleBackupWords()}${on ? ' Android’s own backup must be on too: phone Settings, Google, Backup.' : ''}`;
      words.style.color = on && (googleBackup.problem || !googleBackup.screenLock) ? 'var(--error)' : '';
    }

    async function restoreGoogleCopy() {
      const copy = await readGoogleCopy();
      if (!copy) { showToast('The copy could not be read'); return; }
      if (!applyRestoredBackupData(copy)) return;
      delete db.settings.googleCopyWaiting;
      setGoogleBackup(true);
    }
    function discardGoogleCopy() {
      delete db.settings.googleCopyWaiting;
      setGoogleBackup(false);
      showToast('The older copy was removed');
    }

    async function backupToLocalMarkdownFolder(forcePick = false) {
      const nativePlugin = autoBackupPlugin();
      if (nativePlugin) {
        try {
          const res = await writeNativeBackup(nativePlugin, { forcePick });
          if (res.cancelled) return;
          if (res.needsFolder) {
            state.backupNeedsFolder = true;
            renderExportStats();
            showToast('Backup folder is not available — tap Change folder', null, { duration: 6000 });
            return;
          }
          const photoNote = res.photosWritten ? `, ${res.photosWritten} photo${res.photosWritten === 1 ? '' : 's'}` : '';
          showToast(`Backed up${res.folderName ? ` to ${res.folderName}` : ''}${photoNote}`);
        } catch (err) {
          showToast('Backup failed — check folder permissions');
        }
        return;
      }

      const files = groupEntriesByDayMarkdown();
      const fileNames = Object.keys(files);
      const stamp = new Date().toISOString();
      const portableEntries = (db.entries || []).map(e => {
        if (e && typeof e.photo === 'string' && e.photo.startsWith('idb:')) {
          return Object.assign({}, e, { photo: getEntryPhotoSrc(e) || e.photo });
        }
        return e;
      });
      const allFiles = Object.assign({}, files, {
        '_alden_backup.json': JSON.stringify({ version: 13, exportedAt: stamp, settings: db.settings, entries: portableEntries }, null, 2)
      });

      const storagePlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenStorage;
      if (storagePlugin && typeof storagePlugin.writeBackupFiles === 'function') {
        try {
          const res = await storagePlugin.writeBackupFiles({
            filesJson: JSON.stringify(allFiles),
            forcePick: !!forcePick
          });
          if (res && res.cancelled) return;
          db.settings.lastBackupAt = stamp;
          if (res && res.folderName) db.settings.backupFolderName = String(res.folderName);
          saveDB();
          renderExportStats();
          const count = (res && res.written) ? res.written : Object.keys(allFiles).length;
          showToast(`Backed up ${count} files${res && res.folderName ? ` to ${res.folderName}` : ''}`);
          return;
        } catch (err) {
          showToast('Backup failed — check folder permissions');
          return;
        }
      }

      if (typeof window.showDirectoryPicker === 'function') {
        try {
          if (!state.backupDirHandle || forcePick) {
            state.backupDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
          }
          for (const fname of fileNames) {
            const fh = await state.backupDirHandle.getFileHandle(fname, { create: true });
            const writable = await fh.createWritable();
            await writable.write(files[fname]);
            await writable.close();
          }
          const jsonFh = await state.backupDirHandle.getFileHandle('_alden_backup.json', { create: true });
          const jsonWriter = await jsonFh.createWritable();
          await jsonWriter.write(allFiles['_alden_backup.json']);
          await jsonWriter.close();
          db.settings.lastBackupAt = stamp;
          if (state.backupDirHandle.name) db.settings.backupFolderName = state.backupDirHandle.name;
          saveDB();
          renderExportStats();
          showToast(`Backed up ${fileNames.length} day files to folder`);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }

      // Fallback when directory picker isn't supported or is sandboxed (e.g. iframe preview)
      const combined = fileNames.map(k => files[k]).join('\n---\n\n');
      const todayKey = toLocalDateKey(new Date());
      const outName = `alden-backup-${todayKey}.md`;
      try {
        const blob = new Blob([combined], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = outName; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (e) {}
      db.settings.lastBackupAt = stamp;
      saveDB();
      renderExportStats();
      showToast(`Backup downloaded (${outName})`);
    }

    // --- RESTORE BACKUP (Folder _quicklog_backup.json / per-day .md OR file picker) ---
    function parseMarkdownBackup(mdText, fallbackDateKey = null) {
      const lines = String(mdText || '').split(/\r?\n/);
      let currentDay = fallbackDateKey || toLocalDateKey(new Date());
      const entries = [];
      let current = null;

      const flush = () => {
        if (current) {
          current.text = current.text.trim();
          if (current.text) entries.push(current);
          current = null;
        }
      };

      const parseClockToHM = (label) => {
        if (!label || /all\s*day/i.test(label)) return null;
        const m = label.trim().match(/^(\d{1,2}):(\d{2})(?:\s*([ap]m))?$/i);
        if (!m) return null;
        let h = parseInt(m[1], 10);
        const min = parseInt(m[2], 10);
        const mer = (m[3] || '').toLowerCase();
        if (mer === 'pm' && h < 12) h += 12;
        if (mer === 'am' && h === 12) h = 0;
        if (h < 0 || h > 23 || min < 0 || min > 59) return null;
        return [h, min];
      };

      for (const raw of lines) {
        const line = raw.replace(/\r$/, '');
        const dayMatch = line.match(/^#\s+(?:(?:Alden|QuickLog)\s*·\s*)?(\d{4}-\d{2}-\d{2})\b/);
        if (dayMatch) {
          flush();
          currentDay = dayMatch[1];
          continue;
        }
        if (/^---+$/.test(line.trim())) {
          flush();
          continue;
        }
        const itemMatch = line.match(/^-\s+(?:\[([ xX])\]\s+)?\[([A-Z-]+)(?:\s+(UPCOMING))?\s*·\s*([^\]]+)\]\s*(.*)$/);
        if (itemMatch) {
          flush();
          const check = itemMatch[1];
          const typeTok = itemMatch[2].toLowerCase();
          const isFuture = !!itemMatch[3];
          const metaTail = itemMatch[4].split('·')[0].trim();
          const text = itemMatch[5] || '';
          const [y, mo, d] = currentDay.split('-').map(Number);
          const hm = parseClockToHM(metaTail);
          const tsDate = new Date(y, mo - 1, d, hm ? hm[0] : 9, hm ? hm[1] : 0, 0, 0);
          const type = typeTok === 'to-do' || typeTok === 'todo' ? 'todo' : (typeTok === 'notes' || typeTok === 'note' ? 'notes' : 'log');
          current = makeDemoEntry({
            id: 'res_' + Date.now() + '_' + entries.length + '_' + Math.random().toString(36).slice(2, 6),
            type,
            text,
            timestamp: tsDate.toISOString(),
            hasTime: !!hm,
            isFuture,
            isDated: true,
            archived: type === 'todo' && !!check && check.toLowerCase() === 'x',
            completedAt: type === 'todo' && !!check && check.toLowerCase() === 'x' ? tsDate.toISOString() : null
          });
          continue;
        }
        if (current && line.trim() !== '') {
          current.text += '\n' + line;
        }
      }
      flush();
      return entries;
    }

    // Turns one backup entry into a valid entry WITHOUT dropping fields we
    // don't list here (calendar links, future fields): start from the raw
    // object, then fix up the fields the app depends on.
    function normalizeRestoredEntry(raw, i, nowMs) {
      const type = raw.type === 'notes' ? 'notes' : (raw.type === 'todo' ? 'todo' : 'log');
      const ts = raw.timestamp && !isNaN(new Date(raw.timestamp).getTime()) ? raw.timestamp : new Date().toISOString();
      const isFuture = typeof raw.isFuture === 'boolean'
        ? (raw.isFuture && type !== 'notes')
        : (type === 'todo' && !raw.archived && new Date(ts).getTime() > nowMs + 60000);
      const arr = v => Array.isArray(v) ? v : [];
      return eventsToLogs(fixOldAllDay(makeDemoEntry(Object.assign({}, raw, {
        id: raw.id ? String(raw.id) : ('res_' + nowMs + '_' + i),
        type,
        text: String(raw.text || ''),
        timestamp: ts,
        hasTime: raw.hasTime !== false,
        isFuture,
        isDated: raw.isDated !== false,
        notify: !!raw.notify,
        repeat: raw.repeat || 'none',
        repeatDays: arr(raw.repeatDays),
        repeatMonthDays: arr(raw.repeatMonthDays),
        repeatInterval: raw.repeatInterval || 1,
        repeatByDay: raw.repeatByDay || null,
        repeatCount: raw.repeatCount || null,
        repeatUntil: raw.repeatUntil || null,
        repeatExcludeDays: arr(raw.repeatExcludeDays),
        durationMinutes: raw.durationMinutes || null,
        reminderTimes: arr(raw.reminderTimes),
        remindBefore: Number(raw.remindBefore) > 0 ? Number(raw.remindBefore) : null,
        archived: !!raw.archived,
        completedAt: raw.completedAt || null,
        // Links that let a completed to-do be put back (see undoCompletion).
        ...(raw.completedTodoId ? { completedTodoId: String(raw.completedTodoId) } : {}),
        ...(raw.completedLogId ? { completedLogId: String(raw.completedLogId) } : {}),
        ...(raw.doneFrom && raw.doneFrom.timestamp ? { doneFrom: { timestamp: String(raw.doneFrom.timestamp), repeatCount: Number(raw.doneFrom.repeatCount) || null } } : {}),
        photo: (typeof raw.photo === 'string' && raw.photo && !raw.photo.startsWith('file:')) ? raw.photo : null
      }))));
    }

    // Same type + same minute + same text = the same entry. Used to match
    // Markdown backups, whose entries have no stable ids.
    function entrySignature(e) {
      const t = new Date(e.timestamp).getTime();
      return `${e.type}|${isNaN(t) ? '' : Math.floor(t / 60000)}|${String(e.text || '').trim()}`;
    }

    // Restore MERGES the backup into the current data:
    //   - an entry in both (same id, or same signature) takes the backup version,
    //   - entries only in the backup are added,
    //   - entries created since the backup are kept.
    // The previous state can be brought back with Undo.
    function applyRestoredBackupData(payload) {
      let incomingEntries = null;
      let incomingSettings = null;
      if (Array.isArray(payload)) {
        incomingEntries = payload;
      } else if (payload && typeof payload === 'object' && Array.isArray(payload.entries)) {
        incomingEntries = payload.entries;
        if (payload.settings && typeof payload.settings === 'object') incomingSettings = payload.settings;
      }
      incomingEntries = (incomingEntries || []).filter(e => e && typeof e === 'object');
      if (!incomingEntries.length) {
        showToast('No entries found in backup');
        return false;
      }

      const nowMs = Date.now();
      const restored = incomingEntries.map((raw, i) => normalizeRestoredEntry(raw, i, nowMs));

      const before = { settings: JSON.parse(JSON.stringify(db.settings)), entries: db.entries.slice() };
      const byId = new Map(db.entries.map((e, idx) => [e.id, idx]));
      const bySig = new Map(db.entries.map((e, idx) => [entrySignature(e), idx]));
      const merged = db.entries.slice();
      let added = 0, updated = 0;
      restored.forEach(e => {
        let idx = byId.has(e.id) ? byId.get(e.id) : bySig.get(entrySignature(e));
        if (idx !== undefined) {
          const keepPhoto = !e.photo && merged[idx].photo ? { photo: merged[idx].photo } : {};
          merged[idx] = Object.assign({}, merged[idx], e, { id: merged[idx].id }, keepPhoto);
          updated++;
        } else {
          merged.push(e);
          byId.set(e.id, merged.length - 1);
          added++;
        }
      });

      if (incomingSettings) {
        const def = defaultData().settings;
        db.settings = Object.assign(def, db.settings, incomingSettings);
        db.settings.gcal = Object.assign(defaultData().settings.gcal, before.settings.gcal || {}, incomingSettings.gcal || {});
        db.settings.story = mergeStories(before.settings.story, incomingSettings.story);
      }
      db.entries = merged;
      saveDB();
      const reapply = () => {
        applyTheme(db.settings.themeId, db.settings.themeId === 'custom' ? db.settings.customAccent : null);
        applyFontScale(db.settings.fontScale || 'md');
        applyFontFamily(db.settings.fontFamily);
        renderAll();
        syncAldenCharacterUI();
      };
      reapply();
      showToast(`Restored: ${added} added, ${updated} updated`, () => {
        db.settings = before.settings;
        db.entries = before.entries;
        saveDB();
        reapply();
        showToast('Restore undone');
      }, { duration: 8000 });
      return true;
    }

    // Format 14 backups keep photos as files: swap each "file:photos/x" reference
    // for the image itself. Returns how many photos could not be found.
    async function loadBackupPhotos(payload, plugin, uri) {
      const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.entries) ? payload.entries : []);
      let missing = 0;
      for (const e of list) {
        if (!e || typeof e.photo !== 'string' || !e.photo.startsWith('file:photos/')) continue;
        const name = e.photo.slice('file:photos/'.length);
        let res = null;
        try {
          if (plugin && typeof plugin.readBackupPhoto === 'function') res = await plugin.readBackupPhoto({ name, uri: uri || '' });
        } catch (err) {}
        if (res && res.found && res.base64) e.photo = `data:${res.mime || 'image/jpeg'};base64,${res.base64}`;
        else { e.photo = null; missing++; }
      }
      return missing;
    }

    async function restoreFromBackup() {
      const storagePlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenStorage;
      if (storagePlugin && typeof storagePlugin.readBackupFolder === 'function') {
        try {
          const res = await storagePlugin.readBackupFolder({ forcePick: true });
          if (res && res.cancelled) return;
          if (res && res.folderName) {
            db.settings.backupFolderName = String(res.folderName);
            saveDB();
          }
          if (res && res.jsonText) {
            let parsed = null;
            try { parsed = JSON.parse(res.jsonText); } catch (e) {}
            if (parsed) {
              const missing = await loadBackupPhotos(parsed, storagePlugin, res.uri);
              if (applyRestoredBackupData(parsed)) {
                if (missing) setTimeout(() => showToast(`${missing} photo${missing === 1 ? '' : 's'} not found in the backup folder`, null, { duration: 6000 }), 8200);
                return;
              }
            }
          }
          if (res && res.mdFilesJson) {
            const mdMap = JSON.parse(res.mdFilesJson || '{}');
            const mdEntries = [];
            Object.keys(mdMap).forEach(name => {
              const dk = (name.match(/^(\d{4}-\d{2}-\d{2})\.md$/) || [])[1] || null;
              mdEntries.push(...parseMarkdownBackup(mdMap[name], dk));
            });
            if (mdEntries.length) {
              applyRestoredBackupData(mdEntries);
              return;
            }
          }
          showToast('No backup files found in folder');
          return;
        } catch (err) {
          showToast('Restore failed — check folder permissions');
          return;
        }
      }

      if (typeof window.showDirectoryPicker === 'function') {
        try {
          const dir = await window.showDirectoryPicker({ mode: 'read' });
          state.backupDirHandle = dir;
          try {
            let jh;
            try { jh = await dir.getFileHandle('_alden_backup.json'); }
            catch (_) { jh = await dir.getFileHandle('_quicklog_backup.json'); }
            const jf = await jh.getFile();
            const parsed = JSON.parse(await jf.text());
            if (applyRestoredBackupData(parsed)) return;
          } catch (e) {}

          const mdEntries = [];
          for await (const [name, handle] of dir.entries()) {
            if (handle.kind === 'file' && /\.md$/i.test(name)) {
              const f = await handle.getFile();
              const dk = (name.match(/^(\d{4}-\d{2}-\d{2})\.md$/) || [])[1] || null;
              mdEntries.push(...parseMarkdownBackup(await f.text(), dk));
            }
          }
          if (mdEntries.length) {
            applyRestoredBackupData(mdEntries);
            return;
          }
          showToast('No backup files found in folder');
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      const inp = document.getElementById('restore-backup-input');
      if (inp) { inp.value = ''; inp.click(); }
    }

    async function handleRestoreBackupFiles(e) {
      const files = Array.from((e && e.target && e.target.files) || []);
      if (!files.length) return;
      try {
        const jsonFile = files.find(f => /\.json$/i.test(f.name));
        if (jsonFile) {
          const parsed = JSON.parse(await jsonFile.text());
          applyRestoredBackupData(parsed);
          return;
        }
        const mdEntries = [];
        for (const f of files) {
          const dk = (f.name.match(/^(\d{4}-\d{2}-\d{2})\.md$/) || [])[1] || null;
          mdEntries.push(...parseMarkdownBackup(await f.text(), dk));
        }
        applyRestoredBackupData(mdEntries);
      } catch (err) {
        showToast('Could not read backup file');
      } finally {
        if (e && e.target) e.target.value = '';
      }
    }

