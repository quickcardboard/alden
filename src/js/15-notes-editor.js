    // --- FULL-SCREEN NOTES EDITOR ---
    function openFullscreenNoteEditor(entryId = null, initialText = '') {
      closeModeMenus();
      closeAllFloatingPopovers();
      state.notesFsEntryId = entryId;
      const existing = entryId ? db.entries.find(e => e.id === entryId) : null;
      const ta = document.getElementById('notes-fs-textarea');
      ta.value = existing ? existing.text : (initialText || '');
      state.notesFsPhoto = existing ? (existing.photo || null) : null;
      document.getElementById('notes-fs-date').textContent = existing
        ? `${formatDate(existing.timestamp)} · ${formatTime(existing.timestamp)}`
        : 'Today';

      const prev = document.getElementById('notes-fs-photo-preview');
      if (state.notesFsPhoto) {
        document.getElementById('notes-fs-photo-img').src = state.notesFsPhoto;
        document.getElementById('notes-fs-photo-label').textContent = 'Photo attached';
        prev.classList.remove('hidden');
      } else {
        prev.classList.add('hidden');
      }

      state.notesFsKbdVisible = true;
      const kbd = document.getElementById('notes-fs-kbd-spacer');
      const kbdBtn = document.getElementById('notes-fs-kbd-btn');
      if (kbd) kbd.classList.add('is-shown');
      if (kbdBtn) kbdBtn.textContent = 'Hide Keyboard';

      document.getElementById('notes-fullscreen-modal').classList.add('is-open');
      setTimeout(() => {
        ta.focus();
        if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(ta.value.length, ta.value.length);
      }, 120);
    }

    function closeFullscreenNoteEditor() {
      state.notesFsEntryId = null;
      state.notesFsPhoto = null;
      const modal = document.getElementById('notes-fullscreen-modal');
      if (modal) modal.classList.remove('is-open');
      finishNativeOverlayIfNeeded();
    }

    function toggleNotesFsKeyboard() {
      state.notesFsKbdVisible = !state.notesFsKbdVisible;
      const kbd = document.getElementById('notes-fs-kbd-spacer');
      const btn = document.getElementById('notes-fs-kbd-btn');
      const ta = document.getElementById('notes-fs-textarea');
      if (kbd) kbd.classList.toggle('is-shown', state.notesFsKbdVisible);
      if (btn) btn.textContent = state.notesFsKbdVisible ? 'Hide Keyboard' : 'Show Keyboard';
      if (ta) {
        if (state.notesFsKbdVisible) ta.focus();
        else ta.blur();
      }
    }

    function saveFullscreenNote() {
      const ta = document.getElementById('notes-fs-textarea');
      const text = (ta?.value || '').trim();
      if (!text && !state.notesFsPhoto) { showToast('Write something or attach a photo first'); return; }

      if (state.notesFsEntryId) {
        const item = db.entries.find(e => e.id === state.notesFsEntryId);
        if (item) {
          item.type = 'notes';
          item.text = text || 'Note attachment';
          item.photo = state.notesFsPhoto;
          item.isFuture = false;
        }
        state.editingEntryId = null;
        saveDB(); closeFullscreenNoteEditor(); renderAll();
        showToast('Note updated');
      } else {
        const entry = makeDemoEntry({
          id: nextEntryId('id'),
          type: 'notes',
          text: text || 'Note attachment',
          timestamp: new Date().toISOString(),
          hasTime: true,
          isDated: true,
          photo: state.notesFsPhoto
        });
        state.lastAddedId = entry.id;
        db.entries.unshift(entry);
        saveDB(); closeFullscreenNoteEditor(); renderAll();
        showToast('Saved to Notes');
      }
    }

