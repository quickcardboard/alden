    // --- APP NAVIGATION ---
    function setMobilePane(pane) {
      const openingApp = pane === 'app' && state.mobilePane !== 'app';
      state.mobilePane = pane;
      renderPaneVisibility();
      if (openingApp) {
        const appPane = document.getElementById('pane-app');
        if (appPane) {
          appPane.classList.remove('app-opening');
          void appPane.offsetWidth;
          appPane.classList.add('app-opening');
        }
      }
      requestAnimationFrame(moveAppUnderline);
    }

    function renderPaneVisibility() {
      const isDesktop = window.innerWidth >= 768;
      document.getElementById('pane-home').classList.toggle('hidden', !isDesktop && state.mobilePane !== 'home');
      document.getElementById('pane-app').classList.toggle('hidden', !isDesktop && state.mobilePane !== 'app');
      const btnH = document.getElementById('mobile-view-home');
      const btnA = document.getElementById('mobile-view-app');
      btnH.style.background = state.mobilePane === 'home' ? 'var(--ql-accent)' : 'transparent';
      btnH.style.color = state.mobilePane === 'home' ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
      btnA.style.background = state.mobilePane === 'app' ? 'var(--ql-accent)' : 'transparent';
      btnA.style.color = state.mobilePane === 'app' ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
    }

    function moveAppUnderline() {
      const track = document.getElementById('app-tab-track');
      const bar = document.getElementById('app-tab-bar');
      const cog = document.getElementById('app-settings-cog-btn');
      const isSettings = state.appTab === 'export';
      if (cog) {
        cog.style.background = isSettings ? 'var(--ql-accent)' : 'var(--background)';
        cog.style.color = isSettings ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
        cog.style.borderColor = isSettings ? 'var(--ql-accent)' : 'var(--card-border)';
      }
      if (!track || !bar) return;
      const active = track.querySelector(`[data-atab="${state.appTab}"]`);
      if (!active) {
        track.querySelectorAll('button').forEach(b => { b.style.color = 'var(--muted-foreground)'; });
        bar.style.width = '0px';
        return;
      }
      track.querySelectorAll('button').forEach(b => {
        b.style.color = b === active ? 'var(--foreground)' : 'var(--muted-foreground)';
      });
      bar.style.width = `${active.offsetWidth}px`;
      bar.style.transform = `translateX(${active.offsetLeft}px)`;
    }

    function toggleSettingsView() {
      if (state.appTab === 'export') setAppTab(state.lastNonSettingsTab || 'timeline');
      else setAppTab('export');
    }

    function setAppTab(tab) {
      const prevIdx = TAB_ORDER.indexOf(state.appTab);
      const nextIdx = TAB_ORDER.indexOf(tab);
      const changed = tab !== state.appTab;
      state.prevAppTab = state.appTab;
      state.appTab = tab;
      if (tab !== 'export') state.lastNonSettingsTab = tab;

      const isRail = tab === 'timeline' || tab === 'log' || tab === 'notes';
      const isSettings = tab === 'export';
      const railEl = document.getElementById('app-view-rail');
      const todoEl = document.getElementById('app-view-todos');
      const expEl = document.getElementById('app-view-export');
      railEl.classList.toggle('hidden', !isRail);
      todoEl.classList.toggle('hidden', tab !== 'todos');
      expEl.classList.toggle('hidden', !isSettings);

      const gotoBtn = document.getElementById('app-goto-date-btn');
      if (gotoBtn) gotoBtn.classList.toggle('hidden', isSettings);

      if (changed) {
        const targetEl = isRail ? railEl : (tab === 'todos' ? todoEl : expEl);
        const animClass = nextIdx >= prevIdx ? 'tab-enter-right' : 'tab-enter-left';
        targetEl.classList.remove('tab-enter-right', 'tab-enter-left');
        void targetEl.offsetWidth;
        targetEl.classList.add(animClass);
      }

      const inlineOpen = document.getElementById('app-inline-composer')?.classList.contains('is-open');
      const newBtn = document.getElementById('app-new-btn');
      if (newBtn) newBtn.classList.toggle('hidden', isSettings || !!inlineOpen);
      if (isSettings) closeInlineComposer();
      moveAppUnderline();
      if (isRail) renderRailFeed();
      if (tab === 'todos') renderTodos();
      if (isSettings) renderExportStats();
    }

    function scrollToFuture() {
      const sc = document.getElementById('rail-scroll-container');
      if (sc) sc.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function scrollToToday() {
      state.activeDateFilter = null;
      state.jumpedDateKey = null;
      state.jumpedTopExtra = 0;
      state.jumpedBottomExtra = 0;
      state.timelineTopDays = 14;
      state.timelineBottomDays = 30;
      state._suppressExtendUntil = Date.now() + 400;
      renderRailFeed();
      renderTodos();
      requestAnimationFrame(() => {
        const sc = document.getElementById('rail-scroll-container');
        const anchor = document.getElementById('today-anchor');
        if (sc && anchor) scrollAnchorToTop(sc, anchor, true);
        else if (sc) sc.scrollTo({ top: 0, behavior: 'smooth' });
        const todayPill = document.getElementById('scroll-today-pill');
        if (todayPill) todayPill.classList.add('hidden');
      });
    }

    function onRailScroll() {
      const sc = document.getElementById('rail-scroll-container');
      const todayPill = document.getElementById('scroll-today-pill');
      if (!sc || !todayPill) return;
      if (state.activeDateFilter) {
        todayPill.classList.remove('hidden');
        return;
      }
      const anchor = document.getElementById('today-anchor');
      const targetTop = anchor ? getAnchorScrollTop(sc, anchor) : 0;
      const movedAway = Math.abs(sc.scrollTop - targetTop) > 40;
      todayPill.classList.toggle('hidden', !movedAway);
    }

    function scrollTodoToToday() {
      if (state.activeDateFilter || state.jumpedDateKey) {
        state.activeDateFilter = null;
        state.jumpedDateKey = null;
        state.jumpedTopExtra = 0;
        state.jumpedBottomExtra = 0;
        renderRailFeed();
        renderTodos();
      }
      requestAnimationFrame(() => {
        const sc = document.getElementById('todo-scroll-container');
        const anchor = document.getElementById('todo-today-anchor');
        if (sc && anchor) scrollAnchorToTop(sc, anchor, true);
        else if (sc) sc.scrollTo({ top: 0, behavior: 'smooth' });
        const todayPill = document.getElementById('todo-scroll-today-pill');
        if (todayPill) todayPill.classList.add('hidden');
      });
    }

    function onTodoScroll() {
      const sc = document.getElementById('todo-scroll-container');
      const todayPill = document.getElementById('todo-scroll-today-pill');
      if (!sc || !todayPill) return;
      if (state.activeDateFilter) {
        todayPill.classList.remove('hidden');
        return;
      }
      const anchor = document.getElementById('todo-today-anchor');
      const targetTop = anchor ? getAnchorScrollTop(sc, anchor) : 0;
      const movedAway = Math.abs(sc.scrollTop - targetTop) > 40;
      todayPill.classList.toggle('hidden', !movedAway);
    }

