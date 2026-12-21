    function consumeNativeWidgetToggles() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (!plugin || typeof plugin.consumePendingToggles !== 'function') return;
        return plugin.consumePendingToggles().then(res => {
          if (!res || !res.ids) return;
          let ids = [];
          try { ids = JSON.parse(res.ids); } catch (e) {}
          if (!Array.isArray(ids) || !ids.length) return;
          const nowStr = new Date().toISOString();
          let changed = false;
          // Each queued tap says what the widget showed and what the user wants:
          //   { id, done: true|false, ts: <timestamp shown> }
          // Applying the same tap twice must not undo it, so we compare against
          // the desired state instead of flipping. (Plain string ids come from
          // older app versions and mean "toggle".)
          ids.forEach(q => {
            const tap = typeof q === 'string' ? { id: q, legacy: true } : (q || {});
            const item = db.entries.find(e => e.id === tap.id && e.type === 'todo');
            if (!item) return;
            if (!item.archived && item.repeat && item.repeat !== 'none') {
              if (tap.done === false) return;
              if (tap.ts && tap.ts !== item.timestamp) return; // that occurrence was already completed
              const nextTs = typeof advanceRecurringDate === 'function' ? advanceRecurringDate(item) : null;
              if (db.settings.autoLogTodo) {
                db.entries.unshift({
                  id: nextEntryId('log'),
                  type: 'log', text: `Completed: ${item.text}`,
                  timestamp: nowStr, hasTime: true, isDated: true, isFuture: false, notify: false,
                  repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null,
                  repeatCount: null, repeatUntil: null, repeatExcludeDays: [], durationMinutes: item.durationMinutes || null,
                  reminderTimes: [], archived: false, photo: null
                });
              }
              if (item.repeatCount) item.repeatCount -= 1;
              if ((item.repeatCount && item.repeatCount <= 0) || !nextTs) {
                item.archived = true;
                item.isFuture = false;
                item.completedAt = nowStr;
              } else {
                item.timestamp = nextTs;
                item.isFuture = new Date(nextTs).getTime() > Date.now() + 5 * 60 * 1000;
              }
              if (typeof syncEntryToNativeCalendar === 'function') syncEntryToNativeCalendar(item);
            } else {
              const wantDone = tap.legacy ? !item.archived : tap.done !== false;
              if (!!item.archived === wantDone) return;
              item.archived = wantDone;
              if (!wantDone) item.completedAt = null;
              if (item.archived) {
                item.isFuture = false;
                item.completedAt = nowStr;
                if (db.settings.autoLogTodo) {
                  db.entries.unshift({
                    id: nextEntryId('log'),
                    type: 'log', text: `Completed: ${item.text}`,
                    timestamp: nowStr, hasTime: true, isDated: true, isFuture: false, notify: false,
                    repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null,
                    repeatCount: null, repeatUntil: null, repeatExcludeDays: [], durationMinutes: item.durationMinutes || null,
                    reminderTimes: [], archived: false, photo: null
                  });
                }
                if (item.gcalEventId && typeof syncEntryToNativeCalendar === 'function') {
                  syncEntryToNativeCalendar(item);
                }
              }
            }
            changed = true;
          });
          if (changed) {
            saveDB();
            renderAll();
          }
        }).catch(() => {});
      } catch (e) {}
    }

    function syncNativeWidget() {
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (!plugin || typeof plugin.syncWidgetData !== 'function' || !db || !Array.isArray(db.entries)) return;
        const themeObj = THEMES.find(t => t.id === (db.settings && db.settings.themeId)) || THEMES[0];
        const accentHex = (db.settings && db.settings.themeId === 'custom' && db.settings.customAccent)
          ? db.settings.customAccent
          : (themeObj.accent || '#4d7c6f');
        const pal = (db.settings && db.settings.themeId === 'custom' && db.settings.customAccent && typeof derivePaletteFromHex === 'function')
          ? derivePaletteFromHex(db.settings.customAccent)
          : themeObj.palette;
        const todayKey = toLocalDateKey(new Date());
        const yestKey = toLocalDateKey(new Date(Date.now() - 86400000));
        const futureLimit = Math.max(0, Math.min(10, (db.settings && db.settings.widgetFutureCount != null) ? db.settings.widgetFutureCount : 3));
        const futureTodos = db.entries
          .filter(e => e.type === 'todo' && !e.archived && e.isFuture)
          .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
          .slice(0, futureLimit)
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const undatedLimit = Math.max(0, (db.settings && db.settings.widgetUndatedCount != null) ? db.settings.widgetUndatedCount : 3);
        const undated = db.entries
          .filter(e => e.type === 'todo' && !e.archived && !e.isFuture && e.isDated === false)
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          .slice(0, undatedLimit);
        const undatedIds = new Set(undated.map(e => e.id));
        const rollOverdue = !db.settings || db.settings.autoRollMissedTodos !== false;
        const rolledMissed = rollOverdue
          ? db.entries
              .filter(e => isOverdueTodo(e) && !undatedIds.has(e.id))
              .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          : [];
        const rolledIds = new Set(rolledMissed.map(e => e.id));
        const recent = db.entries
          .filter(e => !e.isFuture && !e.archived && !undatedIds.has(e.id) && !rolledIds.has(e.id))
          .filter(e => {
            const dk = toLocalDateKey(e.timestamp);
            return dk === todayKey || dk === yestKey;
          })
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const mapWidgetItem = e => {
          const isFut = !!e.isFuture;
          const isOverdue = !isFut && !e.archived && e.type === 'todo' && e.isDated !== false && toLocalDateKey(e.timestamp) < todayKey;
          const timeTxt = (isFut || isOverdue)
            ? formatShortMonthDay(e.timestamp)
            : (e.type === 'todo' && e.isDated === false ? '' : (e.hasTime === false && e.isDated !== false ? formatShortMonthDay(e.timestamp) : formatShortTime(e.timestamp)));
          const color = e.type === 'todo' && e.archived ? pal.done : (e.type === 'notes' ? pal.notes : (e.type === 'todo' ? pal.todo : pal.log));
          return {
            id: String(e.id || ''),
            ts: String(e.timestamp || ''),
            type: String(e.type || 'log'),
            text: String((e.text || '').split('\n')[0]).slice(0, 120),
            time: String(timeTxt || ''),
            dayKey: (e.type === 'todo' && e.isDated === false && !isFut && !isOverdue) ? 'undated' : toLocalDateKey(e.timestamp),
            archived: !!e.archived,
            isFuture: isFut,
            isOverdue: isOverdue,
            hasPhoto: !!e.photo,
            color: color || accentHex
          };
        };
        const merged = [];
        futureTodos.forEach(e => merged.push(mapWidgetItem(e)));
        const midItems = undated.concat(rolledMissed);
        if (futureTodos.length && (midItems.length || recent.length)) {
          merged.push({ isDivider: true, type: 'divider' });
        }
        midItems.forEach(e => merged.push(mapWidgetItem(e)));
        if (midItems.length && recent.length) {
          merged.push({ isDivider: true, type: 'divider' });
        }
        recent.forEach(e => merged.push(mapWidgetItem(e)));
        plugin.syncWidgetData({
          entries: JSON.stringify(merged.slice(0, 38)),
          futureCount: futureTodos.length,
          accent: String(accentHex),
          fontScale: String((db.settings && db.settings.fontScale) || 'md')
        });
      } catch (e) {}
    }

    function finishNativeOverlayIfNeeded() {
      if (!state.isOverlayOnly) return;
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (plugin && typeof plugin.finishOverlay === 'function') {
          plugin.finishOverlay();
        }
      } catch (e) {}
    }

    function handleNativeOverlayBack() {
      const markupModal = document.getElementById('photo-markup-modal');
      if (markupModal && markupModal.classList.contains('is-open')) {
        if (typeof closePhotoMarkup === 'function') closePhotoMarkup();
        return;
      }
      const openPop = ['floating-cal-2d', 'floating-time-pop', 'floating-repeat-pop', 'settings-time-drum-pop']
        .some(id => document.getElementById(id)?.classList.contains('is-open'));
      if (openPop) {
        if (typeof closeAllFloatingPopovers === 'function') closeAllFloatingPopovers();
        return;
      }
      const notesModal = document.getElementById('notes-fullscreen-modal');
      if (notesModal && notesModal.classList.contains('is-open')) {
        if (typeof closeFullscreenNoteEditor === 'function') closeFullscreenNoteEditor();
        return;
      }
      const ov = document.getElementById('capture-overlay');
      if (ov && ov.classList.contains('is-open')) {
        if (typeof closeOverlay === 'function') closeOverlay();
        return;
      }
      finishNativeOverlayIfNeeded();
    }

    function handleNativeAppBack() {
      const markupModal = document.getElementById('photo-markup-modal');
      if (markupModal && markupModal.classList.contains('is-open')) {
        if (typeof closePhotoMarkup === 'function') closePhotoMarkup();
        return;
      }
      const lb = document.getElementById('photo-lightbox');
      if (lb && !lb.classList.contains('hidden')) {
        if (typeof closePhotoLightbox === 'function') closePhotoLightbox();
        return;
      }
      const rulesModal = document.getElementById('autotag-rules-modal');
      if (rulesModal && rulesModal.classList.contains('is-open')) {
        if (typeof closeAutoTagRulesModal === 'function') closeAutoTagRulesModal();
        return;
      }
      const gotoModal = document.getElementById('goto-date-modal');
      if (gotoModal && gotoModal.classList.contains('is-open')) {
        if (typeof closeGotoDateModal === 'function') closeGotoDateModal();
        return;
      }
      const openPop = ['floating-cal-2d', 'floating-time-pop', 'floating-repeat-pop', 'settings-time-drum-pop']
        .some(id => document.getElementById(id)?.classList.contains('is-open'));
      if (openPop) {
        if (typeof closeAllFloatingPopovers === 'function') closeAllFloatingPopovers();
        return;
      }
      const notesModal = document.getElementById('notes-fullscreen-modal');
      if (notesModal && notesModal.classList.contains('is-open')) {
        if (typeof closeFullscreenNoteEditor === 'function') closeFullscreenNoteEditor();
        return;
      }
      if (state.editingEntryId) {
        if (typeof cancelInlineEdit === 'function') cancelInlineEdit();
        return;
      }
      const inlineBox = document.getElementById('app-inline-composer');
      if (inlineBox && inlineBox.classList.contains('is-open')) {
        if (typeof closeInlineComposer === 'function') closeInlineComposer();
        return;
      }
      if (state.appTab === 'export') {
        if (typeof setAppTab === 'function') setAppTab(state.lastNonSettingsTab || 'timeline');
        return;
      }
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (plugin && typeof plugin.minimizeApp === 'function') plugin.minimizeApp();
      } catch (e) {}
    }

    function handleWidgetLaunchAction(detail) {
      if (!detail || !detail.action) return;
      const sig = `${detail.action}|${detail.mode || ''}|${detail.entryId || ''}|${detail.transcript || ''}`;
      const nowMs = Date.now();
      if (state._lastLaunchSig === sig && state._lastLaunchAt && (nowMs - state._lastLaunchAt) < 1200) {
        return;
      }
      state._lastLaunchSig = sig;
      state._lastLaunchAt = nowMs;
      const action = detail.action;
      if (isNativeApp()) {
        db = loadDB();
      }
      if (detail.overlayOnly) {
        state.isOverlayOnly = true;
        document.body.classList.remove('is-native-app');
        document.body.classList.add('is-overlay-only');
        if (action === 'voice_wait' || action === 'photo_wait') {
          return;
        }
        if (action === 'edit' && detail.entryId) {
          openOverlayForEdit(detail.entryId);
          return;
        }
        if (action === 'photo_result') {
          const camMode = detail.mode === 'auto' ? 'log' : (['log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'log');
          const dataUrl = String(detail.transcript || '').trim();
          if (camMode === 'notes') {
            openFullscreenNoteEditor(null);
            if (dataUrl) {
              state.notesFsPhoto = dataUrl;
              const img = document.getElementById('notes-fs-photo-img');
              const lbl = document.getElementById('notes-fs-photo-label');
              const prev = document.getElementById('notes-fs-photo-preview');
              if (img) img.src = dataUrl;
              if (lbl) lbl.textContent = 'Photo attached';
              if (prev) prev.classList.remove('hidden');
            }
            return;
          }
          openOverlay(camMode);
          if (dataUrl && state.composers.overlay) {
            state.composers.overlay.photo = dataUrl;
            const img = document.getElementById('overlay-photo-img');
            const lbl = document.getElementById('overlay-photo-label');
            const prev = document.getElementById('overlay-photo-preview');
            if (img) img.src = dataUrl;
            if (lbl) lbl.textContent = 'Photo attached';
            if (prev) prev.classList.remove('hidden');
          }
          return;
        }
        if (action === 'voice_result') {
          const vMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
          const transcript = String(detail.transcript || '').trim();
          if (vMode === 'notes') {
            openFullscreenNoteEditor(null);
            const ta = document.getElementById('notes-fs-textarea');
            if (ta) { ta.value = transcript; ta.focus(); }
            return;
          }
          openOverlay(vMode);
          const inp = document.getElementById('overlay-input');
          if (inp && transcript) {
            inp.value = transcript;
            updateComposerLive('overlay');
          }
          return;
        }
        if (action === 'camera') {
          const camMode = detail.mode === 'auto' ? 'log' : (['log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'log');
          openOverlay(camMode, { skipKbd: true });
          setTimeout(() => { if (typeof openPhotoPicker === 'function') openPhotoPicker(camMode === 'notes' ? 'notesfs' : 'overlay'); }, 150);
          return;
        }
        if (action === 'voice') {
          const vMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
          openOverlay(vMode, { skipKbd: true });
          setTimeout(() => { if (typeof startVoiceCapture === 'function') startVoiceCapture(vMode === 'notes' ? 'notesfs' : 'overlay'); }, 150);
          return;
        }
        const capMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
        openOverlay(capMode);
        return;
      }
      if (action === 'app') {
        setAppTab('timeline');
        renderAll();
        return;
      }
      if (action === 'edit' && detail.entryId) {
        if (state.appTab === 'export') setAppTab('timeline');
        if (typeof startInlineEdit === 'function') startInlineEdit(detail.entryId);
        return;
      }
      if (action === 'capture' || action === 'camera' || action === 'voice') {
        if (state.appTab === 'export') setAppTab('timeline');
        const mode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
        const box = document.getElementById('app-inline-composer');
        state.composers.inline = makeComposerState(mode);
        const inp = document.getElementById('inline-input');
        if (inp) inp.value = '';
        const prev = document.getElementById('inline-photo-preview');
        if (prev) prev.classList.add('hidden');
        if (box) box.classList.add('is-open');
        const newBtn = document.getElementById('app-new-btn');
        if (newBtn) newBtn.classList.add('hidden');
        updateComposerLive('inline');
        if (action === 'camera') {
          setTimeout(() => { if (typeof openPhotoPicker === 'function') openPhotoPicker('inline'); }, 150);
        } else if (action === 'voice') {
          setTimeout(() => { if (typeof startVoiceCapture === 'function') startVoiceCapture('inline'); }, 150);
        } else {
          setTimeout(() => { if (inp) inp.focus(); }, 120);
        }
      }
    }

