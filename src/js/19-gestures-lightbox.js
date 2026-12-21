    // --- PHOTO LIGHTBOX, HASHTAGS & SWIPE GESTURES ---
    function openPhotoLightbox(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item || !item.photo) return;
      state.lightboxEntryId = id;
      document.getElementById('lightbox-caption').textContent = item.text;
      document.getElementById('lightbox-img').src = item.photo;
      document.getElementById('photo-lightbox').classList.remove('hidden');
    }

    function closePhotoLightbox() {
      document.getElementById('photo-lightbox').classList.add('hidden');
    }

    function setHashtagFilter(tag) {
      state.hashtagFilter = tag;
      renderRailFeed();
    }

    function attachSwipe(el, id, isTodo) {
      if (db.settings.gesturesEnabled === false) return;
      let startX = 0, dx = 0, swiping = false;
      el.addEventListener('pointerdown', (e) => {
        if (db.settings.gesturesEnabled === false) return;
        if (e.target.closest('button, input, textarea, a, [data-rowedit-box]')) return;
        startX = e.clientX; dx = 0; swiping = true;
        el.classList.add('is-swiping');
      });
      el.addEventListener('pointermove', (e) => {
        if (!swiping) return;
        dx = e.clientX - startX;
        if (Math.abs(dx) < 8) return;
        const clamped = Math.max(-78, Math.min(isTodo ? 78 : 20, dx));
        el.style.transform = `translateX(${clamped}px)`;
      });
      const finish = () => {
        if (!swiping) return;
        swiping = false;
        el.classList.remove('is-swiping');
        if (isTodo && dx > 56) {
          el.style.transform = '';
          archiveTodoAnimated(id);
        } else if (dx < -56) {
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
      const rows = document.querySelectorAll(`[data-todo-id="${id}"]`);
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

