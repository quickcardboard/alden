    function stepPinnedTodos(target, delta) {
      if (target === 'timeline') {
        const cur = db.settings.timelineUndatedCount ?? 3;
        db.settings.timelineUndatedCount = Math.max(0, Math.min(10, cur + delta));
      } else if (target === 'widget') {
        const cur = db.settings.widgetUndatedCount ?? 3;
        db.settings.widgetUndatedCount = Math.max(0, Math.min(6, cur + delta));
      } else if (target === 'timelineFuture') {
        const cur = db.settings.timelineFutureCount ?? 10;
        db.settings.timelineFutureCount = Math.max(0, Math.min(20, cur + delta));
      } else if (target === 'widgetFuture') {
        const cur = db.settings.widgetFutureCount ?? 3;
        db.settings.widgetFutureCount = Math.max(0, Math.min(10, cur + delta));
      }
      saveDB();
      renderExportStats();
      renderWidgetTimeline();
      renderRailFeed();
    }

    function isOverdueTodo(entry) {
      if (!entry || entry.type !== 'todo' || entry.archived || entry.isFuture || entry.isDated === false) return false;
      if (entry.hasTime !== false && new Date(entry.timestamp).getTime() < Date.now()) return true;
      return toLocalDateKey(entry.timestamp) < toLocalDateKey(new Date());
    }
    // The label of an overdue row: its time if that was today, else its day.
    function overdueStamp(entry) {
      return toLocalDateKey(entry.timestamp) === toLocalDateKey(new Date()) ? formatShortTime(entry.timestamp) : formatShortMonthDay(entry.timestamp);
    }

    // An upcoming to-do whose time has come is no longer upcoming (all-day ones
    // when the day is over). Returns whether anything changed.
    function settleDueTodos(entries, now = Date.now()) {
      const today = toLocalDateKey(new Date(now));
      let changed = false;
      entries.forEach(e => {
        if (!e || !e.isFuture || e.archived) return;
        if (isNaN(new Date(e.timestamp))) return;
        const due = e.hasTime === false ? toLocalDateKey(e.timestamp) < today : new Date(e.timestamp).getTime() <= now;
        if (due) { e.isFuture = false; changed = true; }
      });
      return changed;
    }
    // While the app is open; loadDB covers every start and return.
    function settleDueTodosNow() {
      if (state.isOverlayOnly || document.hidden || !settleDueTodos(db.entries)) return;
      saveDB();
      if (!state.editingEntryId) renderAll(); // leave an open editor alone
    }

    function saveSettings() {
      const g = id => document.getElementById(id);
      if (g('setting-autolog-todo')) db.settings.autoLogTodo = g('setting-autolog-todo').checked;
      if (g('setting-strip-title')) db.settings.stripTitle = g('setting-strip-title').checked;
      if (g('setting-default-notify')) db.settings.defaultNotify = g('setting-default-notify').checked;
      if (g('setting-morning-reminder')) db.settings.morningTodoReminder = g('setting-morning-reminder').checked;
      if (g('setting-gestures-enabled')) db.settings.gesturesEnabled = g('setting-gestures-enabled').checked;
      if (g('setting-autoroll-missed')) db.settings.autoRollMissedTodos = g('setting-autoroll-missed').checked;
      if (g('setting-haptics-enabled')) db.settings.hapticsEnabled = g('setting-haptics-enabled').checked;
      const lockBtn = g('lock-now-btn');
      if (lockBtn) lockBtn.classList.toggle('hidden', !db.settings.biometricLock);
      const prevConnected = !!(db.settings && db.settings.gcal && db.settings.gcal.connected);
      const prevGCal = (db.settings && db.settings.gcal) || {};
      const logsEl = g('setting-gcal-logs');
      db.settings.gcal = {
        connected: g('setting-gcal-connected') ? g('setting-gcal-connected').checked : false,
        syncFutureTodos: g('setting-gcal-todos') ? g('setting-gcal-todos').checked : true,
        syncFutureLogs: logsEl ? logsEl.checked : false,
        pullFutureEvents: g('setting-gcal-pull') ? g('setting-gcal-pull').checked : (prevGCal.pullFutureEvents !== false),
        selectedCalendarIds: Array.isArray(prevGCal.selectedCalendarIds) ? prevGCal.selectedCalendarIds : [],
        writeCalendarId: prevGCal.writeCalendarId || '',
        hashtagFilter: g('setting-gcal-hashtags') ? g('setting-gcal-hashtags').value : ''
      };
      saveDB();
      if (db.settings.gcal.connected && !prevConnected) {
        syncAllNativeCalendarEvents();
      }
      renderGCalSettingsUI();
      syncAutoTagCountUI();
      if (document.getElementById('autotag-rules-modal')?.classList.contains('is-open')) renderAutoTagRules();
      renderWidgetTimeline();
      renderRailFeed();
      renderTodos();
      ['overlay', 'inline', 'rowedit'].forEach(sc => {
        if (document.getElementById(`${sc}-input`)) updateComposerLive(sc);
      });
    }

    function renderGCalSettingsUI() {
      const g = db.settings.gcal || { connected: false, syncFutureTodos: true, pullFutureEvents: true, selectedCalendarIds: [], hashtagFilter: '' };
      const connEl = document.getElementById('setting-gcal-connected');
      if (!connEl) return;
      connEl.checked = !!g.connected;
      document.getElementById('setting-gcal-todos').checked = !!g.syncFutureTodos;
      const pullEl = document.getElementById('setting-gcal-pull');
      if (pullEl) pullEl.checked = g.pullFutureEvents !== false;
      const logsEl = document.getElementById('setting-gcal-logs');
      if (logsEl) logsEl.checked = false;
      const tagEl = document.getElementById('setting-gcal-hashtags');
      if (document.activeElement !== tagEl) tagEl.value = g.hashtagFilter || '';
      document.getElementById('gcal-options-panel').classList.toggle('hidden', !g.connected);
      const badge = document.getElementById('gcal-status-badge');
      badge.textContent = g.connected ? 'Connected' : 'Off';
      badge.style.background = g.connected ? 'var(--ql-accent-soft)' : 'var(--secondary)';
      badge.style.color = g.connected ? 'var(--ql-accent)' : 'var(--muted-foreground)';
      renderCalendarStatus();
      if (g.connected && typeof renderCalendarPickerList === 'function') {
        renderCalendarPickerList();
      }
    }

    function triggerHaptic(kind = 'light') {
      if (typeof db === 'undefined' || !db || !db.settings || db.settings.hapticsEnabled === false) return;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(kind === 'heavy' ? 22 : kind === 'medium' ? 14 : 8);
        }
      } catch (e) {}
    }

    // opts.duration: milliseconds to keep the toast up (default 2s, 4.5s with Undo).
    function showToast(msg, onUndo = null, opts = {}) {
      const t = document.getElementById('toast');
      const mEl = document.getElementById('toast-msg');
      const uBtn = document.getElementById('toast-undo-btn');
      if (mEl) mEl.textContent = msg;
      else t.textContent = msg;
      state.lastUndoFn = typeof onUndo === 'function' ? onUndo : null;
      state.toastAction = opts.action || null; // a button other than Undo, e.g. "Turn on"
      if (uBtn) { uBtn.classList.toggle('hidden', !state.lastUndoFn); uBtn.textContent = opts.action || 'Undo'; }
      t.classList.add('is-shown');
      clearTimeout(t._timer);
      t._timer = setTimeout(() => {
        t.classList.remove('is-shown');
        state.lastUndoFn = null;
      }, opts.duration || (state.lastUndoFn ? 4500 : 2000));
    }

    function triggerToastUndo() {
      const fn = state.lastUndoFn;
      state.lastUndoFn = null;
      const t = document.getElementById('toast');
      if (t) { clearTimeout(t._timer); t.classList.remove('is-shown'); }
      if (typeof fn === 'function') {
        fn();
        triggerHaptic('light');
        if (!state.toastAction) showToast('Undone');
      }
    }


    // Marks the selected option of a .ql-seg choice group.
    function setSegActive(buttons, isActive) {
      buttons.forEach(btn => {
        const on = !!isActive(btn);
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    // .ql-btn-hold: runs `action` only after the button is held for `ms`.
    // Usage: <button class="ql-btn ql-btn-hold" onpointerdown="holdToConfirm(event, this, fn)"
    //                onclick="holdToConfirmClick(event, this, fn)">
    function holdToConfirm(e, btn, action, ms = 1000) {
      if (e.button > 0) return;
      btn.style.setProperty('--hold-ms', ms + 'ms');
      btn.classList.add('is-holding');
      triggerHaptic('light');
      const stop = () => {
        clearTimeout(btn._holdTimer);
        btn.classList.remove('is-holding');
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => btn.removeEventListener(t, stop));
      };
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => btn.addEventListener(t, stop));
      btn._holdTimer = setTimeout(() => {
        stop();
        btn._holdDone = Date.now();
        triggerHaptic('heavy');
        action();
      }, ms);
    }
    function holdToConfirmClick(e, btn, action) {
      // Keyboard activation (detail 0) can't hold; it acts directly (an Undo toast follows).
      if (e.detail === 0) { action(); return; }
      if (btn._holdDone && Date.now() - btn._holdDone < 600) return;
      showToast('Hold to confirm');
    }

    // --- Small motion helpers ------------------------------------------------
    // Views here are redrawn as HTML, so CSS height transitions never see an "old"
    // state. morphHeight measures what `find()` returns before and after `draw()`
    // and animates between the two; revealSel (optional) fades in the new part.
    function motionOn() {
      try { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return true; }
    }
    function morphHeight(find, draw, revealSel = null) {
      const list = () => { try { return [...(find() || [])].filter(el => el && el.offsetHeight > 0); } catch (e) { return []; } };
      const before = motionOn() ? list().map(el => el.offsetHeight) : [];
      draw();
      if (!before.length) return;
      list().forEach((el, i) => {
        const from = before[i], to = el.offsetHeight;
        if (typeof el.animate !== 'function' || from === undefined) return;
        const grow = (a, b, again) => {
          if (Math.abs(a - b) <= 2) return;
          const anim = el.animate([{ height: `${a}px`, overflow: 'hidden' }, { height: `${b}px`, overflow: 'hidden' }],
            { duration: 230, easing: 'cubic-bezier(.22,.8,.3,1)' });
          // A photo that finished decoding meanwhile makes it taller than measured.
          if (again) anim.onfinish = () => grow(b, el.offsetHeight, false);
        };
        grow(from, to, true);
        const part = revealSel && el.querySelector(revealSel);
        if (part && typeof part.animate === 'function') {
          part.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 230, easing: 'ease-out' });
        }
      });
    }
    // Slides freshly drawn content in from the side it comes from (dir -1 / 1).
    function slideIn(el, dir) {
      if (!el || typeof el.animate !== 'function' || !motionOn()) return;
      el.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 210, easing: 'cubic-bezier(.22,.8,.3,1)' });
    }
    function morphRow(id, draw) {
      const key = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id;
      morphHeight(() => document.querySelectorAll(`[data-swipe-id="${key}"]`), draw);
    }
