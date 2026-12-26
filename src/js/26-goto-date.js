    // --- FULL-SCREEN SCROLLABLE CALENDAR (Go to Date + Daily Entry Summaries) ---
    function toLocalDateKey(isoOrDate) {
      const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    function formatDateKeyLabel(dateKey) {
      const [y, m, d] = dateKey.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const todayKey = toLocalDateKey(new Date());
      if (dateKey === todayKey) return 'Today';
      const yest = new Date(); yest.setDate(yest.getDate() - 1);
      if (dateKey === toLocalDateKey(yest)) return 'Yesterday';
      const tom = new Date(); tom.setDate(tom.getDate() + 1);
      if (dateKey === toLocalDateKey(tom)) return 'Tomorrow';
      return dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: y !== new Date().getFullYear() ? 'numeric' : undefined });
    }

    function addDaysToDateKey(dateKey, deltaDays) {
      const [y, m, d] = dateKey.split('-').map(Number);
      const dt = new Date(y, m - 1, d + deltaDays);
      return toLocalDateKey(dt);
    }

    function diffDaysDateKey(aKey, bKey) {
      const [ay, am, ad] = aKey.split('-').map(Number);
      const [by, bm, bd] = bKey.split('-').map(Number);
      return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
    }

    function getAnchorScrollTop(sc, anchor) {
      if (!sc || !anchor) return 0;
      if (typeof sc.getBoundingClientRect === 'function' && typeof anchor.getBoundingClientRect === 'function') {
        const scRect = sc.getBoundingClientRect();
        if (scRect && scRect.height > 0) {
          const aRect = anchor.getBoundingClientRect();
          const delta = aRect.top - scRect.top;
          if (delta === 0 && (sc.scrollTop || 0) === 0 && (anchor.offsetTop || 0) > 0) {
            return Math.max(0, anchor.offsetTop || 0);
          }
          return Math.max(0, (sc.scrollTop || 0) + delta);
        }
      }
      return Math.max(0, anchor.offsetTop || 0);
    }

    function scrollAnchorToTop(sc, anchor, smooth = false) {
      if (!sc || !anchor) return;
      const targetTop = getAnchorScrollTop(sc, anchor);
      if (smooth && typeof sc.scrollTo === 'function') {
        sc.scrollTo({ top: targetTop, behavior: 'smooth' });
      } else {
        sc.scrollTop = targetTop;
        if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: targetTop, behavior: 'auto' });
      }
    }

    function getDaySummaryMap() {
      const map = {};
      const ensure = (k) => {
        if (!map[k]) map[k] = { logs: 0, notes: 0, todos: 0, done: 0 };
        return map[k];
      };
      for (const e of db.entries) {
        if (isBesideDate(e)) continue;
        if (e.type === 'todo' && e.archived) {
          const k = toLocalDateKey(e.completedAt || e.timestamp);
          ensure(k).done += 1;
        } else {
          const k = toLocalDateKey(e.timestamp);
          if (e.type === 'log') ensure(k).logs += 1;
          else if (e.type === 'notes') ensure(k).notes += 1;
          else if (e.type === 'todo') ensure(k).todos += 1;
        }
      }
      return map;
    }

    function openGotoDateModal() {
      closeAllFloatingPopovers();
      const base = state.activeDateFilter
        ? new Date(state.activeDateFilter + 'T12:00:00')
        : new Date();
      state.gotoCalYear = base.getFullYear();
      state.gotoCalMonth = base.getMonth();
      renderGotoModal(state.gotoCalMonth);
      document.getElementById('goto-date-modal').classList.add('is-open');
    }

    function closeGotoDateModal() {
      closeYearDrumPop();
      const modal = document.getElementById('goto-date-modal');
      if (modal) modal.classList.remove('is-open');
    }

    // --- GPU-SMOOTH CALENDAR YEAR DRUM PICKER (2020–2035) ---
    function buildYearDrum() {
      const track = document.getElementById('year-drum-track');
      const vp = document.getElementById('year-drum-viewport');
      if (!track || !vp || state.yearDrumBuilt) return;
      state.yearDrumBuilt = true;
      let html = '';
      for (let y = 2020; y <= 2035; y++) {
        html += `<div class="drum-item" data-drum-year="${y}" onclick="selectYearFromDrum(${y})">${y}</div>`;
      }
      track.innerHTML = html;

      // Wheel scrolling inside the year drum popover
      vp.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const next = Math.max(2020, Math.min(2035, state.yearDrumYear + (ev.deltaY > 0 ? 1 : -1)));
        if (next !== state.yearDrumYear) {
          scrollYearDrumTo(next, false);
          setGotoYear(next);
        }
      }, { passive: false });

      // Pointer drag-to-glide inside the year drum popover
      let dragging = false, startY = 0, anchorYear = 2026, moved = false;
      vp.addEventListener('pointerdown', (ev) => {
        dragging = true; moved = false; startY = ev.clientY; anchorYear = state.yearDrumYear;
      });
      window.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        const dy = ev.clientY - startY;
        if (Math.abs(dy) > 4) moved = true;
        if (moved) {
          const steps = Math.round(-dy / 26);
          const next = Math.max(2020, Math.min(2035, anchorYear + steps));
          if (next !== state.yearDrumYear) scrollYearDrumTo(next, false);
        }
      });
      window.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          vp.dataset.justDragged = '1';
          setGotoYear(state.yearDrumYear);
          setTimeout(() => { delete vp.dataset.justDragged; }, 80);
        }
      });
    }

    function highlightYearDrumItem(year) {
      const track = document.getElementById('year-drum-track');
      if (!track) return;
      const activeIdx = Math.max(0, Math.min(15, year - 2020));
      track.querySelectorAll('.drum-item').forEach((el, idx) => {
        el.classList.toggle('is-active', idx === activeIdx);
        el.classList.toggle('is-near', Math.abs(idx - activeIdx) === 1);
      });
    }

    function scrollYearDrumTo(year, instant = false) {
      const clamped = Math.max(2020, Math.min(2035, year));
      const track = document.getElementById('year-drum-track');
      state.yearDrumYear = clamped;
      if (!track) return;
      const idx = clamped - 2020;
      if (instant) {
        track.classList.add('is-instant');
        track.style.transform = `translateY(${42 - idx * 36}px)`;
        void track.offsetHeight;
        track.classList.remove('is-instant');
      } else {
        track.style.transform = `translateY(${42 - idx * 36}px)`;
      }
      highlightYearDrumItem(clamped);
    }

    function openYearDrumPop() {
      buildYearDrum();
      const pop = document.getElementById('goto-year-drum-pop');
      if (!pop) return;
      pop.classList.add('is-open');
      scrollYearDrumTo(state.gotoCalYear, true);
    }

    function closeYearDrumPop() {
      const pop = document.getElementById('goto-year-drum-pop');
      if (pop) pop.classList.remove('is-open');
    }

    function selectYearFromDrum(year) {
      const vp = document.getElementById('year-drum-viewport');
      if (vp && vp.dataset.justDragged) return;
      scrollYearDrumTo(year, false);
      setGotoYear(year);
      setTimeout(closeYearDrumPop, 140);
    }

    function onYearPillDown(e) {
      e.preventDefault();
      e.stopPropagation();
      buildYearDrum();
      const startY = e.clientY;
      const anchorYear = state.gotoCalYear;
      let dragged = false;
      state.yearHoldActive = false;
      clearTimeout(state.yearHoldTimer);

      state.yearHoldTimer = setTimeout(() => {
        state.yearHoldActive = true;
        openYearDrumPop();
      }, 150);

      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        if (Math.abs(dy) > 6) {
          dragged = true;
          clearTimeout(state.yearHoldTimer);
          if (!state.yearHoldActive) {
            state.yearHoldActive = true;
            openYearDrumPop();
          }
          const steps = Math.round(dy / 22);
          const next = Math.max(2020, Math.min(2035, anchorYear + steps));
          if (next !== state.yearDrumYear) {
            scrollYearDrumTo(next, false);
            const lbl = document.getElementById('goto-year-label');
            if (lbl) lbl.textContent = String(next);
          }
        }
      };

      const onUp = () => {
        clearTimeout(state.yearHoldTimer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (state.yearHoldActive || dragged) {
          const picked = state.yearDrumYear;
          state.yearHoldActive = false;
          setGotoYear(picked);
          setTimeout(closeYearDrumPop, 120);
        } else {
          const pop = document.getElementById('goto-year-drum-pop');
          if (pop && pop.classList.contains('is-open')) closeYearDrumPop();
          else openYearDrumPop();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    function renderGotoModal(scrollToMonth = null) {
      const year = state.gotoCalYear;
      const yearLbl = document.getElementById('goto-year-label');
      if (yearLbl) yearLbl.textContent = String(year);
      if (state.yearDrumBuilt) scrollYearDrumTo(year, false);

      const summaryMap = getDaySummaryMap();
      const todayKey = toLocalDateKey(new Date());
      const selKey = state.activeDateFilter;

      const container = document.getElementById('goto-cal-months');
      if (!container) return;

      let html = `
        <div class="flex justify-center">
          <button type="button" onclick="shiftGotoYear(-1)" class="tap-feel px-4 py-1.5 ql-pill-radius text-xs font-medium" style="background: var(--ql-accent-soft); color: var(--ql-accent); border: 1px solid var(--ql-accent-border);">↑ Load ${year - 1}</button>
        </div>
      `;

      for (let m = 0; m < 12; m++) {
        const weekStart = db.settings.weekStart === 1 ? 1 : 0;
        const firstDay = (new Date(year, m, 1).getDay() - weekStart + 7) % 7;
        const daysInMonth = new Date(year, m + 1, 0).getDate();
        let cells = '';

        for (let b = 0; b < firstDay; b++) {
          cells += `<div class="min-h-[68px] opacity-20"></div>`;
        }
        for (let day = 1; day <= daysInMonth; day++) {
          const pad = n => String(n).padStart(2, '0');
          const key = `${year}-${pad(m + 1)}-${pad(day)}`;
          const sum = summaryMap[key];
          const isToday = key === todayKey;
          const isSel = key === selKey;
          const cls = `cal-day-box p-1 sm:p-1.5 flex flex-col items-stretch text-left cursor-pointer ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}`;

          let badges = '';
          if (sum) {
            if (sum.todos > 0) {
              badges += `<span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] font-mono leading-tight" style="background: var(--ql-col-todo-soft); color: var(--ql-col-todo);"><span class="w-1.5 h-1.5 rounded-[1.5px] border shrink-0" style="border-color: var(--ql-col-todo);"></span>${sum.todos}</span>`;
            }
            if (sum.done > 0) {
              badges += `<span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] font-mono leading-tight" style="background: var(--ql-col-done-soft); color: var(--ql-col-done);">✓${sum.done}</span>`;
            }
            if (sum.logs > 0) {
              badges += `<span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] font-mono leading-tight" style="background: var(--ql-col-log-soft); color: var(--ql-col-log);">●${sum.logs}</span>`;
            }
            if (sum.notes > 0) {
              badges += `<span class="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[10px] font-mono leading-tight" style="background: var(--ql-col-notes-soft); color: var(--ql-col-notes);">●${sum.notes}</span>`;
            }
          }

          cells += `
            <button type="button" onclick="pickGotoDate('${jsArg(key)}')" class="${cls}" title="${MONTH_FULL[m]} ${day}, ${year}">
              <span class="font-mono text-[11px] font-semibold leading-none mb-1 ${isToday ? '' : 'text-[var(--foreground)]'}" style="${isToday ? 'color: var(--ql-accent);' : ''}">${day}</span>
              <div class="flex flex-wrap gap-0.5 mt-auto">${badges}</div>
            </button>
          `;
        }

        html += `
          <section id="goto-month-${year}-${m}" class="space-y-1.5">
            <div class="flex items-center justify-between px-0.5">
              <h3 class="text-sm font-semibold tracking-tight" style="color: var(--ql-accent);">${MONTH_FULL[m]} <span class="font-mono font-normal opacity-65 text-[var(--foreground)]">${year}</span></h3>
            </div>
            <div class="grid grid-cols-7 gap-1 sm:gap-1.5">
              ${cells}
            </div>
          </section>
        `;
      }

      html += `
        <div class="flex justify-center pt-1">
          <button type="button" onclick="shiftGotoYear(1)" class="tap-feel px-4 py-1.5 ql-pill-radius text-xs font-medium" style="background: var(--ql-accent-soft); color: var(--ql-accent); border: 1px solid var(--ql-accent-border);">↓ Load ${year + 1}</button>
        </div>
      `;

      container.innerHTML = html;

      if (scrollToMonth !== null && scrollToMonth !== undefined) {
        requestAnimationFrame(() => {
          const sec = document.getElementById(`goto-month-${year}-${scrollToMonth}`);
          const scroller = document.getElementById('goto-cal-scroll');
          if (sec && scroller) {
            scroller.scrollTo({ top: Math.max(0, sec.offsetTop - 8), behavior: 'auto' });
          }
        });
      }
    }

    function setGotoYear(y) {
      const yr = Math.max(2020, Math.min(2035, parseInt(y, 10) || new Date().getFullYear()));
      state.gotoCalYear = yr;
      renderGotoModal(0);
    }

    function shiftGotoYear(delta) {
      const yr = Math.max(2020, Math.min(2035, state.gotoCalYear + delta));
      if (yr === state.gotoCalYear) return;
      state.gotoCalYear = yr;
      renderGotoModal(delta < 0 ? 11 : 0);
    }

    function jumpGotoToToday() {
      const now = new Date();
      state.gotoCalYear = now.getFullYear();
      state.gotoCalMonth = now.getMonth();
      renderGotoModal(now.getMonth());
    }

    // --- JUMP TO A DATE FROM THE SEARCH BAR ---
    // When everything typed is a date ("last tuesday", "jan 15", "march 2028",
    // "christmas"), chips under the search bar offer to go there; Enter takes
    // the first. A date without a year or direction can mean the last one or the
    // next one: both are offered, the past first in the timeline (looking
    // something up), the next first in To-Do.
    function searchDateKeys(query, preferPast = true) {
      const q = String(query || '').trim();
      if (q.length < 3 || q.startsWith('#')) return [];
      const my = parseMonthYearPhrase(q);
      if (my) {
        const pad = n => String(n).padStart(2, '0');
        return [`${my.year}-${pad(my.month + 1)}-01`];
      }
      const p = parseEntry(q, makeComposerState('todo'));
      if (!p.dateDetected || p.hasTime || p.repeat !== 'none' || p.durationMinutes) return [];
      let rest = q;
      p.matchedRanges.slice().reverse().forEach(r => { rest = rest.slice(0, r.start) + rest.slice(r.end); });
      if (rest.replace(/[\s,.]/g, '')) return []; // other words too: an ordinary search
      const next = toLocalDateKey(p.timestamp);
      const alt = parseSingleDatePhrase(q, new Date(), true);
      const last = alt ? toLocalDateKey(alt) : next;
      if (last === next) return [next];
      return preferPast ? [last, next] : [next, last];
    }

    function renderSearchDates(which) {
      const host = document.getElementById(`${which}-search-dates`);
      const inp = document.getElementById(`${which}-search`);
      if (!host || !inp) return;
      const keys = searchDateKeys(inp.value, which !== 'todo');
      const said = (state.searchSaid || {})[which];
      host.classList.toggle('hidden', !keys.length && !said);
      host.innerHTML = (said ? `<p class="ql-search-said" role="status"><span><b>${escapeHTML(said[0])}</b>${escapeHTML(said[1])}</span><button type="button" onclick="searchExactly('${which}')">Exact words</button></p>` : '') + keys.map((key, i) => {
        const [y, m, d] = key.split('-').map(Number);
        const label = new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: y !== new Date().getFullYear() ? 'numeric' : undefined });
        return `<button type="button" onclick="goToSearchDate('${which}', '${key}')" class="ql-btn ${i ? 'ql-btn-quiet' : 'ql-btn-soft'} ql-btn-sm">Go to ${escapeHTML(label)}</button>`;
      }).join('');
    }

    function onSearchKeydown(e, which) {
      if (e.key !== 'Enter') return;
      const inp = e.target;
      const keys = searchDateKeys(inp.value, which !== 'todo');
      e.preventDefault();
      if (keys.length) goToSearchDate(which, keys[0]);
      else if (typeof inp.blur === 'function') inp.blur(); // hide the keyboard, keep the results
    }

    function goToSearchDate(which, key) {
      const inp = document.getElementById(`${which}-search`);
      if (inp) { inp.value = ''; if (typeof inp.blur === 'function') inp.blur(); }
      renderSearchDates(which);
      pickGotoDate(key);
    }

    function renderDateDividerHTML(dayKey, label, isToday = false, isJumped = false, opts = {}) {
      const idPrefix = opts.idPrefix || 'day-anchor-';
      const isEmpty = !!opts.isEmpty;
      const plusSvg = `<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
      const events = opts.idPrefix || opts.noEvents ? '' : dayEventsHTML(dayKey);
      const addBtn = `<button type="button" onclick="openInlineForDate('${jsArg(dayKey)}')" title="Add entry for ${escapeHTML(label)}" aria-label="Add entry for ${escapeHTML(label)}" class="date-add-btn tap-feel shrink-0">${plusSvg}</button>`;
      if (isToday) {
        const todayId = opts.idPrefix === 'todo-day-anchor-' ? 'todo-today-anchor' : 'today-anchor';
        return `
        <div id="${todayId}" data-day-anchor="${dayKey}" class="flex items-center gap-2.5 px-1.5 py-1.5 select-none ${isJumped ? 'day-jump-flash' : ''}">
          <span class="font-mono text-xs font-semibold tracking-wide shrink-0" style="color: var(--ql-accent-text);">TODAY</span>
          ${events}
          <div class="flex-1 h-[2px] rounded-full" style="background: var(--ql-accent-border);"></div>
          ${addBtn}
        </div>
      `;
      }
      const quietCls = isEmpty && !isJumped ? 'pt-2 pb-0.5 opacity-65' : 'pt-3 pb-1';
      return `
              <div id="${idPrefix}${dayKey}" data-day-anchor="${dayKey}" class="flex items-center gap-2.5 px-1.5 ${quietCls} select-none ${isJumped ? 'day-jump-flash' : ''}">
                <span class="font-mono text-[11px] font-semibold shrink-0" style="color: var(--ql-accent-text);">${escapeHTML(label)}</span>
                ${events}
                <div class="flex-1 h-[2px] rounded-full" style="background: var(--card-border);"></div>
                ${addBtn}
              </div>
            `;
    }

    function pickGotoDate(dateKey) {
      state.activeDateFilter = null;
      state.jumpedDateKey = dateKey;
      state.jumpedTopExtra = 0;
      state.jumpedBottomExtra = 0;
      state.initialScrollDone = true;
      state.todoInitialScrollDone = true;
      state.railShownDays = 0;
      closeGotoDateModal();
      if (state.appTab === 'export') setAppTab('timeline');
      renderRailFeed();
      renderTodos();
      const todayKey = toLocalDateKey(new Date());
      requestAnimationFrame(() => {
        if (state.appTab === 'todos') {
          const sc = document.getElementById('todo-scroll-container');
          const anchor = dateKey === todayKey
            ? document.getElementById('todo-today-anchor')
            : (document.getElementById(`todo-day-anchor-${dateKey}`) || document.getElementById('todo-today-anchor'));
          if (sc && anchor) scrollAnchorToTop(sc, anchor, false);
          onTodoScroll();
        } else {
          const sc = document.getElementById('rail-scroll-container');
          const anchor = dateKey === todayKey
            ? document.getElementById('today-anchor')
            : document.getElementById(`day-anchor-${dateKey}`);
          if (sc && anchor) scrollAnchorToTop(sc, anchor, false);
          onRailScroll();
        }
      });
      showToast(`Jumped to ${formatDateKeyLabel(dateKey)}`);
    }

    function clearDateFilter() {
      state.activeDateFilter = null;
      state.jumpedDateKey = null;
      renderRailFeed();
      renderTodos();
    }

    function openInlineForDate(dateKey) {
      closeOtherEditors('inline');
      const box = document.getElementById('app-inline-composer');
      const defaultMode = ['log', 'notes', 'todos'].includes(state.appTab)
        ? (state.appTab === 'todos' ? 'todo' : state.appTab) : 'auto';
      state.composers.inline = makeComposerState(defaultMode);
      const [y, m, d] = dateKey.split('-').map(Number);
      state.composers.inline.manualDateISO = new Date(y, m - 1, d, 9, 0, 0, 0).toISOString();
      state.composers.inline.manualHasTime = false;
      state.composers.inline.picked.day = true;
      document.getElementById('inline-input').value = '';
      document.getElementById('inline-photo-preview').classList.add('hidden');
      box.classList.add('is-open');
      setNewButtonOpen(true);
      updateComposerLive('inline');
      setTimeout(() => document.getElementById('inline-input').focus(), 100);
    }

    function clearSearchInput(which) {
      const id = which === 'todo' ? 'todo-search' : 'timeline-search';
      const inp = document.getElementById(id);
      if (inp) inp.value = '';
      renderSearchDates(which);
      if (which === 'todo') renderTodos();
      else renderRailFeed();
      if (inp && typeof inp.focus === 'function') inp.focus();
    }

