    // --- POSITIONING HELPER (Viewport-safe so popovers NEVER clip!) ---
    function positionFloatingEl(popEl, anchorEl, preferAbove = true, centerOnAnchor = false) {
      const rect = anchorEl.getBoundingClientRect();
      const popW = popEl.offsetWidth || 280;
      const popH = popEl.offsetHeight || 220;
      const vw = window.innerWidth, vh = window.innerHeight;

      let left = centerOnAnchor
        ? rect.left + rect.width / 2 - popW / 2
        : rect.right - popW;
      if (left < 8) left = 8;
      if (left + popW > vw - 8) left = vw - popW - 8;

      const gap = centerOnAnchor ? 14 : 8;
      let top = preferAbove ? rect.top - popH - gap : rect.bottom + (centerOnAnchor ? 10 : 8);
      if (top < 8) top = rect.bottom + 8;
      if (top + popH > vh - 8) top = Math.max(8, vh - popH - 8);

      popEl.style.left = `${left}px`;
      popEl.style.top = `${top}px`;
    }

    function clearRailDwell() {
      clearTimeout(state.railHoverTimer);
      state.railHoverTimer = null;
      state.railHoverTarget = null;
      document.querySelectorAll('.cal-rail-chip.is-pending').forEach(c => c.classList.remove('is-pending'));
    }

    function closeAllFloatingPopovers() {
      clearRailDwell();
      document.getElementById('floating-cal-2d').classList.remove('is-open');
      document.getElementById('floating-time-pop').classList.remove('is-open');
      document.getElementById('floating-repeat-pop').classList.remove('is-open');
      const sDrum = document.getElementById('settings-time-drum-pop');
      if (sDrum) sDrum.classList.remove('is-open');
    }

    // --- IDEA C: HOLD-AND-SLIDE 2D CALENDAR (-1 MONTH LEFT RAIL, +5 MONTHS RIGHT RAIL) ---
    function buildIdeaCCalendar() {
      const now = new Date();
      const target = new Date(now.getFullYear(), now.getMonth() + state.calMonthOffset, 1);
      const y = target.getFullYear(), m = target.getMonth();

      document.getElementById('cal-2d-month-title').textContent = `${MONTH_NAMES[m]} ${y}`;

      // Left Rail: 1 Month Back (-1) + Current (0)
      const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const curDate = new Date(now.getFullYear(), now.getMonth(), 1);
      document.getElementById('cal-left-rail').innerHTML = `
        <div data-rail-off="-1" onclick="selectRailMonth(-1)" class="cal-rail-chip py-1.5 rounded-md cursor-pointer ${state.calMonthOffset === -1 ? 'is-active' : ''}">
          <div>‹</div>
          <div>${MONTH_NAMES[prevDate.getMonth()]}</div>
        </div>
        <div data-rail-off="0" onclick="selectRailMonth(0)" class="cal-rail-chip py-1.5 rounded-md cursor-pointer ${state.calMonthOffset === 0 ? 'is-active' : ''}">
          ${MONTH_NAMES[curDate.getMonth()]}
        </div>
      `;

      // Right Rail: 5 Future Months (+1 to +5)
      let rightHtml = '';
      for (let off = 1; off <= 5; off++) {
        const fd = new Date(now.getFullYear(), now.getMonth() + off, 1);
        rightHtml += `
          <div data-rail-off="${off}" onclick="selectRailMonth(${off})" class="cal-rail-chip py-1 rounded-md cursor-pointer ${state.calMonthOffset === off ? 'is-active' : ''}">
            ${MONTH_NAMES[fd.getMonth()]}
          </div>
        `;
      }
      document.getElementById('cal-right-rail').innerHTML = rightHtml;

      // Center: Fixed 6-row (42-cell) 2D Day Grid — zero height jump between months!
      const weekStart = db.settings.weekStart === 1 ? 1 : 0;
      const firstDay = (new Date(y, m, 1).getDay() - weekStart + 7) % 7;
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const daysInPrevMonth = new Date(y, m, 0).getDate();
      const todayMid = new Date(); todayMid.setHours(0, 0, 0, 0);

      let gridHtml = '';
      for (let p = firstDay - 1; p >= 0; p--) {
        gridHtml += `<div class="h-6 flex items-center justify-center text-[var(--muted-foreground)] opacity-25 pointer-events-none">${daysInPrevMonth - p}</div>`;
      }
      const selMid = state.composers[state.activeComposer].manualDateISO
        ? new Date(new Date(state.composers[state.activeComposer].manualDateISO).setHours(0, 0, 0, 0)).getTime()
        : null;
      for (let day = 1; day <= daysInMonth; day++) {
        const dt = new Date(y, m, day, 9, 0, 0, 0);
        const dtMid = new Date(y, m, day); dtMid.setHours(0, 0, 0, 0);
        const isToday = dtMid.getTime() === todayMid.getTime();
        const isSelected = selMid !== null && dtMid.getTime() === selMid;
        gridHtml += `<div data-cal-iso="${dt.toISOString()}" onclick="clickCalDay('${jsArg(dt.toISOString())}')" class="cal-cell h-6 flex items-center justify-center cursor-pointer ${isSelected ? 'is-selected' : (isToday ? 'is-today' : '')}">${day}</div>`;
      }
      const trailingCount = 42 - (firstDay + daysInMonth);
      for (let n = 1; n <= trailingCount; n++) {
        gridHtml += `<div class="h-6 flex items-center justify-center text-[var(--muted-foreground)] opacity-25 pointer-events-none">${n}</div>`;
      }
      document.getElementById('cal-2d-grid').innerHTML = gridHtml;
    }

    function selectRailMonth(off) {
      clearRailDwell();
      state.calMonthOffset = off;
      buildIdeaCCalendar();
    }

    function clickCalDay(iso) {
      if (state.isHoldingCal) return;
      const c = state.composers[state.activeComposer];
      c.manualDateISO = iso;
      c.manualHasTime = false;
      c.reminderTimes = [];
      document.getElementById('floating-cal-2d').classList.remove('is-open');
      updateComposerLive(state.activeComposer);
      openTimePopover(state.activeComposer);
    }

    function openCalClickMode() {
      closeAllFloatingPopovers();
      state.calMonthOffset = 0;
      buildIdeaCCalendar();
      document.getElementById('cal-2d-readout').textContent = 'Pick a date';
      const cal = document.getElementById('floating-cal-2d');
      const btn = document.getElementById(`${state.activeComposer}-date-btn`);
      positionFloatingEl(cal, btn, state.activeComposer === 'overlay', true);
      cal.classList.add('is-open');
    }

    function onDatePillDown(e, scope) {
      e.preventDefault();
      state.activeComposer = scope;
      state.isHoldingCal = false;
      state.hoveredCalISO = null;
      clearTimeout(state.holdTimer);
      clearRailDwell();

      const btn = document.getElementById(`${scope}-date-btn`);

      state.holdTimer = setTimeout(() => {
        state.isHoldingCal = true;
        closeAllFloatingPopovers();
        state.calMonthOffset = 0;
        buildIdeaCCalendar();
        document.getElementById('cal-2d-readout').textContent = 'Slide to pick';
        const cal = document.getElementById('floating-cal-2d');
        positionFloatingEl(cal, btn, scope === 'overlay', true);
        cal.classList.add('is-open');
      }, 190);

      const onMove = (ev) => {
        if (!state.isHoldingCal) return;
        const el = document.elementFromPoint(ev.clientX, ev.clientY);
        if (!el || !el.closest) return;

        // Sliding over Left (-1m) or Right (+5m) Month Rail requires 180ms dwell so accidental brush-overs never switch months!
        const rail = el.closest('.cal-rail-chip[data-rail-off]');
        if (rail) {
          const off = parseInt(rail.dataset.railOff, 10);
          if (off !== state.calMonthOffset) {
            if (state.railHoverTarget !== off) {
              clearRailDwell();
              state.railHoverTarget = off;
              rail.classList.add('is-pending');
              state.railHoverTimer = setTimeout(() => {
                state.calMonthOffset = off;
                state.railHoverTarget = null;
                state.railHoverTimer = null;
                buildIdeaCCalendar();
              }, 180);
            }
          } else {
            clearRailDwell();
          }
          return;
        }
        clearRailDwell();

        const cell = el.closest('.cal-cell[data-cal-iso]');
        document.querySelectorAll('.cal-cell.is-hovered').forEach(c => c.classList.remove('is-hovered'));
        if (cell) {
          cell.classList.add('is-hovered');
          state.hoveredCalISO = cell.dataset.calIso;
          const d = new Date(state.hoveredCalISO);
          document.getElementById('cal-2d-readout').textContent = d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        }
      };

      const onUp = () => {
        clearTimeout(state.holdTimer);
        clearRailDwell();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);

        if (state.isHoldingCal) {
          state.isHoldingCal = false;
          document.getElementById('floating-cal-2d').classList.remove('is-open');
          if (state.hoveredCalISO) {
            const c = state.composers[scope];
            c.manualDateISO = state.hoveredCalISO;
            c.manualHasTime = false;
            c.reminderTimes = [];
            updateComposerLive(scope);
            openTimePopover(scope);
          }
        } else {
          // Quick tap & release:
          // If a manual date/time is already selected, reset back to Now & re-detect NL dates in message.
          const c = state.composers[scope];
          if (c.manualDateISO) {
            c.manualDateISO = null;
            c.manualHasTime = false;
            c.reminderTimes = [];
            closeAllFloatingPopovers();
            updateComposerLive(scope);
            showToast('Reset to Now / auto-detect');
            return;
          }
          const pop = document.getElementById('floating-time-pop');
          if (pop.classList.contains('is-open')) {
            closeAllFloatingPopovers();
          } else {
            const rawText = (document.getElementById(`${scope}-input`)?.value || '');
            const parsed = parseEntry(rawText, c);
            c.manualDateISO = parsed.dateDetected ? parsed.timestamp : new Date().toISOString();
            c.manualHasTime = false;
            updateComposerLive(scope);
            openTimePopover(scope);
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }

