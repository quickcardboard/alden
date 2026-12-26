    // --- MORNING NON-DATED TO-DO REMINDER ---
    function triggerMorningTodoReminder() {
      const undated = db.entries.filter(e => e.type === 'todo' && !e.isFuture && !e.archived && e.isDated === false);
      if (!undated.length) {
        showToast('No non-dated to-dos pending right now!');
        return;
      }
      const timeStr = formatHHMM(db.settings.morningTodoTime || '08:00');
      const previewList = undated.slice(0, 3).map(e => e.text).join(' · ');
      document.getElementById('notif-title').textContent = `Morning To-Do Check-In (${timeStr})`;
      document.getElementById('notif-body').textContent = `${undated.length} non-dated to-do${undated.length === 1 ? '' : 's'}: ${previewList}${undated.length > 3 ? ` +${undated.length - 3} more` : ''}`;
      state.activeNotifId = undated[0].id;
      document.getElementById('future-notif-banner').classList.add('is-visible');
      setMobilePane('home');
    }

    // --- EXPORT ---
    function renderExportStats() {
      refreshPhoneCheck();
      const kb = (new Blob([JSON.stringify(db)]).size / 1024).toFixed(1);
      document.getElementById('storage-stats').textContent = `${db.entries.length} entries · ${kb} KB local`;
      const g = id => document.getElementById(id);
      if (g('setting-strip-title')) g('setting-strip-title').checked = !!db.settings.stripTitle;
      const tlCount = db.settings.timelineUndatedCount ?? 3;
      const tfCount = db.settings.timelineFutureCount ?? 10;
      const wgCount = db.settings.widgetUndatedCount ?? 3;
      const wfCount = db.settings.widgetFutureCount ?? 3;
      if (g('setting-timeline-undated-val')) g('setting-timeline-undated-val').textContent = String(tlCount);
      if (g('setting-timeline-future-val')) g('setting-timeline-future-val').textContent = String(tfCount);
      if (g('setting-widget-undated-val')) g('setting-widget-undated-val').textContent = String(wgCount);
      if (g('setting-widget-future-val')) g('setting-widget-future-val').textContent = String(wfCount);
      const tlDec = g('setting-timeline-undated-dec'), tlInc = g('setting-timeline-undated-inc');
      const tfDec = g('setting-timeline-future-dec'), tfInc = g('setting-timeline-future-inc');
      const wgDec = g('setting-widget-undated-dec'), wgInc = g('setting-widget-undated-inc');
      const wfDec = g('setting-widget-future-dec'), wfInc = g('setting-widget-future-inc');
      if (tlDec) { tlDec.disabled = tlCount <= 0; tlDec.style.opacity = tlCount <= 0 ? '0.35' : '1'; }
      if (tlInc) { tlInc.disabled = tlCount >= 10; tlInc.style.opacity = tlCount >= 10 ? '0.35' : '1'; }
      if (tfDec) { tfDec.disabled = tfCount <= 0; tfDec.style.opacity = tfCount <= 0 ? '0.35' : '1'; }
      if (tfInc) { tfInc.disabled = tfCount >= 20; tfInc.style.opacity = tfCount >= 20 ? '0.35' : '1'; }
      if (wgDec) { wgDec.disabled = wgCount <= 0; wgDec.style.opacity = wgCount <= 0 ? '0.35' : '1'; }
      if (wgInc) { wgInc.disabled = wgCount >= 6; wgInc.style.opacity = wgCount >= 6 ? '0.35' : '1'; }
      if (wfDec) { wfDec.disabled = wfCount <= 0; wfDec.style.opacity = wfCount <= 0 ? '0.35' : '1'; }
      if (wfInc) { wfInc.disabled = wfCount >= 10; wfInc.style.opacity = wfCount >= 10 ? '0.35' : '1'; }
      if (g('setting-default-notify')) g('setting-default-notify').checked = db.settings.defaultNotify !== false;
      if (g('setting-morning-reminder')) g('setting-morning-reminder').checked = !!db.settings.morningTodoReminder;
      if (g('setting-morning-time-label')) g('setting-morning-time-label').textContent = formatHHMM(db.settings.morningTodoTime || '08:00');
      if (g('setting-gestures-enabled')) g('setting-gestures-enabled').checked = db.settings.gesturesEnabled !== false;
      if (g('setting-autoroll-missed')) g('setting-autoroll-missed').checked = db.settings.autoRollMissedTodos !== false;
      if (g('setting-haptics-enabled')) g('setting-haptics-enabled').checked = db.settings.hapticsEnabled !== false;
      if (g('setting-biometric-lock')) g('setting-biometric-lock').checked = !!db.settings.biometricLock;
      if (g('lock-now-btn')) g('lock-now-btn').classList.toggle('hidden', !db.settings.biometricLock);
      applyFontScale(db.settings.fontScale || 'md');
      applyFontFamily(db.settings.fontFamily);
      applyColorMode(db.settings.colorMode || 'system');
      syncDateTimeControlsUI();
      const bk = g('backup-status-text');
      if (bk) {
        const folderLabel = db.settings.backupFolderName ? ` (${db.settings.backupFolderName})` : '';
        bk.textContent = state.backupNeedsFolder
          ? 'Folder access was lost · tap Change folder to pick it again'
          : db.settings.lastBackupAt
            ? `Last backed up ${formatDate(db.settings.lastBackupAt)} · ${formatTime(db.settings.lastBackupAt)}${folderLabel}`
            : 'Not backed up yet · entries, photos and per-day .md files';
        bk.style.color = state.backupNeedsFolder ? 'var(--error)' : '';
      }
      if (g('setting-auto-backup')) g('setting-auto-backup').checked = db.settings.autoBackup !== false;
      renderGoogleBackup();
      renderGCalSettingsUI();
      syncAutoTagCountUI();
    }

    async function exportData(fmt) {
      let content = '', mime = 'text/plain', filename = `alden-export.${fmt}`;
      if (fmt === 'json') { content = JSON.stringify(db.entries, null, 2); mime = 'application/json'; }
      else if (fmt === 'csv') {
        const rows = [['id', 'type', 'timestamp', 'hasTime', 'isFuture', 'repeat', 'repeatCount', 'notify', 'archived', 'text']];
        db.entries.forEach(e => rows.push([e.id, e.type, e.timestamp, e.hasTime !== false, e.isFuture, e.repeat || 'none', e.repeatCount || '', !!e.notify, e.archived, `"${(e.text || '').replace(/"/g, '""')}"`]));
        content = rows.map(r => r.join(',')).join('\n'); mime = 'text/csv';
      } else {
        content = '# Alden Export\n\n' + db.entries.map(e => {
          const dtLabel = e.hasTime === false ? formatDate(e.timestamp) : `${formatDate(e.timestamp)} ${formatTime(e.timestamp)}`;
          return `- **[${e.isFuture ? 'FUTURE ' : ''}${e.type.toUpperCase()}]** (${dtLabel}${e.repeat && e.repeat !== 'none' ? ` · ↻ ${repeatSummary(e)}` : ''}) ${e.type === 'todo' ? (e.archived ? '[x] ' : '[ ] ') : ''}${e.text}`;
        }).join('\n');
        mime = 'text/markdown';
      }
      document.getElementById('export-preview-title').textContent = filename;
      document.getElementById('export-preview-content').textContent = content;
      document.getElementById('export-preview-box').classList.remove('hidden');

      const storagePlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenStorage;
      if (storagePlugin && typeof storagePlugin.saveFileAs === 'function') {
        try {
          const res = await storagePlugin.saveFileAs({ filename, mimeType: mime, content });
          if (res && res.cancelled) return;
          showToast(`Saved ${filename}`);
        } catch (e) {
          showToast('Export failed — try again');
        }
        return;
      }

      try {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (e) {}
      showToast(`Exported ${filename}`);
    }

    // Opens a draft in the email app. It holds the version and phone model, never
    // entries, and the person reads it before sending.
    const FEEDBACK_EMAIL = 'tlioudevelop@gmail.com';
    async function sendFeedback() {
      const plugin = isNativeApp() && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      let about = '';
      try {
        const s = await plugin.phoneStatus();
        about = `Alden ${s.version}, ${s.phone}`;
      } catch (e) {} // in the browser, or no answer: write without it
      const draft = { to: FEEDBACK_EMAIL, subject: 'Alden feedback', body: `\n\n\n${about ? `--\n${about}` : ''}` };
      try {
        if (plugin) await plugin.writeEmail(draft);
        else window.location.href = `mailto:${draft.to}?subject=${encodeURIComponent(draft.subject)}`;
      } catch (e) {
        showToast(`No email app here. Write to ${FEEDBACK_EMAIL}`, () => {
          navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(() => showToast('Address copied')).catch(() => showToast(FEEDBACK_EMAIL, null, { duration: 6000 }));
        }, { action: 'Copy', duration: 8000 });
      }
    }

    function copyExportText() {
      const txt = document.getElementById('export-preview-content').textContent;
      navigator.clipboard?.writeText(txt).then(() => showToast('Copied')).catch(() => showToast('Select text to copy'));
    }

    function clearAllLocalData() {
      const prevEntries = db.entries.slice(), prevStory = db.settings.story;
      if (!prevEntries.length) { showToast('No entries to clear'); return; }
      db.entries = [];
      delete db.settings.story; // Alden's cards quote and count the entries
      saveDB();
      renderAldenButton();
      dismissNotification();
      renderAll();
      showToast('All entries cleared', () => {
        db.entries = prevEntries;
        if (prevStory) db.settings.story = prevStory;
        saveDB();
        renderAldenButton();
        renderAll();
      });
    }

    function resetDemoData() {
      const keep = { ...db.settings };
      db = defaultData(); db.settings = keep;
      saveDB(); dismissNotification(); renderAll(); showToast('Demo restored');
    }

