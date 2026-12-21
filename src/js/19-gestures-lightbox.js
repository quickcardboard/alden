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
      done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>',
      delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>'
    };

    function attachSwipe(el, id, isTodo) {
      if (db.settings.gesturesEnabled === false) return;
      let startX = 0, startY = 0, dx = 0, tracking = false, swiping = false, armed = false;
      let lane = null, rect = null;

      const showLane = (offset) => {
        const kind = offset > 0 ? 'done' : 'delete';
        if (!lane || lane.dataset.kind !== kind) {
          if (lane) lane.remove();
          lane = document.createElement('div');
          lane.className = `ql-swipe-lane is-${kind}`;
          lane.dataset.kind = kind;
          lane.innerHTML = `<span class="ql-swipe-icon">${SWIPE_ICONS[kind]}</span><span class="ql-swipe-label">${kind === 'done' ? 'Done' : 'Delete'}</span>`;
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
        const clamped = Math.max(-SWIPE_MAX, Math.min(isTodo ? SWIPE_MAX : 0, dx));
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
        } else if (wasArmed && direction < 0) {
          el.style.transform = 'translateX(-100%)';
          el.style.opacity = '0';
          setTimeout(() => deleteEntry(id), 180);
        } else {
          el.style.transform = '';
        }
      };
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);
    }

    function toggleNoteExpand(id) {
      state.expandedNotes[id] = !state.expandedNotes[id];
      renderRailFeed();
    }

    function archiveTodoAnimated(id) {
      const rows = document.querySelectorAll(`[data-todo-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}"]`);
      rows.forEach(r => r.classList.add('completing'));
      setTimeout(() => rows.forEach(r => r.classList.add('collapsing')), 230);
      setTimeout(() => {
        const item = db.entries.find(e => e.id === id);
        if (!item) return;
        const undoSnap = JSON.parse(JSON.stringify(db.entries));
        const undoFn = () => { db.entries = undoSnap; saveDB(); renderAll(); };
        triggerHaptic('medium');

        const nowStr = new Date().toISOString();
        const wasFuture = !!item.isFuture;

        if (db.settings.autoLogTodo) {
          const logEntry = {
            id: nextEntryId('log'), type: 'log', text: `Completed: ${item.text}`,
            timestamp: nowStr, hasTime: true, isFuture: false, notify: false,
            repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null, repeatCount: null, repeatUntil: null, repeatExcludeDays: [], durationMinutes: item.durationMinutes || null, reminderTimes: [], archived: false, photo: null
          };
          state.lastAddedId = logEntry.id;
          db.entries.unshift(logEntry);
        }

        if (item.repeat && item.repeat !== 'none') {
          const nextTs = advanceRecurringDate(item);
          if (item.repeatCount) {
            item.repeatCount -= 1;
            if (item.repeatCount <= 0 || !nextTs) {
              item.archived = true; item.isFuture = false; item.timestamp = nowStr; item.completedAt = nowStr;
              showToast('Completed final recurring to-do!', undoFn);
            } else {
              item.timestamp = nextTs;
              item.isFuture = new Date(nextTs).getTime() > Date.now() + 5 * 60 * 1000;
              showToast(`Logged · ${item.repeatCount} left`, undoFn);
            }
          } else if (!nextTs) {
            item.archived = true; item.isFuture = false; item.timestamp = nowStr; item.completedAt = nowStr;
            showToast('Completed final event in date range!', undoFn);
          } else {
            item.timestamp = nextTs;
            item.isFuture = new Date(nextTs).getTime() > Date.now() + 5 * 60 * 1000;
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

    function restoreTodo(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      item.archived = false;
      item.hiddenFromTodoArchive = false;
      delete item.completedAt;
      state.lastAddedId = item.id;
      saveDB(); renderAll(); showToast('Restored');
    }

    function clearArchivedTodos() {
      const snap = JSON.parse(JSON.stringify(db.entries));
      db.entries.forEach(e => {
        if (e.type === 'todo' && e.archived) e.hiddenFromTodoArchive = true;
      });
      saveDB(); renderAll();
      showToast('Archive list cleared', () => { db.entries = snap; saveDB(); renderAll(); });
    }

    function deleteEntry(id) {
      const snap = JSON.parse(JSON.stringify(db.entries));
      const removed = db.entries.find(e => e.id === id);
      db.entries = db.entries.filter(e => e.id !== id);
      triggerHaptic('medium');
      saveDB();
      if (removed) deleteEntryFromNativeCalendar(removed);
      renderAll();
      showToast('Removed', () => { db.entries = snap; saveDB(); renderAll(); });
    }

