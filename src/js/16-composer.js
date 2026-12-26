    // --- OVERLAY & INLINE COMPOSERS ---
    function openOverlay(mode = 'auto', { skipKbd = false } = {}) {
      closeModeMenus(); closeAllFloatingPopovers();
      // Notes stay in the overlay as a taller composer (see updateComposerLive).
      state.overlayEditId = null;
      state.composers.overlay = makeComposerState(mode);
      document.getElementById('overlay-input').value = '';
      document.getElementById('overlay-photo-preview').classList.add('hidden');
      setMobilePane('home');
      document.getElementById('capture-overlay').classList.add('is-open');
      updateComposerLive('overlay');
      rememberEditorStart('overlay');
      setTimeout(() => {
        const inp = document.getElementById('overlay-input');
        if (inp) {
          inp.focus();
          ensureEditBoxVisible(inp);
          if (state.isOverlayOnly && !skipKbd) {
            try { window.Capacitor?.Plugins?.AldenWidget?.showKeyboard?.(); } catch (e) {}
          }
        }
      }, 80);
    }

    function openOverlayForEdit(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) { finishNativeOverlayIfNeeded(); return; } // deleted since the widget last drew
      closeModeMenus(); closeAllFloatingPopovers();
      if (item.type === 'notes' && !state.isOverlayOnly) { openFullscreenNoteEditor(id); return; }
      const cs = makeComposerState(item.type);
      cs.manualDateISO = item.isDated !== false ? item.timestamp : null;
      cs.manualHasTime = item.isDated !== false && item.hasTime !== false;
      cs.reminderTimes = [...(item.reminderTimes || [])];
      cs.dismissedParse = [...(item.dismissedParse || [])];
      if (cs.manualDateISO && !cs.manualHasTime) cs.noTime = parseEntry(item.text || '', cs).reminderTimes;
      cs.remindBefore = item.remindBefore || null;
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
      state.composers.overlay = cs;
      state.overlayEditId = id;
      const inp = document.getElementById('overlay-input');
      if (inp) inp.value = item.text || '';
      const prev = document.getElementById('overlay-photo-preview');
      if (prev) {
        const photoSrc = typeof getEntryPhotoSrc === 'function' ? getEntryPhotoSrc(item) : item.photo;
        if (photoSrc) {
          document.getElementById('overlay-photo-img').src = photoSrc;
          document.getElementById('overlay-photo-label').textContent = 'Attached photo';
          prev.classList.remove('hidden');
        } else {
          prev.classList.add('hidden');
        }
      }
      setMobilePane('home');
      document.getElementById('capture-overlay').classList.add('is-open');
      updateComposerLive('overlay');
      rememberEditorStart('overlay');
      setTimeout(() => {
        if (!inp) return;
        inp.focus();
        const len = inp.value.length;
        if (typeof inp.setSelectionRange === 'function') inp.setSelectionRange(len, len);
        ensureEditBoxVisible(inp);
        if (state.isOverlayOnly) {
          try { window.Capacitor?.Plugins?.AldenWidget?.showKeyboard?.(); } catch (e) {}
        }
      }, 80);
    }

    function openOverlayWithCamera() {
      openOverlay(state.activeWidgetTab === 'auto' ? 'log' : state.activeWidgetTab);
      openPhotoPicker('overlay');
    }

    function closeOverlayFromBackdrop() {
      if (Date.now() < (state._ignoreOverlayBackdropUntil || 0)) return;
      leaveEditor('overlay');
    }

    function closeOverlay() {
      state.overlayEditId = null;
      stopVoiceCapture(true); closeModeMenus(); closeAllFloatingPopovers();
      const ov = document.getElementById('capture-overlay'); ov.classList.remove('is-open'); ov.style.paddingBottom = '';
      finishNativeOverlayIfNeeded();
    }

    function toggleInlineComposer() {
      if (state.appTab === 'notes') {
        openFullscreenNoteEditor(null);
        return;
      }
      const box = document.getElementById('app-inline-composer');
      if (box.classList.contains('is-open')) leaveEditor('inline'); // the + (now ×) saves and closes
      else {
        closeOtherEditors('inline');
        closeModeMenus(); closeAllFloatingPopovers();
        const defaultMode = ['log', 'todos'].includes(state.appTab)
          ? (state.appTab === 'todos' ? 'todo' : state.appTab) : 'auto';
        state.composers.inline = makeComposerState(defaultMode);
        document.getElementById('inline-input').value = '';
        document.getElementById('inline-photo-preview').classList.add('hidden');
        box.classList.add('is-open');
        setNewButtonOpen(true);
        updateComposerLive('inline');
        rememberEditorStart('inline');
        setTimeout(() => document.getElementById('inline-input').focus(), 100);
      }
    }

    function closeInlineComposer() {
      stopVoiceCapture(true); closeModeMenus(); closeAllFloatingPopovers();
      document.getElementById('app-inline-composer').classList.remove('is-open');
      setNewButtonOpen(false);
    }

    // The + turns into × while a composer or the entry editor is open: tapping
    // it then saves and closes.
    function setNewButtonOpen(open) {
      const btn = document.getElementById('app-new-btn');
      if (!btn) return;
      btn.classList.toggle('is-active', open);
      btn.setAttribute('aria-label', open ? 'Close and save' : 'New entry. Hold to speak.');
    }

    function setComposerMode(scope, mode) {
      closeModeMenus();
      if (mode === 'notes' && scope !== 'overlay') {
        const ta = document.getElementById(`${scope}-input`);
        const carried = ta ? ta.value : '';
        const editId = scope === 'rowedit' ? state.editingEntryId : null;
        if (scope === 'overlay') {
          state.overlayEditId = null;
          stopVoiceCapture(true); closeModeMenus(); closeAllFloatingPopovers();
          const ov = document.getElementById('capture-overlay');
          if (ov) { ov.classList.remove('is-open'); ov.style.paddingBottom = ''; }
        }
        else if (scope === 'inline') closeInlineComposer();
        else if (scope === 'rowedit') cancelInlineEdit();
        openFullscreenNoteEditor(editId, carried);
        return;
      }
      state.composers[scope].mode = mode;
      updateComposerLive(scope);
      const lbl = document.getElementById(`${scope}-mode-label`);
      if (lbl) { lbl.classList.remove('morph-pop'); void lbl.offsetWidth; lbl.classList.add('morph-pop'); }
    }

    function syncComposerScroll(scope) {
      const inp = document.getElementById(`${scope}-input`);
      const bd = document.getElementById(`${scope}-hl-backdrop`);
      if (inp && bd) {
        bd.scrollTop = inp.scrollTop;
        bd.scrollLeft = inp.scrollLeft;
      }
    }

    function renderComposerHighlights(scope, rawText, parsed) {
      const bd = document.getElementById(`${scope}-hl-backdrop`);
      if (!bd) return;
      const text = rawText || '';
      const ranges = [
        ...((parsed && parsed.matchedRanges) || []),
        ...((parsed && parsed.heldRanges) || []).map(r => ({ start: r.start, end: r.end, held: true })),
        ...((parsed && parsed.dismissedRanges) || []).map(r => ({ start: r.start, end: r.end, off: true }))
      ].sort((a, b) => a.start - b.start);
      if (!text || !ranges.length) {
        bd.innerHTML = escapeHTML(text) + (text.endsWith('\n') ? ' ' : '');
        syncComposerScroll(scope);
        return;
      }
      const isStripped = !!(db.settings.stripTitle && parsed.type !== 'notes' && parsed.dateDetected);
      const cls = isStripped ? 'ql-parsed-tok is-stripped' : 'ql-parsed-tok';
      let out = '';
      let cursor = 0;
      for (const r of ranges) {
        if (r.start > text.length || r.end <= cursor) continue;
        const st = Math.max(cursor, r.start);
        const en = Math.min(text.length, r.end);
        if (st > cursor) out += escapeHTML(text.slice(cursor, st));
        out += `<mark class="${r.off ? 'ql-parsed-tok is-off' : r.held ? 'ql-parsed-tok' : cls}">${escapeHTML(text.slice(st, en))}</mark>`;
        cursor = en;
      }
      if (cursor < text.length) out += escapeHTML(text.slice(cursor));
      if (text.endsWith('\n')) out += ' ';
      bd.innerHTML = out;
      syncComposerScroll(scope);
    }

    // Tap an underlined word: it is no longer read as a date, time or repeat
    // (it gets a dotted line); tap it again to turn it back on. The marks sit
    // behind the textarea, so the tap is matched against their rectangles.
    function tapParsedWord(ev, scope) {
      const ta = document.getElementById(`${scope}-input`);
      const bd = document.getElementById(`${scope}-hl-backdrop`);
      const c = state.composers[scope];
      if (!ta || !bd || !c || ta.selectionStart !== ta.selectionEnd) return; // selecting text, not tapping
      const hit = Array.from(bd.querySelectorAll('.ql-parsed-tok')).find(m =>
        Array.from(m.getClientRects()).some(r =>
          ev.clientX >= r.left - 3 && ev.clientX <= r.right + 3 && ev.clientY >= r.top - 3 && ev.clientY <= r.bottom + 5));
      if (!hit) return;
      setParsedWord(scope, hit.textContent, hit.classList.contains('is-off'));
    }

    // A word was turned off: what it had set goes too, back to what the rest of
    // the text says, or Now. Needed because an entry being edited (or a time
    // changed in the When sheet) holds its date outside the text. What was
    // picked by hand stays.
    function dropWhatWordSet(c, text, wasOff) {
      const read = off => parseEntry(text, { ...makeComposerState(c.mode), dismissedParse: off });
      const before = read(wasOff), after = read(c.dismissedParse);
      if (before.repeat !== 'none' && after.repeat === 'none' && !c.picked.repeat) {
        const none = makeComposerState();
        Object.keys(none).filter(k => k.startsWith('repeat')).forEach(k => { c[k] = none[k]; });
      }
      ['remindBefore', 'durationMinutes'].forEach(k => { if (before[k] && !after[k]) c[k] = null; });
      const dropTime = () => { c.manualHasTime = false; c.reminderTimes = []; };
      const losesDay = before.dateDetected && (!after.dateDetected || (before.dayInText && !after.dayInText));
      const at = c.manualDateISO && new Date(c.manualDateISO);
      const ownDay = c.picked.day && at && at.toDateString() !== new Date(before.timestamp).toDateString();
      if (losesDay && !ownDay) {
        c.manualDateISO = null;
        if (!c.picked.time) dropTime();
        else if (at) { const d = new Date(); d.setHours(at.getHours(), at.getMinutes(), 0, 0); c.manualDateISO = d.toISOString(); }
      } else if (before.hasTime && !after.hasTime && !c.picked.time) dropTime();
    }

    function setParsedWord(scope, phrase, on) {
      const c = state.composers[scope];
      const key = String(phrase || '').trim().toLowerCase();
      if (!c || !key) return;
      const wasOff = c.dismissedParse || [];
      const list = wasOff.filter(p => p !== key);
      if (!on) list.push(key);
      c.dismissedParse = list;
      if (on) c.noTime = null;
      else dropWhatWordSet(c, document.getElementById(`${scope}-input`)?.value || '', wasOff);
      triggerHaptic('light');
      updateComposerLive(scope);
      if (isWhenSheetOpen()) renderWhenSheet();
      if (!on && !db.settings.parsedTapHintSeen) {
        db.settings.parsedTapHintSeen = true;
        saveDB();
        showToast('Kept as plain text. Tap it again to use it as a date.');
      }
    }

    function updateComposerLive(scope) {
      const c = state.composers[scope];
      const inp = document.getElementById(`${scope}-input`);
      if (!inp) return;
      const text = inp.value;
      const parsed = parseEntry(text, c);
      // An entry that already holds its date (being edited, or set in the When
      // sheet) isn't read for one again. Its date words stay underlined, so
      // they can still be tapped off.
      if (c.manualDateISO && parsed.type !== 'notes') {
        parsed.heldRanges = parseEntry(text, { ...makeComposerState(c.mode), dismissedParse: c.dismissedParse }).matchedRanges
          .filter(r => !parsed.matchedRanges.some(m => r.start < m.end && r.end > m.start));
      }
      renderComposerHighlights(scope, text, parsed);
      if (scope === 'inline' || scope === 'overlay') noteParsedForTip(text, parsed.matchedRanges || []);
      fitComposerText(scope);

      const autoBar = document.getElementById(`${scope}-autotag-bar`);
      if (autoBar) {
        const dismissed = Array.isArray(c.dismissedAutoTags) ? c.dismissedAutoTags : [];
        const matched = matchAutoTagRules(text, parsed.type).filter(t => !dismissed.includes(t));
        if (matched.length) {
          const calSet = getGCalFilterTagSet();
          autoBar.innerHTML = matched.map(tag => {
            const onCal = calSet.has(tag);
            return `<button type="button" onclick="dismissComposerAutoTag('${jsArg(scope)}', '${jsArg(tag)}')" title="Tap to skip ${tag} for this entry" class="tap-feel inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[11px] font-medium" style="background: var(--ql-accent-soft); color: var(--ql-accent); border: 1px solid var(--ql-accent-border);"><span>${escapeHTML(tag)}${onCal ? ' · Cal' : ''}</span><span class="opacity-70">×</span></button>`;
          }).join('');
          autoBar.classList.remove('hidden');
        } else {
          autoBar.innerHTML = '';
          autoBar.classList.add('hidden');
        }
      }

      const mLbl = document.getElementById(`${scope}-mode-label`);
      if (mLbl) mLbl.textContent = c.mode === 'auto' ? `Auto · ${MODE_LABELS[parsed.type]}` : MODE_LABELS[parsed.type];
      const mDot = document.getElementById(`${scope}-mode-dot`);
      if (mDot) mDot.style.background = entryTypeColor(parsed.type);

      // Show quiet Notes format bar ONLY when mode/classification is Notes
      const nBar = document.getElementById(`${scope}-notes-bar`);
      if (nBar) nBar.classList.toggle('hidden', parsed.type !== 'notes');
      if (scope === 'overlay') {
        const sheet = document.getElementById('overlay-sheet');
        if (sheet) sheet.classList.toggle('is-notes', parsed.type === 'notes');
      }

      // Date button — shows full time(s) when present, DATE ONLY when no time is written/picked
      const dBtn = document.getElementById(`${scope}-date-btn`);
      const dTxt = document.getElementById(`${scope}-date-text`);
      const dDot = document.getElementById(`${scope}-date-dot`);
      if (!dBtn || !dTxt || !dDot) return;

      if (parsed.dateDetected) {
        if (parsed.hasTime) {
          const tStr = parsed.reminderTimes.length > 0
            ? parsed.reminderTimes.map(formatHHMM).join(', ')
            : formatTime(parsed.timestamp);
          const durStr = parsed.durationMinutes ? ` (${formatDuration(parsed.durationMinutes)})` : '';
          dTxt.textContent = `${formatDate(parsed.timestamp)} · ${tStr}${durStr}`;
        } else {
          const durStr = parsed.durationMinutes ? ` (${formatDuration(parsed.durationMinutes)})` : '';
          dTxt.textContent = `${formatDate(parsed.timestamp)}${durStr}`;
        }
        if (parsed.remindBefore) dTxt.textContent += ` · alert ${formatLead(parsed.remindBefore)} before`;
        dBtn.classList.add('is-set');
        dBtn.classList.toggle('is-future', !!parsed.isFuture);
        dDot.classList.toggle('hidden', !parsed.isFuture);
      } else {
        dTxt.textContent = parsed.durationMinutes ? `Now (${formatDuration(parsed.durationMinutes)})` : 'Now';
        dBtn.classList.remove('is-set', 'is-future');
        dDot.classList.add('hidden');
      }

      // Repeat rule, shown inside the date pill (the pill opens the When sheet, which holds Repeat)
      const rTxt = document.getElementById(`${scope}-repeat-text`);
      if (!rTxt) return;
      const repeating = parsed.repeat && parsed.repeat !== 'none';
      rTxt.textContent = repeating ? `· ↻ ${repeatSummary(parsed)}` : '';
      rTxt.classList.toggle('hidden', !repeating);
    }

    function openPhotoPicker(scope) {
      state.photoTarget = scope;
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      if (plugin && typeof plugin.capturePhoto === 'function') {
        plugin.capturePhoto().then(res => {
          if (!res || !res.dataUrl) {
            if (res && res.error === 'unavailable') showToast('Camera unavailable on this device');
            return;
          }
          if (scope === 'notesfs') {
            state.notesFsPhoto = res.dataUrl;
            const img = document.getElementById('notes-fs-photo-img');
            const lbl = document.getElementById('notes-fs-photo-label');
            const prev = document.getElementById('notes-fs-photo-preview');
            if (img) img.src = res.dataUrl;
            if (lbl) lbl.textContent = 'Photo attached';
            if (prev) prev.classList.remove('hidden');
          } else if (state.composers[scope]) {
            state.composers[scope].photo = res.dataUrl;
            const img = document.getElementById(`${scope}-photo-img`);
            const lbl = document.getElementById(`${scope}-photo-label`);
            const prev = document.getElementById(`${scope}-photo-preview`);
            if (img) img.src = res.dataUrl;
            if (lbl) lbl.textContent = 'Photo attached';
            if (prev) prev.classList.remove('hidden');
          }
        }).catch(() => {
          showToast('Could not open camera');
        });
        return;
      }
      document.getElementById('camera-file-input').click();
    }

    function handlePhotoFile(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const scope = state.photoTarget;
      const reader = new FileReader();
      reader.onload = () => {
        if (scope === 'notesfs') {
          state.notesFsPhoto = reader.result;
          document.getElementById('notes-fs-photo-img').src = reader.result;
          document.getElementById('notes-fs-photo-label').textContent = file.name;
          document.getElementById('notes-fs-photo-preview').classList.remove('hidden');
        } else {
          state.composers[scope].photo = reader.result;
          document.getElementById(`${scope}-photo-img`).src = reader.result;
          document.getElementById(`${scope}-photo-label`).textContent = file.name;
          document.getElementById(`${scope}-photo-preview`).classList.remove('hidden');
        }
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    }

    function attachDemoPhoto(scope) {
      const dataUrl = makeDemoSvg(db.settings.customAccent || '#4d7c6f');
      if (scope === 'notesfs') {
        state.notesFsPhoto = dataUrl;
        document.getElementById('notes-fs-photo-img').src = dataUrl;
        document.getElementById('notes-fs-photo-label').textContent = 'whiteboard_snap.svg';
        document.getElementById('notes-fs-photo-preview').classList.remove('hidden');
      } else {
        state.composers[scope].photo = dataUrl;
        document.getElementById(`${scope}-photo-img`).src = dataUrl;
        document.getElementById(`${scope}-photo-label`).textContent = 'whiteboard_snap.svg';
        document.getElementById(`${scope}-photo-preview`).classList.remove('hidden');
      }
    }

    function clearPhoto(scope) {
      if (scope === 'notesfs') {
        state.notesFsPhoto = null;
        document.getElementById('notes-fs-photo-preview').classList.add('hidden');
      } else {
        state.composers[scope].photo = null;
        document.getElementById(`${scope}-photo-preview`).classList.add('hidden');
      }
    }

    function saveComposerEntry(scope) {
      const c = state.composers[scope];
      const rawText = document.getElementById(`${scope}-input`).value.trim();
      if (!rawText && !c.photo) { showToast('Write, dictate, or snap a photo first'); return; }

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

      if (scope === 'overlay' && state.overlayEditId) {
        const item = db.entries.find(e => e.id === state.overlayEditId);
        if (item) {
          item.type = parsed.type;
          if (item.fromCalendar) item.madeTodo = item.type === 'todo'; // see eventsToLogs
          item.text = finalText;
          item.timestamp = parsed.timestamp;
          item.hasTime = entryHasTime;
          item.isFuture = parsed.isFuture;
          item.isDated = entryIsDated;
          item.notify = parsed.isFuture ? !!item.notify : false;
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
          item.remindBefore = parsed.remindBefore;
          item.photo = c.photo;
          item.dismissedParse = [...(c.dismissedParse || [])];
        }
        state.overlayEditId = null;
        saveDB();
        if (item) syncEntryToNativeCalendar(item);
        closeOverlay();
        renderAll();
        showToast('Updated');
        return;
      }

      const entry = {
        id: nextEntryId('id'),
        type: parsed.type,
        text: finalText,
        timestamp: parsed.timestamp,
        hasTime: entryHasTime,
        isFuture: parsed.isFuture,
        isDated: entryIsDated,
        notify: parsed.isFuture && !!db.settings.defaultNotify,
        repeat: parsed.repeat,
        repeatDays: parsed.repeatDays,
        repeatMonthDays: parsed.repeatMonthDays,
        repeatInterval: parsed.repeatInterval,
        repeatByDay: parsed.repeatByDay,
        repeatCount: parsed.repeatCount,
        repeatUntil: parsed.repeatUntil,
        repeatExcludeDays: parsed.repeatExcludeDays || [],
        durationMinutes: parsed.durationMinutes || null,
        reminderTimes: parsed.reminderTimes,
        remindBefore: parsed.remindBefore,
        archived: false,
        photo: c.photo,
        dismissedParse: [...(c.dismissedParse || [])]
      };

      state.lastAddedId = entry.id;
      db.entries.unshift(entry);
      triggerHaptic('medium');
      saveDB();
      syncEntryToNativeCalendar(entry);

      if (scope === 'overlay') closeOverlay();
      else closeInlineComposer();

      renderAll();
      if (!entry.isFuture) revealEntry(entry.id);
      if (entry.isFuture) {
        scrollToFuture();
        showToast(entry.repeat !== 'none' ? `Scheduled ${repeatSummary(entry)}` : `Scheduled for ${formatDate(entry.timestamp)}`);
      } else {
        showToast(`Saved to ${MODE_LABELS[entry.type]}`);
      }
    }

    // --- LEAVING AN EDITOR: Back and tapping outside SAVE; only Cancel discards ---
    // Each editor remembers what it looked like when it opened. Leaving it:
    //   - new entry with text or a photo  -> save
    //   - existing entry that was changed -> save
    //   - nothing to save                 -> just close
    // (DEVELOPMENT.md, rule 6.)
    const EDITOR_INPUTS = { overlay: 'overlay-input', inline: 'inline-input', rowedit: 'rowedit-input', notesfs: 'notes-fs-textarea' };

    function editorFingerprint(scope, textOverride) {
      const el = document.getElementById(EDITOR_INPUTS[scope]);
      const text = textOverride !== undefined ? textOverride : (el ? el.value : '');
      const extra = scope === 'notesfs' ? (state.notesFsPhoto || null) : (state.composers[scope] || null);
      return JSON.stringify([String(text).trim(), extra]);
    }

    function rememberEditorStart(scope, textOverride) {
      if (!state.editorStart) state.editorStart = {};
      state.editorStart[scope] = editorFingerprint(scope, textOverride);
    }

    function editorHasContent(scope) {
      const el = document.getElementById(EDITOR_INPUTS[scope]);
      const text = el ? el.value.trim() : '';
      const photo = scope === 'notesfs' ? state.notesFsPhoto : (state.composers[scope] && state.composers[scope].photo);
      return !!(text || photo);
    }

    function editorChanged(scope) {
      return !state.editorStart || state.editorStart[scope] !== editorFingerprint(scope);
    }

    // Only one composer at a time: opening one leaves (saves or closes) the others.
    function closeOtherEditors(except) {
      if (except !== 'rowedit' && state.editingEntryId) leaveEditor('rowedit');
      const box = document.getElementById('app-inline-composer');
      if (except !== 'inline' && box && box.classList.contains('is-open')) leaveEditor('inline');
    }

    // After an entry was saved or its editor closed, scroll it into view and
    // flash it, so it's easy to see where it went.
    function revealEntry(id) {
      if (!id) return;
      requestAnimationFrame(() => {
        const pane = state.appTab === 'todos' ? '#app-view-todos' : '#app-view-rail';
        const row = document.querySelector(`${pane} [data-swipe-id="${CSS && CSS.escape ? CSS.escape(id) : id}"]`)
          || document.querySelector(`[data-swipe-id="${CSS && CSS.escape ? CSS.escape(id) : id}"]`);
        if (!row) return;
        row.classList.remove('entry-flash');
        void row.offsetWidth;
        row.classList.add('entry-flash');
        try { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
        setTimeout(() => row.classList.remove('entry-flash'), 1700);
      });
    }

    // Returns true if something was saved.
    function leaveEditor(scope) {
      const isEdit = scope === 'rowedit' ? !!state.editingEntryId
        : scope === 'overlay' ? !!state.overlayEditId
        : scope === 'notesfs' ? !!state.notesFsEntryId
        : false;
      const shouldSave = editorHasContent(scope) && (!isEdit || editorChanged(scope));
      if (shouldSave) {
        if (scope === 'rowedit') saveInlineEdit(state.editingEntryId);
        else if (scope === 'notesfs') saveFullscreenNote();
        else saveComposerEntry(scope);
        return true;
      }
      if (scope === 'rowedit') cancelInlineEdit();
      else if (scope === 'notesfs') closeFullscreenNoteEditor();
      else if (scope === 'overlay') closeOverlay();
      else closeInlineComposer();
      return false;
    }

