    // --- WIDGET RESIZING ---
    function setWidgetSize(rows) {
      db.settings.widgetRows = Math.max(1, Math.min(4, rows));
      saveDB(); renderWidgetSize(); renderWidgetTimeline();
    }

    function renderWidgetSize() {
      const rows = db.settings.widgetRows || 3;
      const vp = document.getElementById('widget-list-viewport');
      const heights = { 1: '0px', 2: '84px', 3: '164px', 4: '244px' };
      vp.style.maxHeight = heights[rows];
      vp.style.opacity = rows === 1 ? '0' : '1';
      vp.style.overflowY = rows === 1 ? 'hidden' : 'auto';
      document.getElementById('widget-size-readout').textContent = `4×${rows}`;
      document.querySelectorAll('.wsize-btn').forEach(btn => {
        const active = parseInt(btn.dataset.wsize, 10) === rows;
        btn.style.background = active ? 'var(--ql-accent)' : 'transparent';
        btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
      });
    }

    function startWidgetResize(e) {
      e.preventDefault();
      const startY = e.clientY, startRows = db.settings.widgetRows || 3;
      const onMove = (ev) => {
        const next = Math.max(1, Math.min(4, startRows + Math.round((ev.clientY - startY) / 44)));
        if (next !== db.settings.widgetRows) setWidgetSize(next);
      };
      const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }

    // --- MORPHING MODE PILL ---
    const MODE_MENU_INFO = {
      auto: { label: 'Auto', hint: 'Sorted from what you write', color: 'var(--ql-accent)' },
      log: { label: 'Log', hint: 'Something that happened', color: 'var(--ql-col-log)' },
      notes: { label: 'Notes', hint: 'Longer thoughts, lists', color: 'var(--ql-col-notes)' },
      todo: { label: 'To-Do', hint: 'Something to do', color: 'var(--ql-col-todo)' }
    };
    // Builds the category menu: a colour dot, name, hint and a tick on the current one.
    function fillModeMenu(scope) {
      const menu = document.getElementById(`${scope}-mode-menu`);
      if (!menu) return;
      const cur = scope === 'widget' ? state.activeWidgetTab : (state.composers[scope] && state.composers[scope].mode);
      const pick = m => scope === 'widget' ? `selectWidgetMode('${m}')` : `setComposerMode('${scope}', '${m}')`;
      menu.classList.add('ql-mode-menu');
      menu.innerHTML = MODES.map(m => {
        const info = MODE_MENU_INFO[m];
        const on = m === cur;
        return `<button type="button" data-mode-opt="${m}" onclick="${pick(m)}" class="mode-opt ${on ? 'is-current' : ''}" aria-pressed="${on}">
          <span class="mode-opt-dot" style="background: ${info.color};"></span>
          <span class="mode-opt-text"><span class="mode-opt-label">${info.label}</span><span class="mode-opt-hint">${scope === 'widget' && m === 'auto' ? 'Show everything' : info.hint}</span></span>
          ${on ? '<svg class="mode-opt-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}
        </button>`;
      }).join('');
    }

    function closeModeMenus() {
      ['widget', 'overlay', 'inline', 'rowedit'].forEach(s => {
        const el = document.getElementById(`${s}-mode-menu`);
        if (el) {
          el.classList.remove('is-open');
          el.querySelectorAll('.is-mode-hover').forEach(b => b.classList.remove('is-mode-hover'));
        }
      });
    }

    function onModePillDown(e, scope) {
      e.preventDefault();
      state.modeHoldTriggered = false;
      clearTimeout(state.modeHoldTimer);
      let hoveredMode = null;
      const menu = document.getElementById(`${scope}-mode-menu`);

      const wasOpen = menu && menu.classList.contains('is-open');
      state.modeHoldTimer = setTimeout(() => {
        state.modeHoldTriggered = true;
        closeModeMenus();
        fillModeMenu(scope);
        menu.classList.add('is-open');
      }, 190);

      const onMove = (ev) => {
        if (!state.modeHoldTriggered) return;
        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        const opt = hit && hit.closest ? hit.closest(`#${scope}-mode-menu [data-mode-opt]`) : null;
        menu.querySelectorAll('.is-mode-hover').forEach(b => b.classList.remove('is-mode-hover'));
        if (opt) {
          opt.classList.add('is-mode-hover');
          hoveredMode = opt.dataset.modeOpt;
        } else {
          hoveredMode = null;
        }
      };

      const onUp = () => {
        clearTimeout(state.modeHoldTimer);
        state._ignoreOverlayBackdropUntil = Date.now() + 350;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        if (!state.modeHoldTriggered) {
          closeModeMenus();
          if (scope === 'widget') {
            selectWidgetMode(MODES[(MODES.indexOf(state.activeWidgetTab) + 1) % MODES.length]);
          } else if (!wasOpen) {
            // A tap opens the menu (a hold-and-slide picks straight away).
            fillModeMenu(scope);
            menu.classList.add('is-open');
            triggerHaptic('light');
          }
        } else {
          if (hoveredMode) {
            if (scope === 'widget') selectWidgetMode(hoveredMode);
            else setComposerMode(scope, hoveredMode);
          }
          closeModeMenus();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    function selectWidgetMode(mode) {
      closeModeMenus();
      state.activeWidgetTab = mode;
      const lbl = document.getElementById('widget-mode-label');
      lbl.textContent = MODE_LABELS[mode];
      const dot = document.getElementById('widget-mode-dot');
      if (dot) dot.style.background = entryTypeColor(mode);
      lbl.classList.remove('morph-pop'); void lbl.offsetWidth; lbl.classList.add('morph-pop');
      const prompts = { auto: 'Capture...', log: 'Log an event...', notes: 'Write a note...', todo: 'Add a to-do...' };
      document.getElementById('widget-bar-prompt').textContent = prompts[mode];
      renderWidgetTimeline();
    }

