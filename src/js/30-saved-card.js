    // --- THE CARD AFTER SAVING ---
    // Shown when Alden had to decide what an entry is (Auto): says where it went, and
    // one tap makes it something else. The other type is read again from the words as
    // typed, so nothing is lost on the way. Nothing is learned from a correction.
    const SAVED_CARD_MS = 6000;
    const SAVED_CARD_TYPES = [['log', 'Log'], ['todo', 'To-do'], ['notes', 'Note']];
    let savedCard = null; // { id, rawText, composer, timer }

    // The words of an entry: without its date when that setting is on, with auto-tags.
    function entryTextFrom(parsed, rawText, c) {
      let text = (db.settings.stripTitle && parsed.type !== 'notes' && parsed.dateDetected)
        ? parsed.cleanText
        : (rawText || 'Captured photo');
      if (rawText) {
        const dismissed = Array.isArray(c.dismissedAutoTags) ? c.dismissedAutoTags : [];
        const lower = text.toLowerCase();
        const toAppend = matchAutoTagRules(rawText, parsed.type).filter(t => !dismissed.includes(t)
          && !new RegExp(`(?:^|\\s)${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\b|$)`, 'i').test(lower));
        if (toAppend.length) text = `${text} ${toAppend.join(' ')}`;
      }
      return text;
    }

    // The part of a new entry that comes from reading its words.
    function entryFieldsFrom(rawText, c) {
      const parsed = parseEntry(rawText || 'Captured photo', c);
      return {
        type: parsed.type,
        text: entryTextFrom(parsed, rawText, c),
        timestamp: parsed.timestamp,
        hasTime: parsed.type === 'todo' || parsed.dateDetected ? parsed.hasTime : true,
        isFuture: parsed.isFuture,
        isDated: parsed.type === 'todo' ? !!parsed.dateDetected : true,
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
        remindBefore: parsed.remindBefore
      };
    }

    // "Saved for Tue, Dec 29 at 2:00 PM"
    function savedCardWords(e) {
      const at = new Date(e.timestamp), key = toLocalDateKey(at), today = toLocalDateKey(new Date());
      if (e.type === 'notes') return 'Saved as a note';
      if (e.type === 'todo' && e.isDated === false) return 'Saved to your to-dos';
      if (e.repeat && e.repeat !== 'none') return `Saved, repeats ${repeatSummary(e).replace(/^./, x => x.toLowerCase())}`;
      const near = { [today]: 'today', [addDaysToDateKey(today, 1)]: 'tomorrow', [addDaysToDateKey(today, -1)]: 'yesterday' }[key];
      const day = near || at.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: at.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
      const time = e.hasTime === false ? '' : ` at ${formatTime(e.timestamp)}`;
      return `Saved ${e.isFuture ? 'for' : near ? '' : 'under'} ${day}${time}`.replace('  ', ' ');
    }

    // What this entry would be as another type; null when it can't be one (what
    // repeats is always a to-do).
    function savedAs(type) {
      const c = { ...savedCard.composer, mode: type };
      const fields = entryFieldsFrom(savedCard.rawText, c);
      return fields.type === type ? fields : null;
    }

    function showSavedCard(entry, rawText, composer) {
      const box = document.getElementById('saved-card');
      if (!box || state.isOverlayOnly) return false;
      hideSavedCard();
      hideAldenTip();
      clearTimeout(parsedTipTimer);
      savedCard = { id: entry.id, rawText, composer };
      savedCard.can = SAVED_CARD_TYPES.filter(([type]) => type === entry.type || savedAs(type)).map(([type]) => type);
      renderSavedCard();
      box.classList.add('is-shown');
      return true;
    }

    function renderSavedCard() {
      const box = document.getElementById('saved-card'), e = savedCard && db.entries.find(x => x.id === savedCard.id);
      if (!box || !e) { hideSavedCard(); return; }
      const line = (e.text || '').split('\n')[0], title = line.replace(/(?:\s+#[\p{L}\p{N}_-]+)+\s*$/u, '') || line;
      const dot = type => `<i class="is-${type}${type === 'log' && (e.type === 'log' ? e.isFuture : (savedAs('log') || {}).isFuture) ? ' is-ahead' : ''}" aria-hidden="true"></i>`;
      box.innerHTML = `<div class="ql-saved-top"><svg viewBox="-46 -112 92 118" style="--tone:${aldenTones(db.settings.customAccent).bg}" aria-hidden="true">${alSit('happy', { tail: false })}</svg>
        <div class="ql-saved-words"><b>${escapeHTML(title)}</b><span>${escapeHTML(savedCardWords(e))}</span></div>
        <button type="button" onclick="undoSavedCard()" class="ql-saved-undo">Undo</button></div>
        <div class="ql-saved-types" role="group" aria-label="Saved as">${SAVED_CARD_TYPES.map(([type, name]) => `<button type="button" onclick="setSavedType('${type}')" aria-pressed="${e.type === type}" class="${e.type === type ? 'is-active' : ''}"${savedCard.can.includes(type) ? '' : ' disabled'}>${dot(type)}${name}</button>`).join('')}</div>
        <div class="ql-saved-time" style="animation-duration:${SAVED_CARD_MS}ms"></div>`;
      clearTimeout(savedCard.timer);
      savedCard.timer = setTimeout(hideSavedCard, SAVED_CARD_MS);
    }

    function hideSavedCard() {
      if (savedCard) clearTimeout(savedCard.timer);
      savedCard = null;
      document.getElementById('saved-card')?.classList.remove('is-shown');
    }

    // Tapping anywhere else puts it away, without taking that tap. Scrolling doesn't.
    function onTapWithSavedCard(ev) {
      if (savedCard && !(ev.target && ev.target.closest && ev.target.closest('#saved-card'))) hideSavedCard();
    }

    function setSavedType(type) {
      const e = savedCard && db.entries.find(x => x.id === savedCard.id);
      if (!e || e.type === type) return;
      const fields = savedAs(type);
      if (!fields) return;
      Object.assign(e, fields);
      triggerHaptic('light');
      saveDB();
      syncEntryToNativeCalendar(e);
      renderAll();
      renderSavedCard();
    }

    function undoSavedCard() {
      const id = savedCard && savedCard.id;
      hideSavedCard();
      if (id) deleteEntry(id); // its "Removed" has an Undo of its own
    }
