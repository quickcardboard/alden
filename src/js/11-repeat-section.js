    // --- REPEAT (a section of the When sheet) ---
    // The sheet shows the repeat the parser read from the text. The first change
    // copies that into the composer and sets composer.repeatSet, after which the
    // sheet's choice wins (12-parser.js applies it at the end and still removes
    // the typed phrase from the title).
    const REPEAT_FIELDS = ['repeat', 'repeatDays', 'repeatMonthDays', 'repeatInterval', 'repeatByDay', 'repeatCount', 'repeatUntil', 'repeatExcludeDays'];
    const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const NTH_WORD = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', '-1': 'last' };

    function repeatComposer() {
      const scope = state.when.scope;
      const c = state.composers[scope];
      if (!c.repeatSet) {
        const { parsed } = whenCurrent(scope);
        REPEAT_FIELDS.forEach(k => {
          const v = parsed[k];
          c[k] = Array.isArray(v) ? [...v] : (v === undefined ? null : v);
        });
        c.repeat = c.repeat || 'none';
        c.repeatInterval = c.repeatInterval || 1;
        c.repeatDays = c.repeatDays || [];
        c.repeatMonthDays = c.repeatMonthDays || [];
        c.repeatExcludeDays = c.repeatExcludeDays || [];
        c.repeatSet = true;
        c.picked.repeat = true;
      }
      return c;
    }

    // Weekly days shown for a repeat (weekdays/weekends are weekly with fixed days).
    function repeatShownDays(r, day) {
      if (r.repeat === 'weekdays') return [1, 2, 3, 4, 5];
      if (r.repeat === 'weekends') return [0, 6];
      return r.repeatDays && r.repeatDays.length ? r.repeatDays : [day.getDay()];
    }

    function listWords(items) {
      if (items.length <= 1) return items.join('');
      return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
    }

    // Plain-English summary, e.g. "Every 2 weeks on Mon and Wed, 5 times".
    function describeRepeat(r, day) {
      const n = r.repeatInterval && r.repeatInterval > 1 ? r.repeatInterval : 1;
      let s;
      switch (r.repeat) {
        case 'daily': s = n > 1 ? `Every ${n} days` : 'Every day'; break;
        case 'weekdays': s = 'Every weekday'; break;
        case 'weekends': s = 'Every weekend'; break;
        case 'weekly': {
          const days = listWords(repeatShownDays(r, day).map(i => DAY_SHORT[i]));
          s = `${n > 1 ? `Every ${n} weeks` : 'Every week'} on ${days}`;
          break;
        }
        case 'monthly': {
          const every = n > 1 ? `Every ${n} months` : 'Every month';
          const m = String(r.repeatByDay || '').match(/^(-?\d)(SU|MO|TU|WE|TH|FR|SA)$/);
          if (m) s = `${every} on the ${NTH_WORD[m[1]] || m[1]} ${DAY_LONG[DAY_RRULE.indexOf(m[2])]}`;
          else {
            const ds = r.repeatMonthDays && r.repeatMonthDays.length ? r.repeatMonthDays : [day.getDate()];
            s = `${every} on the ${listWords(ds.map(x => (x === -1 ? 'last day' : ordinal(x))))}`;
          }
          break;
        }
        case 'yearly': s = `Every year on ${MONTH_NAMES[day.getMonth()]} ${day.getDate()}`; break;
        default: return 'Does not repeat';
      }
      if (r.repeatExcludeDays && r.repeatExcludeDays.length) s += `, skipping ${listWords(r.repeatExcludeDays.map(i => DAY_SHORT[i]))}`;
      if (r.repeatCount) s += `, ${r.repeatCount} ${r.repeatCount === 1 ? 'time' : 'times'}`;
      if (r.repeatUntil) s += `, until ${formatShortMonthDay(r.repeatUntil)}`;
      return s;
    }

    // The ways a monthly repeat can follow the chosen day.
    function monthlyOptions(day) {
      const d = day.getDate(), wd = day.getDay();
      const nth = Math.ceil(d / 7);
      const isLast = d + 7 > new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
      const opts = [{ mode: 'day', label: `On the ${ordinal(d)}` }];
      if (nth <= 4) opts.push({ mode: 'nth', label: `${NTH_WORD[nth][0].toUpperCase()}${NTH_WORD[nth].slice(1)} ${DAY_SHORT[wd]}`, byDay: `${nth}${DAY_RRULE[wd]}` });
      if (isLast) opts.push({ mode: 'last', label: `Last ${DAY_SHORT[wd]}`, byDay: `-1${DAY_RRULE[wd]}` });
      return opts;
    }

    function seg(buttons) {
      return buttons.map(b => `<button type="button" class="${b.on ? 'is-active' : ''}" aria-pressed="${!!b.on}" onclick="${b.click}">${b.label}</button>`).join('');
    }

    function renderRepeatSection(r, day) {
      const freq = r.repeat === 'weekdays' || r.repeat === 'weekends' ? 'weekly' : (r.repeat || 'none');
      const freqs = [['none', 'None'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']];
      const open = !!state.when.repeat;
      const val = freq === 'none' ? 'Never' : describeRepeat(r, day);
      let html = `<div id="when-repeat" class="ql-when-repeat">
        <button type="button" class="ql-when-exact ql-when-repeat-toggle ${open ? 'is-open' : ''}" aria-expanded="${open}" onclick="toggleWhenRepeat()">
          <span>Repeat</span><span class="ql-when-repeat-val">${escapeHTML(val)}</span>
          <svg class="ql-when-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>
        </button>`;
      if (!open) return html + '</div>';
      html += `
        <div class="ql-seg grid grid-cols-5 ql-when-freq">${seg(freqs.map(([f, label]) => ({ on: f === freq, label, click: `whenSetRepeat('${f}')` })))}</div>`;
      if (freq === 'none') return html + '</div>';

      const n = r.repeatInterval && r.repeatInterval > 1 ? r.repeatInterval : 1;
      const unit = { daily: 'days', weekly: 'weeks', monthly: 'months' }[freq];
      if (unit) {
        html += `<div class="ql-when-row"><span class="ql-when-row-label">Every</span>
          <div class="ql-seg ql-seg-compact grid grid-cols-4 ql-when-grow">${seg([1, 2, 3, 4].map(k => ({ on: k === n, label: `${k}`, click: `whenSetRepeatInterval(${k})` })))}</div>
          <span class="ql-when-row-label">${n === 1 ? unit.slice(0, -1) : unit}</span></div>`;
      }
      if (freq === 'weekly') {
        const on = repeatShownDays(r, day);
        const weekStart = db.settings.weekStart === 1 ? 1 : 0;
        const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
        const chips = [0, 1, 2, 3, 4, 5, 6].map(i => (i + weekStart) % 7).map(i => ({ on: on.includes(i), label: `<span aria-hidden="true">${LETTER[i]}</span><span class="sr-only">${DAY_LONG[i]}</span>`, click: `whenToggleRepeatDay(${i})` }));
        html += `<div class="ql-seg ql-seg-compact grid grid-cols-7 ql-when-weekdays">${seg(chips)}</div>`;
      }
      if (freq === 'monthly') {
        const opts = monthlyOptions(day);
        const cur = !r.repeatByDay ? 'day' : String(r.repeatByDay).startsWith('-1') ? 'last' : 'nth';
        html += `<div class="ql-seg grid ql-when-monthly" style="grid-template-columns: repeat(${opts.length}, minmax(0, 1fr));">${seg(opts.map(o => ({ on: o.mode === cur, label: o.label, click: `whenSetMonthlyMode('${o.mode}')` })))}</div>`;
      }

      const end = r.repeatCount ? 'after' : r.repeatUntil ? 'until' : 'never';
      html += `<div class="ql-when-row"><span class="ql-when-row-label">Ends</span>
        <div class="ql-seg grid grid-cols-3 ql-when-grow">${seg([['never', 'Never'], ['after', 'After'], ['until', 'On date']].map(([m, label]) => ({ on: m === end, label, click: `whenSetRepeatEnd('${m}')` })))}</div></div>`;
      if (end === 'after') html += '<div id="when-count-host"></div>';
      if (end === 'until') {
        const until = new Date(r.repeatUntil);
        const today = new Date(); today.setHours(0, 0, 0, 0);
        if (state.when.untilY === undefined) { state.when.untilY = until.getFullYear(); state.when.untilM = until.getMonth(); }
        html += whenMonthHTML(state.when.untilY, state.when.untilM, until.toDateString(), today.toDateString(), 'whenPickUntil', 'whenShiftUntilMonth');
      }
      html += '</div>';
      return html;
    }

    // Repeat starts collapsed to one row showing the current rule; the repeat
    // pill (section 'repeat') opens the sheet with it expanded.
    function toggleWhenRepeat() {
      if (!isWhenSheetOpen()) return;
      state.when.repeat = !state.when.repeat;
      whenMorph(state.when.repeat ? '#when-repeat > :nth-child(n+2)' : null);
    }

    function mountRepeatCountDrum(r) {
      const host = document.getElementById('when-count-host');
      if (!host || !r.repeatCount) return;
      const values = [];
      for (let k = 1; k <= 99; k++) values.push(k);
      mountScrollDrum(host, 'when-count-drum', {
        values, value: r.repeatCount, label: k => `${k} ${k === 1 ? 'time' : 'times'}`, onChange: k => whenSetRepeatCount(k)
      });
    }

    function whenSetRepeat(freq) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      const { day } = whenCurrent(state.when.scope);
      const prev = c.repeat || 'none';
      if (freq === 'none') {
        c.repeat = 'none';
        c.repeatDays = []; c.repeatMonthDays = []; c.repeatInterval = 1; c.repeatByDay = null;
        c.repeatCount = null; c.repeatUntil = null; c.repeatExcludeDays = [];
      } else {
        const prevWeekly = prev === 'weekly' || prev === 'weekdays' || prev === 'weekends';
        if (freq === 'weekly' && prevWeekly) {
          c.repeatDays = repeatShownDays(c, day);
        } else {
          if (freq !== prev) c.repeatInterval = 1;
          c.repeatDays = freq === 'weekly' ? [day.getDay()] : [];
        }
        if (freq === 'monthly') {
          if (prev !== 'monthly') { c.repeatMonthDays = [day.getDate()]; c.repeatByDay = null; }
        } else { c.repeatMonthDays = []; c.repeatByDay = null; }
        if (freq === 'yearly') c.repeatInterval = 1;
        c.repeat = freq;
      }
      triggerHaptic('light');
      whenApply();
    }

    // weekdays/weekends become a plain weekly repeat once edited.
    function repeatAsWeekly(c) {
      if (c.repeat === 'weekdays' || c.repeat === 'weekends') {
        c.repeatDays = c.repeat === 'weekdays' ? [1, 2, 3, 4, 5] : [0, 6];
        c.repeat = 'weekly';
      }
    }

    function whenToggleRepeatDay(i) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      const { day } = whenCurrent(state.when.scope);
      repeatAsWeekly(c);
      const days = repeatShownDays(c, day);
      if (days.includes(i)) {
        if (days.length === 1) return; // at least one day
        c.repeatDays = days.filter(d => d !== i);
      } else {
        c.repeatDays = [...days, i].sort((a, b) => a - b);
      }
      triggerHaptic('light');
      whenApply();
    }

    function whenSetRepeatInterval(n) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      repeatAsWeekly(c);
      c.repeatInterval = Math.max(1, Math.min(52, n));
      whenApply();
    }

    function whenSetMonthlyMode(mode) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      const { day } = whenCurrent(state.when.scope);
      const opt = monthlyOptions(day).find(o => o.mode === mode);
      if (!opt) return;
      if (mode === 'day') { c.repeatByDay = null; c.repeatMonthDays = [day.getDate()]; }
      else { c.repeatByDay = opt.byDay; c.repeatMonthDays = []; }
      whenApply();
    }

    function whenSetRepeatEnd(mode) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      const { day } = whenCurrent(state.when.scope);
      if (mode === 'never') { c.repeatCount = null; c.repeatUntil = null; }
      if (mode === 'after') { c.repeatUntil = null; c.repeatCount = c.repeatCount || 5; }
      if (mode === 'until') {
        c.repeatCount = null;
        if (!c.repeatUntil) c.repeatUntil = new Date(day.getFullYear(), day.getMonth() + 1, day.getDate(), 23, 59, 59, 0).toISOString();
        const u = new Date(c.repeatUntil);
        state.when.untilY = u.getFullYear();
        state.when.untilM = u.getMonth();
      }
      whenApply();
    }

    function whenSetRepeatCount(n) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      c.repeatCount = Math.max(1, Math.min(99, n));
      c.repeatUntil = null;
      // Set from the drum: keep the drum as it is and only refresh the summary.
      updateComposerLive(state.when.scope);
      const { day, parsed } = whenCurrent(state.when.scope);
      const val = document.querySelector('#when-sheet .ql-when-repeat-val');
      if (val) val.textContent = describeRepeat(parsed, day);
    }

    function whenPickUntil(y, m, d) {
      if (!isWhenSheetOpen()) return;
      const c = repeatComposer();
      c.repeatUntil = new Date(y, m, d, 23, 59, 59, 0).toISOString();
      c.repeatCount = null;
      triggerHaptic('light');
      whenApply();
    }

    function whenShiftUntilMonth(delta) {
      if (!isWhenSheetOpen()) return;
      const d = new Date(state.when.untilY, state.when.untilM + delta, 1);
      state.when.untilY = d.getFullYear();
      state.when.untilM = d.getMonth();
      renderWhenSheet();
    }
