    // --- PHOTO LIGHTBOX, HASHTAGS & SWIPE GESTURES ---
    function openPhotoLightbox(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item || !item.photo) return;
      const src = getEntryPhotoSrc(item);
      if (!src) {
        // Not loaded yet (stored in IndexedDB): load, then open.
        idbHydratePhotos().then(() => { if (getEntryPhotoSrc(item)) openPhotoLightbox(id); else showToast('Photo not found'); });
        return;
      }
      state.lightboxEntryId = id;
      document.getElementById('lightbox-caption').textContent = (item.text || '').split('\n')[0];
      document.getElementById('lightbox-img').src = src;
      document.getElementById('photo-lightbox').classList.remove('hidden');
    }

    function closePhotoLightbox() {
      document.getElementById('photo-lightbox').classList.add('hidden');
    }

    function setHashtagFilter(tag) {
      state.hashtagFilter = tag;
      renderRailFeed();
    }

    // Swipe a row: right = complete (to-dos only), left = delete.
    // While dragging, a lane opens in the gap the row leaves behind, showing
    // what will happen. Past the threshold the lane fills in ("armed") with a
    // haptic tick: releasing now acts, pulling back below it cancels.
    const SWIPE_MAX = 104;
    const SWIPE_THRESHOLD = 68;
    const SWIPE_ICONS = {
      undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
      done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>',
      archive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/></svg>',
      delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>'
    };

    // The to-do an auto "Completed: …" log belongs to, if that completion can
    // still be undone. For a recurring to-do only its latest one can.
    function completedTodoForLog(logId) {
      const log = db.entries.find(e => e.id === logId);
      if (!log || log.type !== 'log') return null;
      if (log.completedTodoId) {
        return db.entries.find(e => e.id === log.completedTodoId && e.type === 'todo' && e.completedLogId === logId) || null;
      }
      if (!/^Completed: /.test(log.text || '')) return null;
      // Logs made before the link existed: match by text, latest completion first.
      const want = log.text.slice('Completed: '.length);
      return db.entries.filter(e => e.type === 'todo' && e.archived && !e.completedLogId && e.text === want)
        .sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0))[0] || null;
    }

    function undoCompletedLog(logId) {
      const todo = completedTodoForLog(logId);
      if (todo) restoreTodo(todo.id, { logId });
      else renderAll();
    }

    // opts.done: a row of the Done section. Right = not done, left = archive.
    function attachSwipe(el, id, isTodo, opts = {}) {
      if (db.settings.gesturesEnabled === false) return;
      const canUndo = !!opts.done || (!isTodo && !!completedTodoForLog(id)); // swipe right on "Completed: …" = not done
      const LABELS = { done: 'Done', undo: 'Not done', delete: 'Delete', archive: 'Archive' };
      let startX = 0, startY = 0, dx = 0, tracking = false, swiping = false, armed = false;
      let lane = null, rect = null;

      const showLane = (offset) => {
        const kind = offset > 0 ? (canUndo ? 'undo' : 'done') : (opts.done ? 'archive' : 'delete');
        if (!lane || lane.dataset.kind !== kind) {
          if (lane) lane.remove();
          lane = document.createElement('div');
          lane.className = `ql-swipe-lane is-${kind}`;
          lane.dataset.kind = kind;
          lane.innerHTML = `<span class="ql-swipe-icon">${SWIPE_ICONS[kind]}</span><span class="ql-swipe-label">${LABELS[kind]}</span>`;
          document.body.appendChild(lane);
          armed = false;
        }
        const w = Math.abs(offset);
        lane.style.top = `${rect.top}px`;
        lane.style.height = `${rect.height}px`;
        lane.style.width = `${w}px`;
        lane.style.left = offset > 0 ? `${rect.left}px` : `${rect.right - w}px`;
        const nowArmed = w >= SWIPE_THRESHOLD;
        if (nowArmed !== armed) {
          armed = nowArmed;
          lane.classList.toggle('is-armed', armed);
          if (armed) triggerHaptic('light');
        }
      };
      const hideLane = () => { if (lane) { lane.remove(); lane = null; } armed = false; };

      el.addEventListener('pointerdown', (e) => {
        if (db.settings.gesturesEnabled === false) return;
        if (e.target.closest('button, input, textarea, a, [data-rowedit-box]')) return;
        startX = e.clientX; startY = e.clientY; dx = 0; tracking = true; swiping = false;
      });
      el.addEventListener('pointermove', (e) => {
        if (!tracking) return;
        dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!swiping) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { tracking = false; return; } // a scroll, not a swipe
          if (Math.abs(dx) < 10) return;
          swiping = true;
          rect = el.getBoundingClientRect();
          el.classList.add('is-swiping');
          try { el.setPointerCapture(e.pointerId); } catch (err) {}
        }
        const clamped = Math.max(-SWIPE_MAX, Math.min(isTodo || canUndo ? SWIPE_MAX : 0, dx));
        el.style.transform = `translateX(${clamped}px)`;
        if (clamped === 0) hideLane(); else showLane(clamped);
      });
      const finish = () => {
        const wasArmed = armed;
        const direction = dx;
        tracking = false;
        if (!swiping) return;
        swiping = false;
        el.classList.remove('is-swiping');
        hideLane();
        if (wasArmed && isTodo && direction > 0) {
          el.style.transform = '';
          archiveTodoAnimated(id);
        } else if (wasArmed && canUndo && direction > 0) {
          el.style.transform = 'translateX(100%)';
          el.style.opacity = '0';
          setTimeout(() => (opts.done ? restoreTodo(id) : undoCompletedLog(id)), 180);
        } else if (wasArmed && direction < 0) {
          el.style.transform = 'translateX(-100%)';
          el.style.opacity = '0';
          setTimeout(() => (opts.done ? archiveDoneTodo(id) : deleteEntry(id)), 180);
        } else {
          el.style.transform = '';
        }
      };
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);
    }

    function toggleNoteExpand(id) {
      state.expandedNotes[id] = !state.expandedNotes[id];
      morphRow(id, renderRailFeed);
    }

    // Call before completing a to-do (app or widget): remembers where it was, so
    // it can be put back exactly, and writes the auto "Completed: …" log.
    function noteCompletion(item, nowStr) {
      item.doneFrom = { timestamp: item.timestamp, repeatCount: item.repeatCount || null };
      delete item.completedLogId;
      if (!db.settings.autoLogTodo) return null;
      const logEntry = {
        id: nextEntryId('log'), type: 'log', text: `Completed: ${item.text}`,
        timestamp: nowStr, hasTime: true, isDated: true, isFuture: false, notify: false,
        repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null, repeatCount: null, repeatUntil: null, repeatExcludeDays: [], durationMinutes: item.durationMinutes || null, reminderTimes: [], archived: false, photo: null,
        completedTodoId: item.id
      };
      item.completedLogId = logEntry.id;
      db.entries.unshift(logEntry);
      return logEntry;
    }

    // The reverse: back where it was, without its "Completed: …" log.
    function undoCompletion(item) {
      item.archived = false;
      item.hiddenFromTodoArchive = false;
      if (item.doneFrom && item.doneFrom.timestamp) {
        item.timestamp = item.doneFrom.timestamp;
        item.isFuture = new Date(item.timestamp).getTime() > Date.now();
        if (item.doneFrom.repeatCount) item.repeatCount = item.doneFrom.repeatCount;
      }
      if (item.completedLogId) db.entries = db.entries.filter(e => e.id !== item.completedLogId);
      delete item.completedAt; delete item.doneFrom; delete item.completedLogId;
    }

    function archiveTodoAnimated(id) {
      const rows = document.querySelectorAll(`[data-todo-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}"]`);
      rows.forEach(r => r.classList.add('completing'));
      setTimeout(() => rows.forEach(r => r.classList.add('collapsing')), 230);
      setTimeout(() => {
        const item = db.entries.find(e => e.id === id);
        if (!item) return;
        const undoSnap = JSON.parse(JSON.stringify(db.entries));
        const undoFn = () => { db.entries = undoSnap; saveDB(); syncEntryToNativeCalendar(item); renderAll(); };
        triggerHaptic('medium');

        const nowStr = new Date().toISOString();
        const wasFuture = !!item.isFuture;
        const logEntry = noteCompletion(item, nowStr);
        if (logEntry) state.lastAddedId = logEntry.id;

        if (item.repeat && item.repeat !== 'none') {
          const nextTs = advanceRecurringDate(item);
          if (item.repeatCount) {
            item.repeatCount -= 1;
            if (item.repeatCount <= 0 || !nextTs) {
              item.archived = true; item.isFuture = false; item.timestamp = nowStr; item.completedAt = nowStr;
              showToast('Completed final recurring to-do!', undoFn);
            } else {
              item.timestamp = nextTs;
              item.isFuture = new Date(nextTs).getTime() > Date.now();
              showToast(`Logged · ${item.repeatCount} left`, undoFn);
            }
          } else if (!nextTs) {
            item.archived = true; item.isFuture = false; item.timestamp = nowStr; item.completedAt = nowStr;
            showToast('Completed final event in date range!', undoFn);
          } else {
            item.timestamp = nextTs;
            item.isFuture = new Date(nextTs).getTime() > Date.now();
            showToast(`Logged & next set for ${formatDate(item.timestamp)}`, undoFn);
          }
        } else {
          item.archived = true;
          item.isFuture = false;
          // Archiving a future entry today moves its date to today (and keeps any GCal event!)
          item.timestamp = nowStr;
          item.completedAt = nowStr;
          showToast(wasFuture ? 'Archived & moved to Today' : (db.settings.autoLogTodo ? 'Archived & logged' : 'Archived'), undoFn);
        }
        saveDB();
        if ((item.isFuture && !item.archived) || (wasFuture && item.gcalEventId)) syncEntryToNativeCalendar(item);
        renderAll();
      }, 500);
    }
    const completeEntryAnimated = archiveTodoAnimated;

    // Un-complete: back on the list where it was, and drop the auto "Completed:" log.
    function restoreTodo(id, opts = {}) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      const snap = JSON.parse(JSON.stringify(db.entries));
      if (opts.logId) item.completedLogId = opts.logId;
      undoCompletion(item);
      state.lastAddedId = item.id;
      saveDB();
      if (item.isFuture || item.gcalEventId) syncEntryToNativeCalendar(item);
      renderAll();
      if (!opts.silent) showToast('Back on your list', () => { db.entries = snap; saveDB(); renderAll(); });
    }

    function uncompleteTodoAnimated(id) {
      const row = document.querySelector(`[data-done-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}"]`);
      triggerHaptic('light');
      if (!row) { restoreTodo(id); return; }
      row.classList.add('is-undoing');
      setTimeout(() => restoreTodo(id), 320);
    }

    // Archiving only takes finished to-dos off the Done section; they stay in
    // the data, in search and under "Archived" (hiddenFromTodoArchive).
    function archiveDoneTodo(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      item.hiddenFromTodoArchive = true;
      triggerHaptic('light');
      saveDB(); renderAll();
      showToast('Archived', () => { item.hiddenFromTodoArchive = false; saveDB(); renderAll(); });
    }

    function clearArchivedTodos() {
      const items = db.entries.filter(e => e.type === 'todo' && e.archived && !e.hiddenFromTodoArchive);
      if (!items.length) return;
      items.forEach(e => { e.hiddenFromTodoArchive = true; });
      const ids = new Set(items.map(e => e.id));
      saveDB(); renderAll();
      showToast(`Archived ${ids.size} done to-do${ids.size === 1 ? '' : 's'}`, () => {
        db.entries.forEach(e => { if (ids.has(e.id)) e.hiddenFromTodoArchive = false; });
        saveDB(); renderAll();
      });
    }

    function toggleTodoArchive() {
      state.todoShowArchive = !state.todoShowArchive;
      renderTodos();
    }

    function toggleTodoFuture() {
      state.todoShowAllFuture = !state.todoShowAllFuture;
      renderTodos();
    }

    function deleteEntry(id) {
      const snap = JSON.parse(JSON.stringify(db.entries));
      const removed = db.entries.find(e => e.id === id);
      db.entries = db.entries.filter(e => e.id !== id);
      triggerHaptic('medium');
      if (removed && removed.fromCalendar) hideCalendarEntry(removed);
      saveDB();
      if (removed) deleteEntryFromNativeCalendar(removed);
      renderAll();
      showToast(removed && removed.fromCalendar ? 'Removed here · still in your calendar' : 'Removed', () => {
        db.entries = snap;
        const back = db.entries.find(e => e.id === id);
        if (back && back.fromCalendar) hideCalendarEntry(back, false);
        else if (back && back.gcalEventId) { delete back.gcalEventId; delete back.gcalSent; } // its event was deleted: make a new one
        saveDB();
        syncEntryToNativeCalendar(back);
        renderAll();
        if (isStoryOpen()) renderStory(); // removed from one of Alden's cards
      });
    }

