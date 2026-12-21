    // --- SEPARATE REPEAT POPOVER (SYMMETRICAL 3x2 GRID, ∞ NO END | AFTER [N] EVENTS) ---
    function openRepeatPopover(e, scope) {
      e.stopPropagation();
      const pop = document.getElementById('floating-repeat-pop');
      if (pop.classList.contains('is-open') && state.activeComposer === scope) {
        closeAllFloatingPopovers();
        return;
      }
      closeAllFloatingPopovers();
      state.activeComposer = scope;
      renderRepeatPopover();
      positionFloatingEl(pop, document.getElementById(`${scope}-repeat-btn`), scope === 'overlay');
      pop.classList.add('is-open');
    }

    function renderRepeatPopover() {
      const c = state.composers[state.activeComposer];
      const freq = c.repeat || 'none';
      document.getElementById('repeat-pop-hint').textContent = freq === 'none' ? '' : repeatSummary({ ...c, timestamp: c.manualDateISO || new Date().toISOString() });
      document.querySelectorAll('#repeat-freq-grid .rchip').forEach(b => {
        const act = b.dataset.rfreq === freq;
        b.style.background = act ? 'var(--ql-accent)' : 'var(--ql-accent-soft)';
        b.style.color = act ? 'var(--ql-accent-fg)' : 'var(--foreground)';
        b.style.borderColor = act ? 'var(--ql-accent)' : 'transparent';
      });

      const wdRow = document.getElementById('repeat-weekdays-row');
      wdRow.classList.toggle('hidden', freq !== 'weekly');
      if (freq === 'weekly') {
        document.getElementById('repeat-day-chips').innerHTML = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((lbl, idx) => {
          const act = (c.repeatDays || []).includes(idx);
          return `<button type="button" onclick="toggleRepeatDay(${idx})" class="tap-feel py-1 rounded-md font-medium" style="${act ? 'background: var(--ql-accent); color: var(--ql-accent-fg);' : 'background: var(--ql-accent-soft); color: var(--foreground);'}">${lbl}</button>`;
        }).join('');
      }

      const endRow = document.getElementById('repeat-end-row');
      endRow.classList.toggle('hidden', freq === 'none');
      const hasCount = !!(c.repeatCount && c.repeatCount > 0);
      const neverBtn = document.getElementById('repeat-end-never-btn');
      const afterBtn = document.getElementById('repeat-end-after-btn');
      const countInput = document.getElementById('repeat-end-count');

      neverBtn.style.background = !hasCount ? 'var(--ql-accent)' : 'transparent';
      neverBtn.style.color = !hasCount ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
      neverBtn.style.borderColor = 'transparent';

      afterBtn.style.background = hasCount ? 'var(--ql-accent)' : 'transparent';
      afterBtn.style.color = hasCount ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
      afterBtn.style.borderColor = 'transparent';

      if (document.activeElement !== countInput) {
        countInput.value = hasCount ? c.repeatCount : '';
      }
      countInput.style.borderColor = hasCount ? 'var(--ql-accent)' : 'var(--ql-accent-border)';
    }

    function setActiveRepeat(freq) {
      const c = state.composers[state.activeComposer];
      c.repeat = freq;
      c.repeatInterval = 1;
      c.repeatByDay = null;
      c.repeatMonthDays = [];
      c.repeatUntil = null;
      if (freq === 'weekly' && !c.repeatDays.length) {
        const base = c.manualDateISO ? new Date(c.manualDateISO) : new Date();
        c.repeatDays = [base.getDay()];
      }
      if (freq !== 'none' && !c.manualDateISO) {
        const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
        c.manualDateISO = d.toISOString();
      }
      if (freq === 'none') {
        c.repeatDays = [];
        c.repeatCount = null;
      }
      renderRepeatPopover();
      updateComposerLive(state.activeComposer);
    }

    function setRepeatEndMode(mode, skipFocus = false) {
      const c = state.composers[state.activeComposer];
      const input = document.getElementById('repeat-end-count');
      if (mode === 'never') {
        c.repeatCount = null;
        input.value = '';
        input.blur();
      } else {
        if (!c.repeatCount || c.repeatCount <= 0) {
          c.repeatCount = parseInt(input.value, 10) || 5;
          input.value = c.repeatCount;
        }
        if (!skipFocus) input.focus();
      }
      renderRepeatPopover();
      updateComposerLive(state.activeComposer);
    }

    function onRepeatCountFocus(el) {
      setRepeatEndMode('after', true);
      requestAnimationFrame(() => el.select());
    }

    function toggleRepeatDay(dayIdx) {
      const c = state.composers[state.activeComposer];
      if (c.repeatDays.includes(dayIdx)) c.repeatDays = c.repeatDays.filter(d => d !== dayIdx);
      else c.repeatDays = [...c.repeatDays, dayIdx].sort((a, b) => a - b);
      renderRepeatPopover();
      updateComposerLive(state.activeComposer);
    }

    function setActiveRepeatCount(val) {
      const n = parseInt(val, 10);
      state.composers[state.activeComposer].repeatCount = (n && n > 0) ? Math.min(365, n) : null;
      renderRepeatPopover();
      updateComposerLive(state.activeComposer);
    }

