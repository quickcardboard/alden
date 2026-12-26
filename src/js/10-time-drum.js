    // --- SCROLL DRUM ---
    // A snapping list of values: swipe to scroll, tap one to pick it. The value
    // is committed when the scroll settles. Used for times (When sheet, Settings)
    // and for the repeat count.
    const DRUM_ITEM_PX = 36;
    const drumHandlers = {};

    function timeDrumValues(stepMin) {
      const out = [];
      for (let m = 0; m < 1440; m += stepMin) out.push(m);
      return out;
    }
    const timeDrumLabel = m => formatHHMM(minutesToHHMM(m));

    // Mounts a drum into host. opts: { values, value, label(v), onChange(v) }.
    function mountScrollDrum(host, id, opts) {
      if (!host) return;
      const values = opts.values;
      const label = opts.label || (v => String(v));
      const items = values.map((v, i) => `<button type="button" class="ql-drum-item" data-idx="${i}" data-val="${v}" onclick="pickDrumValue('${id}', ${v})">${label(v)}</button>`).join('');
      host.innerHTML = `<div class="ql-drum"><div class="ql-drum-band" aria-hidden="true"></div>`
        + `<div id="${id}" class="ql-drum-viewport" onscroll="onScrollDrum(this)">`
        + `<div class="ql-drum-pad"></div>${items}<div class="ql-drum-pad"></div></div></div>`;
      const idx = drumNearestIndex(values, opts.value);
      drumHandlers[id] = { values, onChange: opts.onChange, last: values[idx], timer: null, shown: null };
      const vp = document.getElementById(id);
      if (vp) {
        vp.scrollTop = idx * DRUM_ITEM_PX;
        highlightDrum(vp, idx);
      }
    }

    function drumNearestIndex(values, v) {
      let best = 0;
      values.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(values[best] - v)) best = i; });
      return best;
    }

    function highlightDrum(vp, idx) {
      const h = drumHandlers[vp.id];
      if (h && h.shown === idx) return;
      if (h) h.shown = idx;
      vp.querySelectorAll('.ql-drum-item').forEach(el => {
        const d = Math.abs(parseInt(el.dataset.idx, 10) - idx);
        el.classList.toggle('is-active', d === 0);
        el.classList.toggle('is-near', d === 1);
      });
    }

    function drumIndexAt(vp) {
      return Math.max(0, Math.min(drumHandlers[vp.id].values.length - 1, Math.round(vp.scrollTop / DRUM_ITEM_PX)));
    }

    function onScrollDrum(vp) {
      const h = drumHandlers[vp.id];
      if (!h) return;
      const idx = drumIndexAt(vp);
      if (h.shown !== idx) triggerHaptic('light');
      highlightDrum(vp, idx);
      clearTimeout(h.timer);
      h.timer = setTimeout(() => commitDrum(vp.id, h.values[idx]), 140);
    }

    function commitDrum(id, value) {
      const h = drumHandlers[id];
      if (!h || h.last === value) return;
      h.last = value;
      if (typeof h.onChange === 'function') h.onChange(value);
    }

    function pickDrumValue(id, value) {
      const h = drumHandlers[id];
      const vp = document.getElementById(id);
      if (h && vp) {
        const idx = drumNearestIndex(h.values, value);
        const top = idx * DRUM_ITEM_PX;
        if (typeof vp.scrollTo === 'function') vp.scrollTo({ top, behavior: 'smooth' });
        else vp.scrollTop = top;
        highlightDrum(vp, idx);
      }
      commitDrum(id, value);
    }

    // Hold a time button and its drum opens (onHold, returns the drum's id); keep
    // the finger down and slide to turn the drum. A move before that is a normal
    // scroll. The buttons call slideDrum from ontouchmove, which (unlike a
    // listener added now) can stop the page from scrolling instead.
    const DRUM_SLIDE_SPEED = 1.5;
    let drumHold = null;
    function startDrumHold(ev, onHold) {
      if (drumHold) drumHold.end();
      const hold = drumHold = { x: ev.clientX, y: ev.clientY, vp: null, top: 0 };
      const ends = ['pointerup', 'pointercancel', 'touchend', 'touchcancel'];
      hold.end = () => {
        clearTimeout(hold.timer);
        ends.forEach(t => window.removeEventListener(t, hold.end));
        if (drumHold === hold) drumHold = null;
        if (!hold.vp || !hold.moved) return;
        const h = drumHandlers[hold.vp.id];
        hold.vp.style.scrollSnapType = '';
        if (h) pickDrumValue(hold.vp.id, h.values[drumIndexAt(hold.vp)]);
      };
      ends.forEach(t => window.addEventListener(t, hold.end));
      hold.timer = setTimeout(() => {
        const id = onHold();
        hold.vp = id ? document.getElementById(id) : null;
        if (hold.vp) hold.top = hold.vp.scrollTop;
      }, 400);
      const btn = ev.currentTarget;
      if (btn && btn.addEventListener) btn.addEventListener('contextmenu', e => e.preventDefault(), { once: true });
    }
    function slideDrum(ev) {
      const hold = drumHold, t = ev.touches && ev.touches[0];
      if (!hold || !t) return;
      if (!hold.vp) {
        if (Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > 12) hold.end();
        return;
      }
      if (ev.cancelable) ev.preventDefault();
      if (!hold.moved) {
        if (Math.abs(t.clientY - hold.y) < 6) return;
        hold.moved = true;
        hold.vp.style.scrollSnapType = 'none'; // or it jumps back between values
      }
      hold.vp.scrollTop = hold.top + (hold.y - t.clientY) * DRUM_SLIDE_SPEED;
    }

    // --- SETTINGS TIMES (Morning / Afternoon / Evening and the morning reminder) ---
    // Same as in the When sheet: tap or hold a time and the drum opens right
    // below it, already on that time.
    function parseHHMMToMinutes(hhmm) {
      if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return 480;
      const [h, m] = hhmm.split(':').map(Number);
      return Math.max(0, Math.min(1410, Math.round((h * 60 + m) / 30) * 30));
    }

    const SETTINGS_TIME_SLOTS = {
      morning: { title: 'Morning', btn: 'setting-hour-morning-btn', host: 'settings-anchor-drum-host' },
      afternoon: { title: 'Afternoon', btn: 'setting-hour-afternoon-btn', host: 'settings-anchor-drum-host' },
      evening: { title: 'Evening', btn: 'setting-hour-evening-btn', host: 'settings-anchor-drum-host' },
      morningTodo: { title: 'Reminder time', btn: 'setting-morning-time-btn', host: 'settings-reminder-drum-host' }
    };

    function settingsSlotMinutes(slot) {
      if (slot === 'morningTodo') return parseHHMMToMinutes(db.settings.morningTodoTime || '08:00');
      const dh = db.settings.dayHours || {};
      return parseHHMMToMinutes(dh[slot] || (slot === 'morning' ? '09:00' : slot === 'afternoon' ? '15:00' : '18:00'));
    }

    // Saves a settings time and updates its label.
    function setSettingsTime(slot, mins) {
      const hhmm = minutesToHHMM(Math.max(0, Math.min(1410, Math.round(mins / 30) * 30)));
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

    function isSettingsDrumOpen() { return !!state.settingsDrumOpen; }

    function openSettingsTimeDrum(slot) {
      const meta = SETTINGS_TIME_SLOTS[slot];
      const host = meta && document.getElementById(meta.host);
      if (!host) return;
      closeAllFloatingPopovers();
      state.settingsDrumSlot = slot;
      state.settingsDrumOpen = true;
      host.classList.remove('hidden');
      mountScrollDrum(host, 'settings-time-drum', {
        values: timeDrumValues(30), value: settingsSlotMinutes(slot), label: timeDrumLabel, onChange: m => setSettingsTime(slot, m)
      });
      host.classList.add('ql-reveal');
      const btn = document.getElementById(meta.btn);
      if (btn) { btn.classList.add('is-picking'); btn.setAttribute('aria-expanded', 'true'); }
      setTimeout(() => { try { host.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }, 60);
    }

    function closeSettingsTimeDrum() {
      if (!state.settingsDrumOpen) return;
      state.settingsDrumOpen = false;
      const meta = SETTINGS_TIME_SLOTS[state.settingsDrumSlot];
      if (!meta) return;
      const host = document.getElementById(meta.host);
      if (host) { host.classList.add('hidden'); host.innerHTML = ''; }
      const btn = document.getElementById(meta.btn);
      if (btn) { btn.classList.remove('is-picking'); btn.setAttribute('aria-expanded', 'false'); }
    }

    // Hold: opens the drum while the finger is still down. The tap that follows
    // the release must not close it again.
    function settingsTimeDown(ev, slot) {
      state.settingsHeld = false;
      startDrumHold(ev, () => {
        state.settingsHeld = true;
        triggerHaptic('medium');
        if (!(isSettingsDrumOpen() && state.settingsDrumSlot === slot)) openSettingsTimeDrum(slot);
        return 'settings-time-drum';
      });
    }

    function settingsTimeClick(slot) {
      if (state.settingsHeld) { state.settingsHeld = false; return; }
      if (isSettingsDrumOpen() && state.settingsDrumSlot === slot) closeSettingsTimeDrum();
      else openSettingsTimeDrum(slot);
    }

    // --- WHEN SHEET ---
    // Tap the date pill: a sheet opens below the composer, so the text and
    // Save stay visible. Pick a day (two weeks shown, or the month calendar),
    // then a time (presets, No time, or the drum for an exact time; holding a
    // preset opens the drum at that time), and optionally a repeat.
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

    function openWhenSheet(scope, section = null) {
      closeAllFloatingPopovers();
      const cur = whenCurrent(scope);
      state.activeComposer = scope;
      state.when = { open: true, scope, cal: false, drum: false, repeat: section === 'repeat', calY: cur.day.getFullYear(), calM: cur.day.getMonth() };
      const el = whenSheetEl();
      if (!el) return;
      const btn = document.getElementById(`${scope}-date-btn`);
      const box = btn && btn.closest ? btn.closest(WHEN_CONTAINERS) : null;
      if (box && typeof box.insertAdjacentElement === 'function') box.insertAdjacentElement('afterend', el);
      // Drop the keyboard so the sheet has room; typing again closes the sheet.
      const inp = document.getElementById(`${scope}-input`);
      if (inp && typeof inp.blur === 'function') inp.blur();
      installWhenSheetTaps(el);
      renderWhenSheet();
      el.classList.add('is-open');
      setTimeout(() => {
        const target = (section === 'repeat' && document.getElementById('when-repeat')) || el;
        try { target.scrollIntoView({ block: section === 'repeat' ? 'center' : 'nearest', behavior: 'smooth' }); } catch (e) {}
      }, 60);
    }

    // Taps in the sheet act on finger-up (pointerup on the same button, little
    // movement), and the browser's own click that follows is dropped. On some
    // Android WebViews the click after a tap in this sheet was lost, so the
    // buttons seemed dead; this doesn't depend on it.
    let whenTapStart = null;
    let whenTapFiredAt = 0;
    let whenGhostClick = false; // a browser click is still due for that tap
    function installWhenSheetTaps(el) {
      if (!el || el._tapsInstalled || typeof el.addEventListener !== 'function') return;
      el._tapsInstalled = true;
      el.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') { whenTapStart = null; return; }
        const btn = e.target.closest && e.target.closest('button');
        whenTapStart = btn ? { btn, x: e.clientX, y: e.clientY, t: Date.now() } : null;
      }, true);
      el.addEventListener('pointercancel', () => { whenTapStart = null; }, true);
      el.addEventListener('pointerup', e => {
        const st = whenTapStart; whenTapStart = null;
        if (!st) return;
        const btn = e.target.closest && e.target.closest('button');
        if (btn !== st.btn || Math.hypot(e.clientX - st.x, e.clientY - st.y) > 12 || Date.now() - st.t > 700) return;
        if (btn.classList.contains('ql-drum-item')) return; // the drum commits on scroll / click itself
        whenTapFiredAt = Date.now();
        whenGhostClick = true;
        btn.click();
      }, true);
      el.addEventListener('click', e => {
        if (e.isTrusted && Date.now() - whenTapFiredAt < 650 && !(e.target.closest && e.target.closest('.ql-drum-item'))) {
          e.stopPropagation(); e.preventDefault();
        }
      }, true);
      el.addEventListener('contextmenu', e => e.preventDefault());
    }

    function closeWhenSheet() {
      if (!state.when) return;
      state.when.open = false;
      const el = document.getElementById('when-sheet');
      if (el) { el.classList.remove('is-open'); el.innerHTML = ''; }
    }

    function toggleWhenSheet(scope, section = null) {
      if (isWhenSheetOpen() && state.when.scope === scope) closeWhenSheet();
      else openWhenSheet(scope, section);
    }

    function whenApply() {
      updateComposerLive(state.when.scope);
      renderWhenSheet();
    }

    function whenPickDay(y, m, d) {
      if (!isWhenSheetOpen()) return;
      const { c } = whenCurrent(state.when.scope);
      // A time picked by hand stays; a time typed in the text is parsed again on top of the new day.
      let h = 9, mi = 0;
      if (c.manualHasTime && c.manualDateISO) { const prev = new Date(c.manualDateISO); h = prev.getHours(); mi = prev.getMinutes(); }
      c.manualDateISO = new Date(y, m, d, h, mi, 0, 0).toISOString();
      c.picked.day = true;
      state.when.cal = false;
      triggerHaptic('light');
      whenApply();
    }

    // mins: minutes after midnight, or null for "No time".
    function whenPickTime(mins, close = false, fromDrum = false) {
      if (!isWhenSheetOpen()) return;
      const { c, day, parsed } = whenCurrent(state.when.scope);
      c.picked.time = mins !== null;
      if (mins === null) {
        c.noTime = [...new Set([...(c.noTime || []), ...parsed.reminderTimes])];
        c.manualDateISO = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0, 0, 0).toISOString();
        c.manualHasTime = false;
        c.reminderTimes = [];
        // A time picked by hand hid the one in the text; that one goes too.
        c.noTime.push(...whenCurrent(state.when.scope).parsed.reminderTimes);
      } else {
        c.noTime = null;
        const hhmm = minutesToHHMM(mins);
        c.manualDateISO = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(mins / 60), mins % 60, 0, 0).toISOString();
        c.manualHasTime = true;
        c.reminderTimes = [hhmm];
      }
      triggerHaptic('light');
      if (close) { updateComposerLive(state.when.scope); closeWhenSheet(); return; }
      // From the drum: leave the drum alone (re-rendering it would reset its
      // scroll) and only refresh what shows the time.
      if (fromDrum) { updateComposerLive(state.when.scope); whenRefreshTimes(); return; }
      whenApply();
    }

    // Holding a preset (Morning, Afternoon, Evening) sets it and opens the drum
    // there, to slide to the exact time; a plain tap just sets it.
    function whenPresetDown(ev, mins) {
      if (!isWhenSheetOpen()) return;
      state.when.held = false;
      startDrumHold(ev, () => {
        if (!isWhenSheetOpen()) return null;
        state.when.held = true;
        triggerHaptic('medium');
        // Don't rebuild the sheet while the finger is still down: the button
        // under it would be replaced and Android would turn the press into a
        // text selection. Set the time and open the drum in place.
        whenPickTime(mins, false, true);
        whenOpenDrumInPlace(mins);
        return 'when-drum';
      });
    }

    function whenOpenDrumInPlace(mins) {
      const host = document.getElementById('when-drum-host');
      if (!host) return;
      state.when.drum = true;
      const toggle = document.querySelector('#when-sheet .ql-when-exact');
      if (toggle) { toggle.classList.add('is-open'); toggle.setAttribute('aria-expanded', 'true'); }
      host.classList.remove('hidden');
      mountScrollDrum(host, 'when-drum', {
        values: timeDrumValues(30), value: mins, label: timeDrumLabel, onChange: m => whenPickTime(m, false, true)
      });
      host.classList.add('ql-reveal');
      setTimeout(() => { try { host.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }, 60);
    }

    function whenPresetClick(mins) {
      if (!isWhenSheetOpen()) return;
      if (state.when.held) { state.when.held = false; return; } // the hold already set it
      whenPickTime(mins);
    }

    // Updates the presets and the Exact time value without rebuilding the sheet.
    function whenRefreshTimes() {
      const el = document.getElementById('when-sheet');
      if (!el || !isWhenSheetOpen()) return;
      const { timeMin, hasDate } = whenCurrent(state.when.scope);
      el.querySelectorAll('.ql-when-time').forEach(btn => {
        const v = btn.dataset.min === 'none' ? null : Number(btn.dataset.min);
        const on = v === null ? (hasDate && timeMin === null) : v === timeMin;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', String(on));
      });
      const val = el.querySelector('.ql-when-exact-val');
      if (val) val.textContent = timeMin === null ? 'Set' : formatHHMM(minutesToHHMM(timeMin));
    }

    function whenTimesHTML(timeMin, hasDate) {
      const dh = db.settings.dayHours || { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const exactMin = (hhmm, dflt) => { const [h, m] = String(hhmm || dflt).split(':').map(Number); return h * 60 + m; };
      const presets = [
        { label: 'Morning', min: exactMin(dh.morning, '09:00') },
        { label: 'Afternoon', min: exactMin(dh.afternoon, '15:00') },
        { label: 'Evening', min: exactMin(dh.evening, '18:00') },
        { label: 'No time', min: null }
      ];
      return presets.map(p => {
        // "No time" only counts as chosen once there is a date (the pill says Now otherwise).
        const on = p.min === null ? (hasDate && timeMin === null) : p.min === timeMin;
        const sub = p.min === null ? 'date only' : formatHHMM(minutesToHHMM(p.min));
        const handlers = p.min === null
          ? 'onclick="whenPickTime(null)"'
          : `onpointerdown="whenPresetDown(event, ${p.min})" ontouchmove="slideDrum(event)" onclick="whenPresetClick(${p.min})"`;
        return `<button type="button" class="ql-when-time ${on ? 'is-selected' : ''}" data-min="${p.min === null ? 'none' : p.min}" aria-pressed="${on}" ${handlers}><span class="ql-when-time-label">${p.label}</span><span class="ql-when-time-sub">${sub}</span></button>`;
      }).join('');
    }

    // First day of the week (per the week-start setting) that contains d.
    function whenWeekStartOf(d) {
      const ws = db.settings.weekStart === 1 ? 1 : 0;
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - ws + 7) % 7));
    }

    // Back to whatever the text says (or Now). A log goes to Now, and so does a
    // to-do with nothing picked by hand: the date words in the text are turned
    // off, as if each had been tapped.
    function whenClear() {
      if (!isWhenSheetOpen()) return;
      const c = state.composers[state.when.scope];
      const picked = !!(c.manualDateISO || c.noTime);
      c.manualDateISO = null;
      c.manualHasTime = false;
      c.reminderTimes = [];
      c.remindBefore = null;
      c.noTime = null;
      c.picked.day = c.picked.time = false;
      const text = document.getElementById(`${state.when.scope}-input`)?.value || '';
      const said = parseEntry(text, c);
      if (said.dateDetected && ((said.type === 'log' && !said.isFuture) || !picked)) {
        const words = said.matchedRanges.map(r => text.slice(r.start, r.end).trim().toLowerCase());
        const dates = words.filter(w => parseEntry(w, makeComposerState('todo')).dateDetected);
        c.dismissedParse = [...new Set([...(c.dismissedParse || []), ...(dates.length ? dates : words)])];
      }
      const cur = whenCurrent(state.when.scope);
      state.when.cal = false;
      state.when.calY = cur.day.getFullYear();
      state.when.calM = cur.day.getMonth();
      whenApply();
    }

    // Redraw with the sheet growing or shrinking to its new height.
    function whenMorph(revealSel = null) {
      morphHeight(() => [document.getElementById('when-sheet')], renderWhenSheet, revealSel);
    }

    function toggleWhenCalendar() {
      if (!isWhenSheetOpen()) return;
      state.when.cal = !state.when.cal;
      if (state.when.cal) {
        const { day } = whenCurrent(state.when.scope);
        state.when.calY = day.getFullYear();
        state.when.calM = day.getMonth();
      }
      whenMorph('.ql-when-cal, .ql-when-days');
    }

    function whenShiftMonth(delta) {
      if (!isWhenSheetOpen()) return;
      const d = new Date(state.when.calY, state.when.calM + delta, 1);
      state.when.calY = d.getFullYear();
      state.when.calM = d.getMonth();
      whenMorph();
      slideIn(document.querySelector('#when-sheet .ql-when-cal-grid'), delta > 0 ? 1 : -1);
    }

    function toggleWhenDrum() {
      if (!isWhenSheetOpen()) return;
      state.when.drum = !state.when.drum;
      whenMorph(state.when.drum ? '#when-drum-host' : null);
    }

    const WHEN_ICON_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
    const WHEN_ICON_PREV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>';
    const WHEN_ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>';

    function whenDayButton(dt, selKey, todayKey, top, bottom, extraClass = '', pickFn = 'whenPickDay') {
      const key = dt.toDateString();
      const cls = key === selKey ? 'is-selected' : (key === todayKey ? 'is-today' : '');
      const aria = dt.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
      return `<button type="button" class="ql-when-day ${extraClass} ${cls}" aria-label="${aria}" aria-pressed="${key === selKey}" onclick="${pickFn}(${dt.getFullYear()}, ${dt.getMonth()}, ${dt.getDate()})">${top}${bottom}</button>`;
    }

    // A month grid; pickFn(y, m, d) and shiftFn(delta) are global function names.
    function whenMonthHTML(y, m, selKey, todayKey, pickFn, shiftFn) {
      const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
      const weekStart = db.settings.weekStart === 1 ? 1 : 0;
      const first = new Date(y, m, 1);
      const lead = (first.getDay() - weekStart + 7) % 7;
      const count = new Date(y, m + 1, 0).getDate();
      let cells = '';
      for (let i = 0; i < 7; i++) cells += `<span class="ql-when-cal-wd">${WD[(i + weekStart) % 7]}</span>`;
      for (let i = 0; i < lead; i++) cells += '<span></span>';
      for (let n = 1; n <= count; n++) cells += whenDayButton(new Date(y, m, n), selKey, todayKey, '', `${n}`, 'is-cal', pickFn);
      const title = first.toLocaleDateString([], { month: 'long', year: 'numeric' });
      return `<div class="ql-when-cal">
          <div class="ql-when-cal-head">
            <button type="button" class="ql-icon-btn" aria-label="Previous month" onclick="${shiftFn}(-1)">${WHEN_ICON_PREV}</button>
            <span class="ql-when-cal-title">${title}</span>
            <button type="button" class="ql-icon-btn" aria-label="Next month" onclick="${shiftFn}(1)">${WHEN_ICON_NEXT}</button>
          </div>
          <div class="ql-when-cal-grid">${cells}</div>
        </div>`;
    }

    function renderWhenSheet() {
      const el = document.getElementById('when-sheet');
      if (!el || !isWhenSheetOpen()) return;
      const w = state.when;
      const { day, timeMin, hasDate, parsed } = whenCurrent(w.scope);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const selKey = day.toDateString(), todayKey = today.toDateString();
      const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

      let days = '';
      if (!w.cal) {
        // Two weeks in calendar columns (week start from Settings): this week and
        // next, or the two weeks around the chosen day when it is further away.
        let start = whenWeekStartOf(today);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 14);
        if (day < start || day >= end) start = whenWeekStartOf(day);
        let cells = '';
        for (let i = 0; i < 14; i++) {
          const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const past = dt < today ? 'is-past' : '';
          const top = dt.toDateString() === todayKey ? 'Today' : (dt.getDate() === 1 ? dt.toLocaleDateString([], { month: 'short' }) : WD[dt.getDay()]);
          cells += whenDayButton(dt, selKey, todayKey, `<span class="ql-when-wd">${top}</span>`, `<span class="ql-when-num">${dt.getDate()}</span>`, past);
        }
        days = `<div class="ql-when-days">${cells}</div>`;
      } else {
        days = whenMonthHTML(w.calY, w.calM, selKey, todayKey, 'whenPickDay', 'whenShiftMonth');
      }
      const times = whenTimesHTML(timeMin, hasDate);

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
        ${renderRepeatSection(parsed, day)}
        <p class="ql-when-hint">Tip: hold Morning, Afternoon or Evening, then slide up or down for the exact time.</p>`;
      mountRepeatCountDrum(parsed);
      if (!w.drum) return;
      mountScrollDrum(document.getElementById('when-drum-host'), 'when-drum', {
        values: timeDrumValues(30), value: timeMin === null ? 540 : timeMin, label: timeDrumLabel, onChange: m => whenPickTime(m, false, true)
      });
    }
