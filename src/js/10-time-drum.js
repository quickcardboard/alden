    // --- SCROLL DRUM ---
    // A snapping list of times: swipe to scroll, tap a time to pick it. The
    // value is committed when the scroll settles. Used by the When sheet
    // (15-minute steps) and the Settings time popover (30-minute steps).
    const DRUM_ITEM_PX = 36;
    const drumHandlers = {};

    function renderScrollDrum(id, stepMin) {
      let items = '';
      for (let m = 0; m < 1440; m += stepMin) {
        items += `<button type="button" class="ql-drum-item" data-min="${m}" onclick="pickDrumItem('${id}', ${m})">${formatHHMM(minutesToHHMM(m))}</button>`;
      }
      return `<div class="ql-drum"><div class="ql-drum-band" aria-hidden="true"></div>`
        + `<div id="${id}" class="ql-drum-viewport" data-step="${stepMin}" onscroll="onScrollDrum(this)">`
        + `<div class="ql-drum-pad"></div>${items}<div class="ql-drum-pad"></div></div></div>`;
    }

    // Mounts a drum into host, centred on valueMin; onChange(mins) runs when the user settles on a time.
    function mountScrollDrum(host, id, stepMin, valueMin, onChange) {
      if (!host) return;
      host.innerHTML = renderScrollDrum(id, stepMin);
      drumHandlers[id] = { onChange, last: drumSnap(valueMin, stepMin), timer: null, shown: null };
      const vp = document.getElementById(id);
      if (vp) {
        vp.scrollTop = (drumSnap(valueMin, stepMin) / stepMin) * DRUM_ITEM_PX;
        highlightDrum(vp, drumSnap(valueMin, stepMin));
      }
    }

    function drumSnap(mins, stepMin) {
      return Math.max(0, Math.min(1440 - stepMin, Math.round((mins || 0) / stepMin) * stepMin));
    }

    function highlightDrum(vp, mins) {
      const h = drumHandlers[vp.id];
      if (h && h.shown === mins) return;
      if (h) h.shown = mins;
      vp.querySelectorAll('.ql-drum-item').forEach(el => {
        const d = Math.abs(parseInt(el.dataset.min, 10) - mins) / (parseInt(vp.dataset.step, 10) || 30);
        el.classList.toggle('is-active', d === 0);
        el.classList.toggle('is-near', d === 1);
      });
    }

    function onScrollDrum(vp) {
      const h = drumHandlers[vp.id];
      if (!h) return;
      const step = parseInt(vp.dataset.step, 10) || 30;
      const mins = drumSnap(Math.round(vp.scrollTop / DRUM_ITEM_PX) * step, step);
      if (h.shown !== mins) triggerHaptic('light');
      highlightDrum(vp, mins);
      clearTimeout(h.timer);
      h.timer = setTimeout(() => commitDrum(vp.id, mins), 140);
    }

    function commitDrum(id, mins) {
      const h = drumHandlers[id];
      if (!h || h.last === mins) return;
      h.last = mins;
      if (typeof h.onChange === 'function') h.onChange(mins);
    }

    function pickDrumItem(id, mins) {
      const vp = document.getElementById(id);
      const step = vp ? (parseInt(vp.dataset.step, 10) || 30) : 30;
      if (vp) {
        const top = (mins / step) * DRUM_ITEM_PX;
        if (typeof vp.scrollTo === 'function') vp.scrollTo({ top, behavior: 'smooth' });
        else vp.scrollTop = top;
        highlightDrum(vp, mins);
      }
      commitDrum(id, mins);
    }

    // --- SETTINGS TIME POPOVER (Morning / Afternoon / Evening hours and the morning reminder) ---
    function parseHHMMToMinutes(hhmm) {
      if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return 480;
      const [h, m] = hhmm.split(':').map(Number);
      return Math.max(0, Math.min(1410, Math.round((h * 60 + m) / 30) * 30));
    }

    const SETTINGS_TIME_SLOTS = {
      morning: { title: 'Morning', btn: 'setting-hour-morning-btn' },
      afternoon: { title: 'Afternoon', btn: 'setting-hour-afternoon-btn' },
      evening: { title: 'Evening', btn: 'setting-hour-evening-btn' },
      morningTodo: { title: 'Reminder time', btn: 'setting-morning-time-btn' }
    };

    function settingsSlotMinutes(slot) {
      if (slot === 'morningTodo') return parseHHMMToMinutes(db.settings.morningTodoTime || '08:00');
      const dh = db.settings.dayHours || {};
      return parseHHMMToMinutes(dh[slot] || (slot === 'morning' ? '09:00' : slot === 'afternoon' ? '15:00' : '18:00'));
    }

    // Saves a settings time and updates its label.
    function setSettingsTime(slot, mins) {
      const hhmm = minutesToHHMM(drumSnap(mins, 30));
      if (slot === 'morningTodo') {
        db.settings.morningTodoTime = hhmm;
        const lbl = document.getElementById('setting-morning-time-label');
        if (lbl) lbl.textContent = formatHHMM(hhmm);
      } else {
        if (!db.settings.dayHours) db.settings.dayHours = { morning: '09:00', afternoon: '15:00', evening: '18:00' };
        db.settings.dayHours[slot] = hhmm;
        const lbl = document.getElementById(`setting-hour-${slot}-label`);
        if (lbl) lbl.textContent = formatHHMM(hhmm);
        if (isWhenSheetOpen()) renderWhenSheet();
      }
      saveDB();
    }

    function selectSettingsDrumMin(mins) {
      setSettingsTime(state.settingsDrumSlot || 'morningTodo', mins);
    }

    function openSettingsTimeDrum(slot) {
      const meta = SETTINGS_TIME_SLOTS[slot];
      const pop = document.getElementById('settings-time-drum-pop');
      if (!meta || !pop) return;
      const wasOpenForSlot = pop.classList.contains('is-open') && state.settingsDrumSlot === slot;
      closeAllFloatingPopovers();
      if (wasOpenForSlot) return;
      state.settingsDrumSlot = slot;
      const title = document.getElementById('settings-time-drum-title');
      if (title) title.textContent = meta.title;
      mountScrollDrum(document.getElementById('settings-time-drum-host'), 'settings-time-drum', 30, settingsSlotMinutes(slot), m => setSettingsTime(slot, m));
      const btn = document.getElementById(meta.btn);
      pop.classList.add('is-open');
      if (btn) positionFloatingEl(pop, btn, true, true);
    }

    function closeSettingsTimeDrum() {
      const pop = document.getElementById('settings-time-drum-pop');
      if (pop) pop.classList.remove('is-open');
    }

    // --- WHEN SHEET ---
    // Tap the date pill: a sheet opens below the composer, so the text and
    // Save stay visible. Pick a day (two weeks shown, or the month calendar),
    // then a time (presets, No time, or the drum for an exact time).
    // Holding the pill still opens the slide-to-pick calendar (09-calendar-picker.js).
    const WHEN_CONTAINERS = '#app-inline-composer, #overlay-sheet, [data-rowedit-box]';

    function whenSheetEl() {
      let el = document.getElementById('when-sheet');
      if (!el && document.body) {
        el = document.createElement('div');
        el.id = 'when-sheet';
        el.className = 'ql-when';
        document.body.appendChild(el);
      }
      return el;
    }

    function isWhenSheetOpen() {
      return !!(state.when && state.when.open);
    }

    // What the composer currently resolves to: the day and (if any) time.
    function whenCurrent(scope) {
      const c = state.composers[scope];
      const text = document.getElementById(`${scope}-input`)?.value || '';
      const parsed = parseEntry(text, c);
      const at = parsed.dateDetected ? new Date(parsed.timestamp) : new Date();
      const day = new Date(at.getFullYear(), at.getMonth(), at.getDate());
      let timeMin = null;
      if (parsed.hasTime) {
        const t = (parsed.reminderTimes && parsed.reminderTimes[0]) || `${at.getHours()}:${at.getMinutes()}`;
        const [h, m] = t.split(':').map(Number);
        timeMin = h * 60 + m;
      }
      return { c, parsed, day, timeMin, hasDate: !!parsed.dateDetected };
    }

    function openWhenSheet(scope) {
      closeAllFloatingPopovers();
      const cur = whenCurrent(scope);
      state.activeComposer = scope;
      state.when = { open: true, scope, cal: false, drum: false, calY: cur.day.getFullYear(), calM: cur.day.getMonth() };
      const el = whenSheetEl();
      if (!el) return;
      const btn = document.getElementById(`${scope}-date-btn`);
      const box = btn && btn.closest ? btn.closest(WHEN_CONTAINERS) : null;
      if (box && typeof box.insertAdjacentElement === 'function') box.insertAdjacentElement('afterend', el);
      // Drop the keyboard so the sheet has room; typing again closes the sheet.
      const inp = document.getElementById(`${scope}-input`);
      if (inp && typeof inp.blur === 'function') inp.blur();
      renderWhenSheet();
      el.classList.add('is-open');
      setTimeout(() => { try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }, 60);
    }

    function closeWhenSheet() {
      if (!state.when) return;
      state.when.open = false;
      const el = document.getElementById('when-sheet');
      if (el) { el.classList.remove('is-open'); el.innerHTML = ''; }
    }

    function toggleWhenSheet(scope) {
      if (isWhenSheetOpen() && state.when.scope === scope) closeWhenSheet();
      else openWhenSheet(scope);
    }

    function whenApply(opts) {
      updateComposerLive(state.when.scope);
      renderWhenSheet(opts);
    }

    function whenPickDay(y, m, d) {
      if (!isWhenSheetOpen()) return;
      const { c } = whenCurrent(state.when.scope);
      // A time picked by hand stays; a time typed in the text is parsed again on top of the new day.
      let h = 9, mi = 0;
      if (c.manualHasTime && c.manualDateISO) { const prev = new Date(c.manualDateISO); h = prev.getHours(); mi = prev.getMinutes(); }
      c.manualDateISO = new Date(y, m, d, h, mi, 0, 0).toISOString();
      state.when.cal = false;
      triggerHaptic('light');
      whenApply();
    }

    // mins: minutes after midnight, or null for "No time".
    function whenPickTime(mins, close = false, fromDrum = false) {
      if (!isWhenSheetOpen()) return;
      const { c, day } = whenCurrent(state.when.scope);
      if (mins === null) {
        c.manualDateISO = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0, 0, 0).toISOString();
        c.manualHasTime = false;
        c.reminderTimes = [];
      } else {
        const hhmm = minutesToHHMM(mins);
        c.manualDateISO = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(mins / 60), mins % 60, 0, 0).toISOString();
        c.manualHasTime = true;
        c.reminderTimes = [hhmm];
      }
      triggerHaptic('light');
      if (close) { updateComposerLive(state.when.scope); closeWhenSheet(); }
      else whenApply({ keepDrum: fromDrum });
    }

    // Back to whatever the text says (or Now).
    function whenClear() {
      if (!isWhenSheetOpen()) return;
      const c = state.composers[state.when.scope];
      c.manualDateISO = null;
      c.manualHasTime = false;
      c.reminderTimes = [];
      const cur = whenCurrent(state.when.scope);
      state.when.cal = false;
      state.when.calY = cur.day.getFullYear();
      state.when.calM = cur.day.getMonth();
      whenApply();
    }

    function toggleWhenCalendar() {
      if (!isWhenSheetOpen()) return;
      state.when.cal = !state.when.cal;
      if (state.when.cal) {
        const { day } = whenCurrent(state.when.scope);
        state.when.calY = day.getFullYear();
        state.when.calM = day.getMonth();
      }
      renderWhenSheet();
    }

    function whenShiftMonth(delta) {
      if (!isWhenSheetOpen()) return;
      const d = new Date(state.when.calY, state.when.calM + delta, 1);
      state.when.calY = d.getFullYear();
      state.when.calM = d.getMonth();
      renderWhenSheet();
    }

    function toggleWhenDrum() {
      if (!isWhenSheetOpen()) return;
      state.when.drum = !state.when.drum;
      renderWhenSheet();
    }

    const WHEN_ICON_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
    const WHEN_ICON_PREV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>';
    const WHEN_ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>';

    function whenDayButton(dt, selKey, todayKey, top, bottom, extraClass = '') {
      const key = dt.toDateString();
      const cls = key === selKey ? 'is-selected' : (key === todayKey ? 'is-today' : '');
      const aria = dt.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
      return `<button type="button" class="ql-when-day ${extraClass} ${cls}" aria-label="${aria}" aria-pressed="${key === selKey}" onclick="whenPickDay(${dt.getFullYear()}, ${dt.getMonth()}, ${dt.getDate()})">${top}${bottom}</button>`;
    }

    function renderWhenSheet(opts = {}) {
      const el = document.getElementById('when-sheet');
      if (!el || !isWhenSheetOpen()) return;
      // A time set from the drum keeps the drum as it is, so its scroll isn't reset.
      const keptDrum = opts.keepDrum ? document.getElementById('when-drum-host') : null;
      if (keptDrum && keptDrum.parentNode && typeof keptDrum.remove === 'function') keptDrum.remove();
      const w = state.when;
      const { day, timeMin, hasDate } = whenCurrent(w.scope);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const selKey = day.toDateString(), todayKey = today.toDateString();
      const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

      let days = '';
      if (!w.cal) {
        let cells = '';
        for (let i = 0; i < 14; i++) {
          const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
          cells += whenDayButton(dt, selKey, todayKey, `<span class="ql-when-wd">${i === 0 ? 'Today' : WD[dt.getDay()]}</span>`, `<span class="ql-when-num">${dt.getDate()}</span>`);
        }
        days = `<div class="ql-when-days">${cells}</div>`;
      } else {
        const weekStart = db.settings.weekStart === 1 ? 1 : 0;
        const first = new Date(w.calY, w.calM, 1);
        const lead = (first.getDay() - weekStart + 7) % 7;
        const count = new Date(w.calY, w.calM + 1, 0).getDate();
        let cells = '';
        for (let i = 0; i < 7; i++) cells += `<span class="ql-when-cal-wd">${WD[(i + weekStart) % 7]}</span>`;
        for (let i = 0; i < lead; i++) cells += '<span></span>';
        for (let n = 1; n <= count; n++) {
          cells += whenDayButton(new Date(w.calY, w.calM, n), selKey, todayKey, '', `${n}`, 'is-cal');
        }
        const title = first.toLocaleDateString([], { month: 'long', year: 'numeric' });
        days = `<div class="ql-when-cal">
          <div class="ql-when-cal-head">
            <button type="button" class="ql-icon-btn" aria-label="Previous month" onclick="whenShiftMonth(-1)">${WHEN_ICON_PREV}</button>
            <span class="ql-when-cal-title">${title}</span>
            <button type="button" class="ql-icon-btn" aria-label="Next month" onclick="whenShiftMonth(1)">${WHEN_ICON_NEXT}</button>
          </div>
          <div class="ql-when-cal-grid">${cells}</div>
        </div>`;
      }

      const dh = db.settings.dayHours || { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const exactMin = (hhmm, dflt) => { const [h, m] = String(hhmm || dflt).split(':').map(Number); return h * 60 + m; };
      const presets = [
        { label: 'Morning', min: exactMin(dh.morning, '09:00') },
        { label: 'Afternoon', min: exactMin(dh.afternoon, '15:00') },
        { label: 'Evening', min: exactMin(dh.evening, '18:00') },
        { label: 'No time', min: null }
      ];
      const times = presets.map(p => {
        // "No time" only counts as chosen once there is a date (the pill says Now otherwise).
        const on = p.min === null ? (hasDate && timeMin === null) : p.min === timeMin;
        const sub = p.min === null ? 'date only' : formatHHMM(minutesToHHMM(p.min));
        return `<button type="button" class="ql-when-time ${on ? 'is-selected' : ''}" aria-pressed="${on}" onclick="whenPickTime(${p.min === null ? 'null' : p.min}, true)"><span class="ql-when-time-label">${p.label}</span><span class="ql-when-time-sub">${sub}</span></button>`;
      }).join('');

      const exactLabel = timeMin === null ? 'Set' : formatHHMM(minutesToHHMM(timeMin));
      el.innerHTML = `
        <div class="ql-when-head">
          <span class="ql-when-label">When</span><span class="ql-when-rule"></span>
          <button type="button" class="ql-btn ${w.cal ? 'ql-btn-primary' : 'ql-btn-soft'} ql-btn-sm" onclick="toggleWhenCalendar()"><span class="ql-btn-icon">${WHEN_ICON_CAL}</span>${w.cal ? 'Days' : 'Calendar'}</button>
          <button type="button" class="ql-btn ql-btn-quiet ql-btn-sm" onclick="whenClear()">Clear</button>
          <button type="button" class="ql-btn ql-btn-primary ql-btn-sm" onclick="closeWhenSheet()">Done</button>
        </div>
        ${days}
        <div class="ql-when-times">${times}</div>
        <button type="button" class="ql-when-exact ${w.drum ? 'is-open' : ''}" aria-expanded="${w.drum}" onclick="toggleWhenDrum()">
          <span>Exact time</span><span class="ql-when-exact-val">${exactLabel}</span>
          <svg class="ql-when-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div id="when-drum-host" class="${w.drum ? '' : 'hidden'}"></div>
        <p class="ql-when-hint">Tip: hold the date pill and slide to pick a day without lifting your thumb.</p>`;
      if (!w.drum) return;
      const host = document.getElementById('when-drum-host');
      if (keptDrum && host && typeof host.replaceWith === 'function') host.replaceWith(keptDrum);
      else mountScrollDrum(host, 'when-drum', 15, timeMin === null ? 540 : timeMin, m => whenPickTime(m, false, true));
    }
