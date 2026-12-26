    // --- FORMATTING & HASHTAG RENDERING ---
    function escapeHTML(str) {
      return String(str).replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
    }

    // For a value placed inside a quoted JS string in an inline handler:
    //   onclick="openThing('${jsArg(value)}')"
    // Escapes for the JS string first, then for the HTML attribute around it.
    function jsArg(value) {
      const js = String(value)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
      return escapeHTML(js);
    }

    function renderTextWithHashtags(raw, richNotes = false) {
      let s = escapeHTML(raw);
      if (richNotes) {
        s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
        s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">$1</a>');
      }
      s = s.replace(/(^|\s)(#[a-zA-Z0-9_-]+)/g, '$1<span class="hashtag-chip" onclick="event.stopPropagation(); setHashtagFilter(\'$2\')">$2</span>');
      return s;
    }

    function renderBellToggle(entry) {
      const on = entry.notify !== false;
      return `
        <button onclick="event.stopPropagation(); toggleFutureNotify('${jsArg(entry.id)}')" title="${on ? 'Notification ON' : 'Notification muted'}" class="tap-feel p-1 rounded-md transition" style="${on ? 'color: var(--ql-future-dot); background: var(--card);' : 'color: var(--muted-foreground); opacity: 0.45;'}">
          ${on
            ? `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`
            : `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`}
        </button>
      `;
    }

    function renderGCalBtn(entry) {
      const synced = isGCalSynced(entry);
      if (synced) {
        return `
          <button onclick="event.stopPropagation(); openInGoogleCalendar('${jsArg(entry.id)}')" title="Synced to Google Calendar · Tap to open & edit details" class="tap-feel inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-medium transition" style="color: var(--ql-accent); background: var(--ql-accent-soft); border: 1px solid var(--ql-accent-border);">
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span>GCal</span>
          </button>
        `;
      }
      return `
        <button onclick="event.stopPropagation(); openInGoogleCalendar('${jsArg(entry.id)}')" title="Open in Google Calendar (invite guests / edit details)" class="tap-feel p-1 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--card)] transition">
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        </button>
      `;
    }

    function renderNodeIcon(entry, isFuture = false) {
      if (entry.type === 'todo') {
        const borderStyle = isFuture
          ? 'border-style: dashed; border-color: var(--ql-col-todo);'
          : 'border-color: var(--ql-col-todo);';
        const title = isFuture ? 'Complete upcoming to-do (moves to Today)' : 'Check off & archive';
        return `
          <button type="button" onclick="event.stopPropagation(); completeEntryAnimated('${jsArg(entry.id)}')" title="${title}" aria-label="${title}" class="w-7 h-7 -my-1 -mx-1.5 inline-flex items-center justify-center shrink-0 rounded-full hover:scale-110 transition-transform">
            <span class="check-box relative w-3.5 h-3.5 rounded-full border-2 bg-[var(--card)] flex items-center justify-center shrink-0" style="${borderStyle}">
              <span class="check-ring absolute inset-0 rounded-full border-2 pointer-events-none opacity-0" style="border-color: var(--ql-col-done);"></span>
              <svg class="check-svg w-2 h-2" style="color: var(--ql-accent-fg);" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5L6.5 11.5L12.5 4.5"/></svg>
            </span>
          </button>
        `;
      }
      if (entry.type === 'notes') {
        return `<span class="w-2.5 h-2.5 rounded-full block shrink-0" style="background: var(--ql-col-notes);"></span>`;
      }
      if (isFuture) return `<span class="ql-dot-ahead" aria-label="Upcoming"></span>`; // hollow until it happens
      return `<span class="w-2.5 h-2.5 rounded-full block shrink-0" style="background: var(--ql-col-log);"></span>`;
    }

    // Tap a row: show it in full if it is cut off (or has a photo), fold it
    // back if open. A second tap on the same row within ROW_DOUBLE_TAP_MS edits
    // it. Timed by hand because the first tap re-renders the list, so the
    // browser's dblclick (which needs both taps on the same element) rarely fired.
    const ROW_DOUBLE_TAP_MS = 450;
    function rowTap(ev, id) {
      const now = Date.now();
      const last = state.rowLastTap;
      const e = db.entries.find(x => x.id === id);
      if (!e) return;
      const isNote = e.type === 'notes';
      if (last && last.id === id && now - last.at < ROW_DOUBLE_TAP_MS) {
        state.rowLastTap = null;
        if (last.toggled) {
          if (isNote) state.expandedNotes[id] = !state.expandedNotes[id];
          else state.expandedRows[id] = !state.expandedRows[id];
        }
        startInlineEdit(id);
        return;
      }
      let toggled = false;
      if (isNote) {
        state.expandedNotes[id] = !state.expandedNotes[id];
        toggled = true;
      } else {
        if (!state.expandedRows) state.expandedRows = {};
        const open = !!state.expandedRows[id];
        const span = ev && ev.currentTarget && ev.currentTarget.querySelector ? ev.currentTarget.querySelector('.truncate') : null;
        const cutOff = !!(span && span.scrollWidth > span.clientWidth + 1);
        const multiLine = (e.text || '').includes('\n');
        if (open || cutOff || multiLine || e.photo) {
          state.expandedRows[id] = !open;
          toggled = true;
        }
      }
      state.rowLastTap = { id, at: now, toggled };
      if (toggled) morphRow(id, () => { renderRailFeed(); renderTodos(); });
    }

    function toggleRowExpand(id) {
      if (!state.expandedRows) state.expandedRows = {};
      state.expandedRows[id] = !state.expandedRows[id];
      morphRow(id, () => { renderRailFeed(); renderTodos(); });
    }

    const PHOTO_ICON_SVG = `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;
    const EDIT_ICON_SVG = `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`;

    function peekRepeatSchedule(id) {
      const e = db.entries.find(x => x.id === id);
      if (!e) return;
      const bits = [];
      const repStr = repeatSummary(e);
      if (repStr) bits.push(repStr);
      if (e.hasTime !== false && Array.isArray(e.reminderTimes) && e.reminderTimes.length) {
        const dt = new Date(e.timestamp);
        const pad = n => String(n).padStart(2, '0');
        const mainHHMM = isNaN(dt) ? '' : `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        const extra = e.reminderTimes.filter(t => t !== mainHHMM);
        if (extra.length) bits.push(extra.map(formatHHMM).join(', '));
      }
      if (e.remindBefore) bits.push(`alert ${formatLead(e.remindBefore)} before`);
      if (bits.length) showToast(`${repStr ? '↻ ' : ''}${bits.join(' · ')}`);
    }

    // Which list is being drawn. An entry can be in both the timeline and To-Do;
    // only the one it is being edited from marks it (see startInlineEdit).
    let rowRenderPane = 'rail';
    function beginRowRender(pane) { rowRenderPane = pane; }
    function rowEditPaneFor(tab) { return tab === 'todos' ? 'todos' : 'rail'; }

    function renderRailRow(e, idx, total, { compact = false, isFuture = false, connectTop = true, connectBottom = true } = {}) {
      const railTopStyle = connectTop
        ? (isFuture ? 'border-left: 1.5px dashed var(--ql-future-rail);' : 'border-left: 1.5px solid var(--border);') : '';
      const railBotStyle = connectBottom
        ? (isFuture ? 'border-left: 1.5px dashed var(--ql-future-rail);' : 'border-left: 1.5px solid var(--border);') : '';
      const hasEntryTime = e.hasTime !== false;
      const canComplete = e.type === 'todo';
      const overdue = isOverdueTodo(e);

      if (compact) {
        const firstLine = (e.text || '').split('\n')[0];
        const widgetExpanded = !!(state.widgetExpanded && state.widgetExpanded[e.id]);
        const stamp = isFuture
          ? formatShortMonthDay(e.timestamp)
          : ((e.isDated === false || overdue) ? '' : (hasEntryTime ? formatShortTime(e.timestamp) : formatShortMonthDay(e.timestamp)));
        return `
          <div ${canComplete ? `data-todo-id="${escapeHTML(e.id)}"` : ''} class="todo-row relative grid grid-cols-[minmax(3.8rem,auto)_16px_1fr] gap-x-2.5 ${widgetExpanded ? 'items-start' : 'items-center'} py-1.5 text-xs ${overdue ? 'overdue-row px-1' : ''} ${state.lastAddedId === e.id ? 'entry-new' : ''}">
            <span class="font-mono ${overdue ? 'font-medium' : 'text-[var(--muted-foreground)]'} text-right leading-5 whitespace-nowrap" style="${overdue ? 'color: var(--ql-overdue);' : (isFuture ? 'color: var(--ql-col-todo);' : '')}">${stamp}</span>
            <div class="relative h-full flex items-center justify-center">
              ${connectTop ? `<span class="absolute top-[-6px] bottom-1/2 left-1/2 -translate-x-1/2" style="${railTopStyle}"></span>` : ''}
              ${connectBottom ? `<span class="absolute top-1/2 bottom-[-6px] left-1/2 -translate-x-1/2" style="${railBotStyle}"></span>` : ''}
              <div class="relative z-10 flex items-center justify-center">${renderNodeIcon(e, isFuture)}</div>
            </div>
            <div onclick="event.stopPropagation(); widgetRowTap('${jsArg(e.id)}')" title="Tap to show in full · Double-tap to edit" class="flex items-center gap-1 min-w-0 cursor-pointer">
              <span class="${widgetExpanded ? 'whitespace-pre-wrap break-words' : 'truncate'} leading-5 ${e.type === 'notes' ? 'italic opacity-90' : ''}">${escapeHTML(widgetExpanded ? (e.text || '') : firstLine)}</span>
              ${e.photo ? `<button onclick="event.stopPropagation(); openPhotoLightbox('${jsArg(e.id)}')" class="tap-feel shrink-0 p-0.5 rounded hover:bg-[var(--ql-accent-soft)] transition" style="color: var(--ql-accent);" title="View photo">${PHOTO_ICON_SVG}</button>` : ''}
            </div>
          </div>
        `;
      }

      const isNote = e.type === 'notes';
      const isExpanded = !!state.expandedNotes[e.id];
      const isRowExpanded = !!(state.expandedRows && state.expandedRows[e.id]);
      const isEditing = state.editingEntryId === e.id && (state.editingPane || 'rail') === rowRenderPane;

      const firstLine = (e.text || '').split('\n')[0];
      const photoPill = e.photo
        ? `<button onclick="event.stopPropagation(); openPhotoLightbox('${jsArg(e.id)}')" class="tap-feel shrink-0 inline-flex items-center justify-center w-6 h-5 ql-pill-radius transition" style="background: var(--ql-accent-soft); color: var(--ql-accent); border: 1px solid var(--ql-accent-border);" title="View attached photo">${PHOTO_ICON_SVG}</button>`
        : '';

      const schedBits = [];
      const repStr = repeatSummary(e);
      if (repStr) schedBits.push(`↻ ${repStr}`);
      if (hasEntryTime && e.reminderTimes && e.reminderTimes.length && isFuture) {
        const dt = new Date(e.timestamp);
        const pad = n => String(n).padStart(2, '0');
        const mainHHMM = isNaN(dt) ? '' : `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        const extraTimes = e.reminderTimes.filter(t => t !== mainHHMM);
        if (extraTimes.length) schedBits.push(extraTimes.map(formatHHMM).join(', '));
      }
      if (e.remindBefore && isFuture) schedBits.push(`alert ${formatLead(e.remindBefore)} before`);

      const hasGCal = isGCalSynced(e);
      const leftStampText = e.isDated === false
        ? ''
        : (overdue ? overdueStamp(e) : (hasEntryTime ? formatShortTime(e.timestamp) : ''));
      const repeatPeekBtn = schedBits.length
        ? `<button type="button" data-repeat-peek="${escapeHTML(e.id)}" onclick="event.stopPropagation(); peekRepeatSchedule('${jsArg(e.id)}')" title="${escapeHTML(schedBits.join(' · '))}" aria-label="Repeat schedule" class="tap-feel w-5 h-5 inline-flex items-center justify-center rounded text-xs font-medium hover:bg-[var(--ql-accent-soft)] transition" style="color: ${isFuture ? 'var(--ql-col-todo)' : 'var(--ql-accent)'};">${repStr || !e.remindBefore ? '↻' : '⏰\uFE0E'}</button>`
        : '';

      return `
        <div data-swipe-id="${escapeHTML(e.id)}" data-swipe-todo="${canComplete ? '1' : '0'}" ${canComplete ? `data-todo-id="${escapeHTML(e.id)}"` : ''} ${isNote ? `onclick="rowTap(event, '${jsArg(e.id)}')"` : ''} class="todo-row ${isEditing ? 'is-being-edited' : ''} group grid grid-cols-[minmax(3.1rem,auto)_16px_1fr] gap-x-2 pl-0 pr-1 py-2 ${overdue ? 'overdue-row my-0.5' : ''} ${isNote ? 'cursor-pointer' : ''} ${state.lastAddedId === e.id ? 'entry-new' : ''}">
          <!-- Column 1: Timestamp (Clickable in accent color ONLY when synced to Google Calendar) -->
          <div class="text-right">
            ${leftStampText ? (hasGCal
              ? `<button onclick="event.stopPropagation(); openInGoogleCalendar('${jsArg(e.id)}')" title="Open in Google Calendar" class="h-5 leading-5 font-mono text-xs hover:underline font-medium cursor-pointer block w-full text-right whitespace-nowrap" style="color: var(--ql-accent-text);">${leftStampText}</button>`
              : `<span class="h-5 leading-5 font-mono text-xs ${overdue ? 'font-medium' : 'text-[var(--muted-foreground)]'} block w-full text-right whitespace-nowrap" style="${overdue ? 'color: var(--ql-overdue);' : ''}">${leftStampText}</span>`)
              : `<span class="h-5 leading-5 font-mono text-[10px] text-[var(--muted-foreground)] opacity-55 block w-full text-right">—</span>`}
          </div>

          <!-- Column 2: Continuous Rail + Icon -->
          <div class="relative flex flex-col items-center">
            ${connectTop ? `<span class="absolute top-[-8px] h-[18px] left-1/2 -translate-x-1/2" style="${railTopStyle}"></span>` : ''}
            ${connectBottom ? `<span class="absolute top-[10px] bottom-[-8px] left-1/2 -translate-x-1/2" style="${railBotStyle}"></span>` : ''}
            <div class="relative z-10 h-5 flex items-center justify-center">${renderNodeIcon(e, isFuture)}</div>
          </div>

          <!-- Column 3: Content (Strictly 1 line for Logs, To-Dos & collapsed Notes!) -->
          <div class="min-w-0">
            <div class="flex items-center justify-between gap-2 min-h-[20px]">
              ${isNote && !isExpanded
                ? `<div class="flex items-center gap-1.5 min-w-0 flex-1 leading-5">
                     <span class="truncate text-sm">${renderTextWithHashtags(firstLine, false)}</span>
                     ${photoPill}
                     <span class="shrink-0 text-xs text-[var(--muted-foreground)] opacity-60">▾</span>
                   </div>`
                : isNote && isExpanded
                  ? `<div class="note-rich text-sm leading-5 whitespace-pre-wrap break-words flex-1">${renderTextWithHashtags(e.text, true)}</div>`
                  : `<div onclick="event.stopPropagation(); rowTap(event, '${jsArg(e.id)}')" title="Tap to expand · Double-tap to edit" class="flex items-center gap-1.5 min-w-0 flex-1 leading-5 cursor-pointer">
                       <span class="${isRowExpanded ? 'whitespace-pre-wrap break-words' : 'truncate'} text-sm">${renderTextWithHashtags(e.text, isRowExpanded)}</span>
                       ${isRowExpanded && e.photo ? '' : photoPill}
                     </div>`
              }
              <div class="flex items-center gap-0.5 shrink-0 h-5">
                ${repeatPeekBtn}
                ${isFuture ? renderBellToggle(e) : ''}
                <button onclick="event.stopPropagation(); deleteEntry('${jsArg(e.id)}')" title="Delete" class="hidden sm:inline-flex opacity-0 group-hover:opacity-100 text-[var(--muted-foreground)] hover:text-[var(--error)] transition p-0.5">
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 6L6 18M6 6l12 12"/></svg>
                </button>
              </div>
            </div>

            ${(isNote && isExpanded) ? `
              <div class="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-[var(--muted-foreground)]">
                <span>${formatDate(e.timestamp)}</span>
                <button type="button" onclick="event.stopPropagation(); startInlineEdit('${jsArg(e.id)}')" class="hover:underline" style="color: var(--ql-accent);">Edit full screen</button>
                <span class="ml-auto opacity-60">Tap to collapse ▴</span>
              </div>
            ` : ''}

            ${!isNote && isRowExpanded && e.photo ? `<button type="button" onclick="event.stopPropagation(); openPhotoLightbox('${jsArg(e.id)}')" class="block mt-2 w-full cursor-zoom-in" aria-label="View photo full screen"><img src="${getEntryPhotoSrc(e)}" alt="Attached photo" class="w-full max-h-72 rounded-lg border border-[var(--card-border)] object-cover" /></button>` : ''}
            ${isNote && isExpanded && e.photo ? `<img src="${getEntryPhotoSrc(e)}" onclick="event.stopPropagation(); openPhotoLightbox('${jsArg(e.id)}')" alt="Attachment" class="mt-2 max-h-28 rounded-md border border-[var(--card-border)] object-cover cursor-zoom-in" />` : ''}

          </div>
        </div>
      `;
    }

    // Same as the home-screen widget: a tap shows a long row in full (or folds
    // it), a second tap on the same row within WIDGET_DOUBLE_TAP_MS edits it.
    const WIDGET_DOUBLE_TAP_MS = 550;
    function widgetRowTap(id) {
      const now = Date.now();
      const last = state.widgetLastTap;
      state.widgetExpanded = state.widgetExpanded || {};
      if (last && last.id === id && now - last.at < WIDGET_DOUBLE_TAP_MS) {
        state.widgetLastTap = null;
        if (last.toggled) state.widgetExpanded[id] = !state.widgetExpanded[id];
        renderWidgetTimeline();
        openOverlayForEdit(id);
        return;
      }
      const e = db.entries.find(x => x.id === id);
      const text = (e && e.text) || '';
      const canExpand = text.length > 34 || text.includes('\n');
      state.widgetLastTap = { id, at: now, toggled: canExpand };
      if (canExpand) {
        state.widgetExpanded[id] = !state.widgetExpanded[id];
        renderWidgetTimeline();
      }
    }

    function renderWidgetTimeline() {
      const rows = db.settings.widgetRows || 3;
      const list = document.getElementById('widget-timeline-list');
      if (rows === 1) { list.innerHTML = ''; return; }

      const mode = state.activeWidgetTab;
      const now = new Date();
      const todayKey = toLocalDateKey(now);
      const yDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const yesterdayKey = toLocalDateKey(yDate);

      let futureTodos = [];
      if (mode !== 'notes') {
        const futureLimit = Math.max(0, Math.min(10, db.settings.widgetFutureCount ?? 3));
        if (futureLimit > 0) {
          futureTodos = db.entries
            .filter(e => e.type !== 'notes' && e.isFuture && !e.archived && (mode === 'auto' || e.type === mode))
            .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
            .slice(0, futureLimit)
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        }
      }

      let undatedTodos = [];
      let undatedIds = new Set();
      if (mode === 'auto' || mode === 'todo') {
        const pinnedLimit = Math.max(0, Math.min(6, db.settings.widgetUndatedCount ?? 3));
        undatedTodos = db.entries
          .filter(e => e.type === 'todo' && !e.isFuture && !e.archived && e.isDated === false)
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          .slice(0, pinnedLimit);
        undatedIds = new Set(undatedTodos.map(e => e.id));
      }

      const rollOverdue = db.settings.autoRollMissedTodos !== false && (mode === 'auto' || mode === 'todo');
      const rolledMissed = rollOverdue
        ? db.entries
            .filter(e => isOverdueTodo(e))
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        : [];
      const rolledIds = new Set(rolledMissed.map(e => e.id));

      const datedItems = db.entries
        .filter(e => !e.isFuture && !e.archived && !undatedIds.has(e.id) && !rolledIds.has(e.id))
        .filter(e => mode === 'auto' || e.type === mode)
        .filter(e => {
          const dk = toLocalDateKey(e.timestamp);
          return dk === todayKey || (dk === yesterdayKey && !isBesideDate(e));
        })
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

      if (!futureTodos.length && !undatedTodos.length && !rolledMissed.length && !datedItems.length) {
        list.innerHTML = `<div class="py-3 text-center text-xs text-[var(--muted-foreground)]">No ${MODE_LABELS[mode].toLowerCase()} entries for today or yesterday.</div>`;
        return;
      }

      let html = '';
      if (futureTodos.length) {
        html += `<div data-widget-future-group="1" class="future-zone py-0.5 mb-1">` + futureTodos.map((e, i) =>
          renderRailRow(e, i, futureTodos.length, { compact: true, isFuture: true, connectTop: i > 0, connectBottom: true })
        ).join('') + `</div>`;
        html += `<div id="widget-today-anchor" class="flex items-center gap-1.5 py-1 text-[10px] font-mono font-semibold select-none"><span style="color: var(--ql-accent);">TODAY</span><span class="flex-1 h-[1.5px] rounded-full" style="background: var(--ql-accent-border);"></span></div>`;
      }
      if (undatedTodos.length) {
        html += undatedTodos.map((e, i) =>
          renderRailRow(e, i, undatedTodos.length, { compact: true, isFuture: false, connectTop: false, connectBottom: false })
        ).join('');
      }
      if (undatedTodos.length && (rolledMissed.length || datedItems.length)) {
        html += `<div data-widget-pinned-divider="1" class="my-1.5 border-t border-[var(--card-border)]"></div>`;
      }
      if (rolledMissed.length) {
        html += `<div data-widget-overdue-group="1" class="space-y-0.5 mb-1">` + rolledMissed.map((e, i) =>
          renderRailRow(e, i, rolledMissed.length, { compact: true, isFuture: false, connectTop: false, connectBottom: false })
        ).join('') + `</div>`;
      }
      if (datedItems.length) {
        let shownYesterdayHeader = false;
        datedItems.forEach((e, i) => {
          const dk = toLocalDateKey(e.timestamp);
          if (dk === yesterdayKey && !shownYesterdayHeader) {
            shownYesterdayHeader = true;
            html += `<div class="flex items-center gap-2 pt-1.5 pb-0.5 text-[10px] font-mono font-medium select-none"><span style="color: var(--ql-accent);">Yesterday</span><span class="flex-1 h-[1px]" style="background: var(--card-border);"></span></div>`;
          }
          const prevSameDay = i > 0 && toLocalDateKey(datedItems[i - 1].timestamp) === dk;
          const nextSameDay = i < datedItems.length - 1 && toLocalDateKey(datedItems[i + 1].timestamp) === dk;
          html += renderRailRow(e, i, datedItems.length, { compact: true, isFuture: false, connectTop: prevSameDay, connectBottom: nextSameDay });
        });
      }

      list.innerHTML = html;
      if (futureTodos.length) {
        requestAnimationFrame(() => {
          const vp = document.getElementById('widget-list-viewport');
          const anchor = document.getElementById('widget-today-anchor');
          if (vp && anchor) vp.scrollTop = Math.max(0, anchor.offsetTop);
        });
      }
    }

