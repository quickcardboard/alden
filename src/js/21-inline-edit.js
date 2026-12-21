    // --- INLINE ENTRY EDITING (Uses the exact same composer box as + New, inline inside the row!) ---
    // Keyboard height: from the visual viewport, or (Android, keyboard drawn
    // over a WebView that isn't resized) from --alden-kb-bottom set natively.
    function keyboardHeight() {
      const vv = window.visualViewport;
      const fromVv = vv ? Math.max(0, window.innerHeight - vv.height) : 0;
      let fromNative = 0;
      try { fromNative = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--alden-kb-bottom')) || 0; } catch (e) {}
      return Math.max(fromVv > 80 ? fromVv : 0, fromNative > 80 ? fromNative : 0);
    }

    function ensureEditBoxVisible(el) {
      const kbdH = keyboardHeight();
      const overlay = document.getElementById('capture-overlay');
      if (overlay && overlay.classList.contains('is-open')) {
        overlay.style.paddingBottom = kbdH ? `${kbdH + 16}px` : '';
      }
      document.querySelectorAll('.is-editing-pad').forEach(box => {
        box.style.paddingBottom = kbdH ? `${kbdH + 64}px` : '';
      });
      if (!el || typeof el.getBoundingClientRect !== 'function') return;
      // Keep the whole editor (text and its Save/Cancel row) above the keyboard.
      const box = (el.closest && el.closest('[data-rowedit-box], #overlay-sheet, #app-inline-composer')) || el;
      const r = box.getBoundingClientRect();
      const vv = window.visualViewport;
      const viewTop = vv ? vv.offsetTop : 0;
      const viewBottom = (vv && (window.innerHeight - vv.height) > 80 ? viewTop + vv.height : window.innerHeight - kbdH) - 12;
      const scroller = box.closest && box.closest('.feed-scroll, #todo-scroll-container, #capture-overlay');
      let delta = 0;
      if (r.bottom > viewBottom) delta = r.bottom - viewBottom;
      if (r.top - delta < viewTop + 8) delta = r.top - viewTop - 8; // tall box: keep its top in view
      if (!delta) return;
      if (scroller && typeof scroller.scrollBy === 'function') scroller.scrollBy({ top: delta, behavior: 'smooth' });
      // The +New composer sits above the feed, outside any scroller: scrolling it
      // into view would scroll the clipped app root instead.
      else if (box.id !== 'app-inline-composer' && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function autoGrowTextarea(el) {
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.max(72, el.scrollHeight)}px`;
      ensureEditBoxVisible(el);
    }

    function renderInlineEditComposer(e) {
      const hasPhoto = !!state.composers.rowedit.photo;
      return `
        <div data-rowedit-box="1" onclick="event.stopPropagation()" class="ql-card-radius border bg-[var(--background)] p-3 space-y-2 my-1 theme-smooth view-enter" style="border-color: var(--ql-accent-border);">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="relative shrink-0">
              <button type="button" id="rowedit-mode-pill"
                onpointerdown="onModePillDown(event, 'rowedit')"
                title="Entry type"
                class="tap-feel inline-flex items-center gap-1.5 px-2.5 py-1 ql-pill-radius text-xs font-medium select-none touch-none"
                style="background: var(--ql-accent-soft); color: var(--foreground); border: 1px solid var(--ql-accent-border);">
                <span id="rowedit-mode-dot" class="w-1.5 h-1.5 rounded-full shrink-0" style="background: ${entryTypeColor(e.type)};"></span>
                <span id="rowedit-mode-label">${MODE_LABELS[e.type]}</span>
              </button>

              <div id="rowedit-mode-menu" class="pop-menu-left ql-popover absolute left-0 top-full mt-1 z-30 w-28 p-1 ql-pill-radius space-y-0.5 text-xs">
                <button type="button" data-mode-opt="auto" onclick="setComposerMode('rowedit', 'auto')" class="mode-opt w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--ql-accent-soft)]">Auto</button>
                <button type="button" data-mode-opt="log" onclick="setComposerMode('rowedit', 'log')" class="mode-opt w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--ql-accent-soft)]">Log</button>
                <button type="button" data-mode-opt="notes" onclick="setComposerMode('rowedit', 'notes')" class="mode-opt w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--ql-accent-soft)]">Notes</button>
                <button type="button" data-mode-opt="todo" onclick="setComposerMode('rowedit', 'todo')" class="mode-opt w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--ql-accent-soft)]">To-Do</button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1 min-w-0">
              <button type="button" id="rowedit-date-btn"
                onclick="toggleWhenSheet('rowedit')"
                title="Date, time and repeat"
                class="tap-feel ql-when-pill select-none touch-none shrink-0">
                <svg class="ql-when-pill-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                <span id="rowedit-date-dot" class="hidden w-1.5 h-1.5 rounded-full shrink-0" style="background: var(--ql-future-dot);"></span>
                <span id="rowedit-date-text" class="whitespace-nowrap">Now</span>
                <span id="rowedit-repeat-text" class="hidden whitespace-nowrap" style="color: var(--ql-accent);"></span>
              </button>
            </div>
          </div>

          <div id="rowedit-notes-bar" class="hidden flex items-center gap-1 text-xs text-[var(--muted-foreground)]">
            <button type="button" onclick="wrapSelection('rowedit', '**', '**')" class="tap-feel px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] font-bold">B</button>
            <button type="button" onclick="wrapSelection('rowedit', '*', '*')" class="tap-feel px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)] italic">I</button>
            <button type="button" onclick="insertBullet('rowedit')" class="tap-feel px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)]">• List</button>
            <button type="button" onclick="insertOrderedBullet('rowedit')" class="tap-feel px-2 py-0.5 rounded bg-[var(--card)] border border-[var(--card-border)]">1. List</button>
          </div>

          <div class="ql-hl-wrap bg-[var(--card)]">
            <div id="rowedit-hl-backdrop" class="ql-hl-backdrop" aria-hidden="true"></div>
            <textarea id="rowedit-input" rows="3" onscroll="syncComposerScroll('rowedit')" oninput="autoGrowTextarea(this); updateComposerLive('rowedit')" onkeydown="handleRowEditKeydown(event, '${jsArg(e.id)}')" class="ql-hl-textarea ql-pill-radius border resize-none focus:outline-none theme-smooth" style="border-color: var(--ql-accent); min-height: 72px;">${escapeHTML(e.text)}</textarea>
          </div>
          <div id="rowedit-autotag-bar" class="hidden flex flex-wrap items-center gap-1 text-[11px]"></div>

          <div id="rowedit-photo-preview" class="${hasPhoto ? '' : 'hidden'} flex items-center justify-between gap-2 p-2 ql-pill-radius bg-[var(--card)] border border-[var(--card-border)] text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <img id="rowedit-photo-img" src="${hasPhoto ? state.composers.rowedit.photo : ''}" alt="Attached" class="w-8 h-8 rounded-md object-cover border border-[var(--card-border)] shrink-0" />
              <span id="rowedit-photo-label" class="truncate text-[var(--muted-foreground)]">Photo attached</span>
            </div>
            <div class="flex items-center gap-2 shrink-0"><button type="button" onclick="openPhotoMarkup('scope', 'rowedit')" class="font-medium hover:underline" style="color: var(--ql-accent);">Markup</button><button type="button" onclick="clearPhoto('rowedit')" class="text-[var(--error)] hover:underline">Remove</button></div>
          </div>

          <div class="flex items-center justify-between gap-1.5 flex-nowrap">
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="openPhotoPicker('rowedit')" title="Attach photo" aria-label="Attach photo" class="tap-feel w-8 h-8 inline-flex items-center justify-center shrink-0 ql-pill-radius bg-[var(--card)] border border-[var(--card-border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
              </button>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button type="button" onclick="cancelInlineEdit()" class="ql-btn ql-btn-quiet ql-btn-sm">Cancel</button>
              <button type="button" onclick="saveInlineEdit('${jsArg(e.id)}')" class="ql-btn ql-btn-primary ql-btn-sm">Save</button>
              <button type="button" id="rowedit-mic-btn" onclick="triggerComposerVoice('rowedit')" title="Dictate" aria-label="Dictate" class="tap-feel ql-mic-btn"><svg class="w-[22px] h-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg></button>
            </div>
          </div>
        </div>
      `;
    }

    function startInlineEdit(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      if (item.type === 'notes') {
        openFullscreenNoteEditor(id);
        return;
      }
      if (state.editingEntryId && state.editingEntryId !== id) leaveEditor('rowedit');
      closeOtherEditors('rowedit');
      closeModeMenus();
      closeAllFloatingPopovers();
      const cs = makeComposerState(item.type);
      cs.manualDateISO = item.isDated !== false ? item.timestamp : null;
      cs.manualHasTime = item.isDated !== false && item.hasTime !== false;
      cs.reminderTimes = [...(item.reminderTimes || [])];
      cs.repeat = item.repeat || 'none';
      cs.repeatDays = [...(item.repeatDays || [])];
      cs.repeatMonthDays = [...(item.repeatMonthDays || [])];
      cs.repeatInterval = item.repeatInterval || 1;
      cs.repeatByDay = item.repeatByDay || null;
      cs.repeatCount = item.repeatCount || null;
      cs.repeatUntil = item.repeatUntil || null;
      cs.repeatExcludeDays = [...(item.repeatExcludeDays || [])];
      cs.repeatSet = !!(item.repeat && item.repeat !== 'none');
      cs.durationMinutes = item.durationMinutes || null;
      cs.photo = item.photo || null;
      state.composers.rowedit = cs;
      state.editingEntryId = id;
      state.editingPane = rowEditPaneFor(state.appTab);
      rememberEditorStart('rowedit', item.text || '');

      const sc = document.getElementById('rail-scroll-container');
      const td = document.getElementById('todo-scroll-container');
      if (sc) sc.classList.add('is-editing-pad');
      if (td) td.classList.add('is-editing-pad');
      renderRailFeed();
      renderTodos();
      requestAnimationFrame(() => {
        updateComposerLive('rowedit');
        const ta = document.getElementById('rowedit-input');
        if (ta) {
          autoGrowTextarea(ta);
          ta.focus();
          const len = ta.value.length;
          if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(len, len);
          ensureEditBoxVisible(ta);
        }
      });
    }

    function cancelInlineEdit() {
      if (!state.editingEntryId) return;
      const id = state.editingEntryId;
      stopVoiceCapture(true);
      closeModeMenus();
      closeAllFloatingPopovers();
      state.editingEntryId = null;
      const sc = document.getElementById('rail-scroll-container');
      const td = document.getElementById('todo-scroll-container');
      if (sc) { sc.classList.remove('is-editing-pad'); sc.style.paddingBottom = ''; }
      if (td) { td.classList.remove('is-editing-pad'); td.style.paddingBottom = ''; }
      renderRailFeed();
      renderTodos();
      revealEntry(id);
    }

    function saveInlineEdit(id) {
      const inp = document.getElementById('rowedit-input');
      const item = db.entries.find(e => e.id === id);
      if (!inp || !item) { cancelInlineEdit(); return; }
      const rawText = inp.value.trim();
      const c = state.composers.rowedit;
      if (!rawText && !c.photo) { showToast('Entry text cannot be empty'); inp.focus(); return; }

      const parsed = parseEntry(rawText || 'Captured photo', c);
      let finalText = (db.settings.stripTitle && parsed.type !== 'notes' && parsed.dateDetected)
        ? parsed.cleanText
        : (rawText || 'Captured photo');
      if (rawText) {
        const dismissed = Array.isArray(c.dismissedAutoTags) ? c.dismissedAutoTags : [];
        const autoTags = matchAutoTagRules(rawText, parsed.type).filter(t => !dismissed.includes(t));
        const lowerFinal = finalText.toLowerCase();
        const toAppend = autoTags.filter(t => {
          const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return !new RegExp(`(?:^|\\s)${esc}(?:\\b|$)`, 'i').test(lowerFinal);
        });
        if (toAppend.length) finalText = `${finalText} ${toAppend.join(' ')}`;
      }

      const entryIsDated = parsed.type === 'todo' ? !!parsed.dateDetected : true;
      const entryHasTime = parsed.type === 'todo' ? parsed.hasTime : (parsed.dateDetected ? parsed.hasTime : true);

      item.type = parsed.type;
      item.text = finalText;
      item.timestamp = parsed.timestamp;
      item.hasTime = entryHasTime;
      item.isFuture = parsed.isFuture;
      item.isDated = entryIsDated;
      item.repeat = parsed.repeat;
      item.repeatDays = parsed.repeatDays;
      item.repeatMonthDays = parsed.repeatMonthDays;
      item.repeatInterval = parsed.repeatInterval;
      item.repeatByDay = parsed.repeatByDay;
      item.repeatCount = parsed.repeatCount;
      item.repeatUntil = parsed.repeatUntil;
      item.repeatExcludeDays = parsed.repeatExcludeDays || [];
      item.durationMinutes = parsed.durationMinutes || null;
      item.reminderTimes = parsed.reminderTimes;
      item.photo = c.photo;

      state.editingEntryId = null;
      stopVoiceCapture(true);
      closeModeMenus();
      closeAllFloatingPopovers();
      const sc = document.getElementById('rail-scroll-container');
      const td = document.getElementById('todo-scroll-container');
      if (sc) { sc.classList.remove('is-editing-pad'); sc.style.paddingBottom = ''; }
      if (td) { td.classList.remove('is-editing-pad'); td.style.paddingBottom = ''; }
      saveDB();
      syncEntryToNativeCalendar(item);
      renderAll();
      revealEntry(item.id);
      showToast('Updated');
    }

    function handleRowEditKeydown(e, id) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelInlineEdit();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        saveInlineEdit(id);
      } else {
        handleComposerKeydown(e, 'rowedit');
      }
    }

    function editLogTimestamp(id) {
      const el = document.getElementById(`time-edit-${id}`);
      if (el) el.classList.toggle('hidden');
    }

    function applyLogTimestamp(id, val) {
      const item = db.entries.find(e => e.id === id);
      if (!item || !val) return;
      const dt = new Date(val);
      item.timestamp = dt.toISOString();
      item.hasTime = true;
      const nowFuture = dt.getTime() > Date.now() + 5 * 60 * 1000;
      if (nowFuture && item.type === 'log') {
        item.type = 'todo';
        item.isFuture = true;
        saveDB(); renderAll();
        showToast('Moved to Upcoming To-Do');
        return;
      }
      item.isFuture = nowFuture && item.type === 'todo';
      saveDB(); renderAll(); showToast('Timestamp updated');
    }

