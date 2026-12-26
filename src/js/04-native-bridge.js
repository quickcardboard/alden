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
              if (tap.done === false) {
                // Un-ticked in the widget after this occurrence was completed.
                if (item.doneFrom && item.doneFrom.timestamp === tap.ts) { undoCompletion(item); changed = true; }
                return;
              }
              if (tap.ts && tap.ts !== item.timestamp) {
                if (!(new Date(tap.ts) > new Date(item.timestamp))) return; // that occurrence was already completed
                item.timestamp = tap.ts; // done from a later day's reminder: the missed ones are behind it
              }
              const nextTs = typeof advanceRecurringDate === 'function' ? advanceRecurringDate(item) : null;
              noteCompletion(item, nowStr);
              const counted = !!item.repeatCount;
              if (counted) item.repeatCount -= 1;
              if ((counted && item.repeatCount <= 0) || !nextTs) {
                item.archived = true;
                item.isFuture = false;
                item.completedAt = nowStr;
              } else {
                item.timestamp = nextTs;
                item.isFuture = new Date(nextTs).getTime() > Date.now();
              }
              if (typeof syncEntryToNativeCalendar === 'function') syncEntryToNativeCalendar(item);
            } else {
              const wantDone = tap.legacy ? !item.archived : tap.done !== false;
              if (!!item.archived === wantDone) return;
              if (!wantDone) { undoCompletion(item); changed = true; return; }
              noteCompletion(item, nowStr);
              item.archived = true;
              item.isFuture = false;
              item.completedAt = nowStr;
              if (item.gcalEventId && typeof syncEntryToNativeCalendar === 'function') syncEntryToNativeCalendar(item);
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
          .filter(e => e.type !== 'notes' && !e.archived && e.isFuture)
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
            return dk === todayKey || (dk === yestKey && !isBesideDate(e));
          })
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        const mapWidgetItem = e => {
          const isFut = !!e.isFuture;
          const isOverdue = isOverdueTodo(e);
          // Upcoming rows sit under a dated separator, so they show their time.
          const timeTxt = isFut
            ? (e.hasTime === false ? '' : formatShortTime(e.timestamp))
            : isOverdue ? overdueStamp(e)
            : (e.type === 'todo' && e.isDated === false ? '' : (e.hasTime === false && e.isDated !== false ? formatShortMonthDay(e.timestamp) : formatShortTime(e.timestamp)));
          const color = e.type === 'todo' && e.archived ? pal.done : (e.type === 'notes' ? pal.notes : (e.type === 'todo' ? pal.todo : pal.log));
          return {
            id: String(e.id || ''),
            ts: String(e.timestamp || ''),
            type: String(e.type || 'log'),
            text: String((e.text || '').split('\n')[0]).slice(0, 120),
            full: String(e.text || '').slice(0, 600),
            time: String(timeTxt || ''),
            dayKey: (e.type === 'todo' && e.isDated === false && !isFut && !isOverdue) ? 'undated' : toLocalDateKey(e.timestamp),
            archived: !!e.archived,
            isFuture: isFut,
            allDay: isFut && e.hasTime === false,
            besideDate: isBesideDate(e), // the widget puts it in the Today heading
            isOverdue: isOverdue,
            hasPhoto: !!e.photo,
            color: color || accentHex
          };
        };
        // Separators carry the day they start, like in the app's own lists. The widget
        // works them out again each time it draws (AldenWidgetProvider.byDay): keep the two alike.
        const merged = [];
        const separator = label => merged.push({ isDivider: true, type: 'divider', label });
        const dayLabel = iso => {
          const key = toLocalDateKey(iso);
          const name = formatDateKeyLabel(key);
          return key > todayKey && name !== 'Tomorrow'
            ? new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : name;
        };
        let lastDay = null;
        const allDayToday = futureTodos.filter(e => e.hasTime === false && toLocalDateKey(e.timestamp) === todayKey);
        futureTodos.filter(e => !allDayToday.includes(e)).forEach(e => {
          const key = toLocalDateKey(e.timestamp);
          if (key !== lastDay) { separator(key === todayKey ? 'Later today' : dayLabel(e.timestamp)); lastDay = key; }
          merged.push(mapWidgetItem(e));
        });
        separator('Today');
        merged[merged.length - 1].isToday = true; // the widget opens here, past the upcoming rows
        allDayToday.forEach(e => merged.push({ ...mapWidgetItem(e), time: 'All day' }));
        undated.concat(rolledMissed).forEach(e => merged.push(mapWidgetItem(e)));
        lastDay = todayKey;
        recent.forEach(e => {
          const key = toLocalDateKey(e.timestamp);
          if (key !== lastDay) { separator(dayLabel(e.timestamp)); lastDay = key; }
          merged.push(mapWidgetItem(e));
        });
        plugin.syncWidgetData({
          entries: JSON.stringify(merged.slice(0, 48)),
          futureCount: futureTodos.length,
          accent: String(accentHex),
          autoLog: !!db.settings.autoLogTodo, // these three: a "Completed" row made by the widget itself
          logColor: pal.log || accentHex,
          h24: is24Hour(),
          ...aldenLogoData(accentHex),
          colorMode: ['light', 'dark'].includes(db.settings.colorMode) ? db.settings.colorMode : 'system',
          fontScale: String((db.settings && db.settings.fontScale) || 'md')
        });
      } catch (e) {}
    }

    function finishNativeOverlayIfNeeded() {
      if (!state.isOverlayOnly) return;
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (plugin && typeof plugin.finishOverlay === 'function') {
          // Closing ends this page: let a calendar write finish first.
          if (calendarBusy) Promise.race([calendarQueue, new Promise(r => setTimeout(r, 1500))]).then(() => plugin.finishOverlay());
          else plugin.finishOverlay();
        }
      } catch (e) {}
    }

    function handleNativeOverlayBack() {
      const markupModal = document.getElementById('photo-markup-modal');
      if (markupModal && markupModal.classList.contains('is-open')) {
        if (typeof closePhotoMarkup === 'function') closePhotoMarkup();
        return;
      }
      const openPop = isSettingsDrumOpen() || isWhenSheetOpen();
      if (openPop) {
        if (typeof closeAllFloatingPopovers === 'function') closeAllFloatingPopovers();
        return;
      }
      // Back saves what was typed (leaveEditor); only Cancel discards.
      const notesModal = document.getElementById('notes-fullscreen-modal');
      if (notesModal && notesModal.classList.contains('is-open')) {
        leaveEditor('notesfs');
        return;
      }
      const ov = document.getElementById('capture-overlay');
      if (ov && ov.classList.contains('is-open')) {
        leaveEditor('overlay');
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
      if (isWelcomeOpen()) { welcomeBack(); return; }
      if (isStoryOpen()) { storyBack(); return; }
      const gotoModal = document.getElementById('goto-date-modal');
      if (gotoModal && gotoModal.classList.contains('is-open')) {
        if (typeof closeGotoDateModal === 'function') closeGotoDateModal();
        return;
      }
      const openPop = isSettingsDrumOpen() || isWhenSheetOpen();
      if (openPop) {
        if (typeof closeAllFloatingPopovers === 'function') closeAllFloatingPopovers();
        return;
      }
      // Back saves what was typed (leaveEditor); only Cancel discards.
      const notesModal = document.getElementById('notes-fullscreen-modal');
      if (notesModal && notesModal.classList.contains('is-open')) {
        leaveEditor('notesfs');
        return;
      }
      if (state.editingEntryId) {
        leaveEditor('rowedit');
        return;
      }
      const inlineBox = document.getElementById('app-inline-composer');
      if (inlineBox && inlineBox.classList.contains('is-open')) {
        leaveEditor('inline');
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

    // --- SAVED FROM ANOTHER APP (the phone's Share menu, ShareActivity) ---
    // Kept as a note: nothing is read out of a stranger's words, no dates and no
    // tasks. #saved makes them easy to find and keeps them out of Alden's cards.
    const SAVED_RE = /(?:^|\s)#saved\b/i;
    const TRACKING_RE = /^(?:utm_\w+|fbclid|gclid|dclid|msclkid|igsh|igshid|mc_cid|mc_eid|si|ref_src|ref_url|share_id|_r|_t)=/i;
    function cleanLink(url) {
      const [, base, query, hash] = url.match(/^([^?#]*)(?:\?([^#]*))?(#.*)?$/);
      const kept = (query || '').split('&').filter(p => p && !TRACKING_RE.test(p));
      return base + (kept.length ? `?${kept.join('&')}` : '') + (hash || '').replace(/:~:text=.*$/, '').replace(/^#$/, '');
    }
    function sharedNoteText({ title, text } = {}) {
      const links = [];
      const body = String(text || '').slice(0, 8000).replace(/https?:\/\/[^\s<>"]+/gi, u => {
        const link = cleanLink(u);
        if (!links.includes(link)) links.push(link);
        return ' ';
      }).split('\n').map(l => l.replace(/[^\S\n]+/g, ' ').trim()).filter(Boolean).join('\n');
      let head = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (/^https?:/i.test(head) || body.toLowerCase().includes(head.toLowerCase())) head = '';
      if (!head && !body && links.length) head = `Saved from ${links[0].replace(/^https?:\/\/(?:www\.|m\.)?/i, '').split(/[/?#:]/)[0]}`;
      const parts = [head, body, ...links].filter(Boolean);
      return parts.length ? `${parts.join('\n')}\n#saved` : '';
    }
    function openShared(detail) {
      let shared = {};
      try { shared = JSON.parse(detail.transcript || '{}') || {}; } catch (e) {}
      const text = sharedNoteText(shared), photo = /^data:image\//.test(shared.image || '') ? shared.image : '';
      const input = document.getElementById('overlay-input'), ov = document.getElementById('capture-overlay');
      // Something is still being written in the pop-up: add to it, never replace it.
      const adding = ov.classList.contains('is-open') && (input.value.trim() || (state.composers.overlay && state.composers.overlay.photo));
      if (!adding) openOverlay(text ? 'notes' : 'log', { skipKbd: true });
      if (text) input.value = adding && input.value.trim() ? `${input.value.trimEnd()}\n${text}` : text;
      if (photo && !state.composers.overlay.photo) showOverlayPhoto(photo);
      if (text) updateComposerLive('overlay');
      if (shared.failed) showToast('That picture could not be opened');
    }
    function showOverlayPhoto(dataUrl) {
      state.composers.overlay.photo = dataUrl;
      document.getElementById('overlay-photo-img').src = dataUrl;
      document.getElementById('overlay-photo-label').textContent = 'Photo attached';
      document.getElementById('overlay-photo-preview').classList.remove('hidden');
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
      // A "Completed" row the widget made itself (AldenWidgetProvider.finishDone).
      const madeByWidget = /^completed:(.+)$/.exec(detail.entryId || '');
      if (isNativeApp()) {
        db = loadDB();
        applyPhotoCache();
        idbHydratePhotos();
      }
      if (madeByWidget) {
        const todo = db.entries.find(e => e.id === madeByWidget[1]);
        detail = { ...detail, entryId: (todo && todo.completedLogId) || madeByWidget[1] };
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
        if (action === 'share') {
          openShared(detail);
          return;
        }
        if (action === 'photo_result') {
          const camMode = detail.mode === 'auto' ? 'log' : (['log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'log');
          const dataUrl = String(detail.transcript || '').trim();
          openOverlay(camMode);
          if (dataUrl && state.composers.overlay) showOverlayPhoto(dataUrl);
          return;
        }
        if (action === 'voice_result') {
          const vMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
          const transcript = String(detail.transcript || '').trim();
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
          setTimeout(() => { if (typeof openPhotoPicker === 'function') openPhotoPicker('overlay'); }, 150);
          return;
        }
        if (action === 'voice') {
          const vMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
          openOverlay(vMode, { skipKbd: true });
          setTimeout(() => { if (typeof startVoiceCapture === 'function') startVoiceCapture('overlay'); }, 150);
          return;
        }
        const capMode = ['auto', 'log', 'notes', 'todo'].includes(detail.mode) ? detail.mode : 'auto';
        openOverlay(capMode);
        return;
      }
      closeStory();
      if (action === 'app') {
        setAppTab('timeline');
        renderAll();
        return;
      }
      if (action === 'show') { // a reminder was tapped
        setAppTab(detail.entryId === MORNING_REMINDER_ID ? 'todos' : 'timeline');
        renderAll();
        revealEntry(detail.entryId);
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
        if (newBtn) { newBtn.classList.add('is-active'); newBtn.setAttribute('aria-label', 'Close and save'); }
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

