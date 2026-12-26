    // The holidays and birthdays of each day drawn (see isBesideDate). A tap on them
    // opens them as rows, to change or remove.
    let railDayEvents = new Map();
    function toggleDayEvents(dayKey) {
      state.openDays = state.openDays || {};
      state.openDays[dayKey] = !state.openDays[dayKey];
      triggerHaptic('light');
      renderRailFeed();
    }
    function dayEventsHTML(dayKey) {
      const names = railDayEvents.get(dayKey);
      if (!names) return '';
      const text = names.join(' · ');
      return `<button type="button" onclick="toggleDayEvents('${jsArg(dayKey)}')" class="ql-day-events" aria-label="${escapeHTML(text)}. Show">${escapeHTML(text)}</button>`;
    }

    function renderRailFeed() {
      beginRowRender('rail');
      const q = (document.getElementById('timeline-search').value || '').toLowerCase().trim();
      const tlClear = document.getElementById('timeline-search-clear');
      if (tlClear) tlClear.classList.toggle('hidden', q.length === 0);
      const tab = state.appTab;
      const dateFilter = state.activeDateFilter;
      const jumpedKey = state.jumpedDateKey;
      const todayKey = toLocalDateKey(new Date());
      const filterByTab = (e) => tab === 'log' ? e.type === 'log' : tab === 'notes' ? e.type === 'notes' : true;
      const filterByTag = (e) => !state.hashtagFilter || e.text.toLowerCase().includes(state.hashtagFilter.toLowerCase());
      const filterByDate = (e) => !dateFilter || toLocalDateKey(e.timestamp) === dateFilter;

      const search = readSearch(document.getElementById('timeline-search').value, db.entries.filter(e => !e.archived && filterByTab(e) && filterByTag(e) && filterByDate(e)));

      // Active hashtag pill
      const tagPill = document.getElementById('active-hashtag-pill');
      if (state.hashtagFilter) {
        document.getElementById('active-hashtag-text').textContent = state.hashtagFilter;
        tagPill.classList.remove('hidden');
      } else {
        tagPill.classList.add('hidden');
      }

      // Active date pill
      const datePill = document.getElementById('active-date-pill');
      if (datePill) {
        if (dateFilter) {
          document.getElementById('active-date-text').textContent = `Viewing: ${formatDateKeyLabel(dateFilter)}`;
          datePill.classList.remove('hidden');
        } else {
          datePill.classList.add('hidden');
        }
      }

      const futures = db.entries
        .filter(e => e.isFuture && !e.archived && filterByTab(e) && filterByTag(e) && filterByDate(e))
        .filter(e => !search || search.test(e))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      railDayEvents = new Map();
      const beside = tab === 'notes' || dateFilter || q || state.hashtagFilter ? () => false : isBesideDate;
      const isTucked = e => beside(e) && !(state.openDays && state.openDays[toLocalDateKey(e.timestamp)]);
      db.entries.forEach(e => {
        if (!beside(e) || e.archived) return;
        const k = toLocalDateKey(e.timestamp);
        railDayEvents.set(k, [...(railDayEvents.get(k) || []), calendarTitle(e)]);
      });

      // Pinned non-dated active To-Dos (only on Timeline tab when unfiltered)
      let pinnedTodos = [];
      let totalUndatedCount = 0;
      const showPinned = tab === 'timeline' && !dateFilter && !q && !state.hashtagFilter;
      if (showPinned) {
        const allUndated = db.entries
          .filter(e => e.type === 'todo' && !e.isFuture && !e.archived && e.isDated === false)
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        totalUndatedCount = allUndated.length;
        const limit = Math.max(0, db.settings.timelineUndatedCount ?? 3);
        pinnedTodos = allUndated.slice(0, limit);
      }
      const pinnedIds = new Set(pinnedTodos.map(e => e.id));

      const rollOverdue = db.settings.autoRollMissedTodos !== false && tab === 'timeline' && !dateFilter;
      const rolledMissed = rollOverdue
        ? db.entries
            .filter(e => isOverdueTodo(e) && filterByTag(e) && (!search || search.test(e)))
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        : [];
      const rolledIds = new Set(rolledMissed.map(e => e.id));

      const past = db.entries
        .filter(e => !e.isFuture && !e.archived && !isTucked(e) && !pinnedIds.has(e.id) && !rolledIds.has(e.id) && filterByTab(e) && filterByTag(e) && filterByDate(e))
        .filter(e => !search || search.test(e))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

      showSearchRead('timeline', search, futures.length + rolledMissed.length + past.length);

      const el = document.getElementById('timeline-list');
      if (!futures.length && !rolledMissed.length && !pinnedTodos.length && !past.length && !jumpedKey) {
        if (dateFilter) {
          const lbl = formatDateKeyLabel(dateFilter);
          el.innerHTML = renderDateDividerHTML(dateFilter, lbl, dateFilter === todayKey, true);
        } else {
          el.innerHTML = `<div class="py-8 text-center text-xs text-[var(--muted-foreground)]">${q ? `Nothing matches “${escapeHTML(q)}”.` : 'Your timeline is clear — tap + to capture.'}</div>`;
        }
        return;
      }

      const isFiltered = !!(q || state.hashtagFilter || dateFilter);
      let html = '';

      let hasRenderedFutures = false;
      if (!isFiltered) {
        const futLimit = Math.max(0, Math.min(20, db.settings.timelineFutureCount ?? 10));
        let visibleFutures = futLimit > 0 ? futures.slice(-futLimit) : [];
        if (jumpedKey && jumpedKey > todayKey) {
          const visIds = new Set(visibleFutures.map(e => e.id));
          const extraJumped = futures.filter(e => toLocalDateKey(e.timestamp) === jumpedKey && !visIds.has(e.id));
          if (extraJumped.length) {
            visibleFutures = visibleFutures.concat(extraJumped).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
          }
        }

        const futureByDay = new Map();
        for (const e of visibleFutures) {
          const k = toLocalDateKey(e.timestamp), tucked = isTucked(e);
          if (tucked && k === todayKey) continue; // stands beside TODAY
          if (!futureByDay.has(k)) futureByDay.set(k, []);
          if (!tucked) futureByDay.get(k).push(e);
        }
        const pastByDay = new Map();
        for (const e of past) {
          const k = toLocalDateKey(e.timestamp);
          if (!pastByDay.has(k)) pastByDay.set(k, []);
          pastByDay.get(k).push(e);
        }

        const futureDaySet = new Set(futureByDay.keys());
        if (jumpedKey && jumpedKey > todayKey) futureDaySet.add(jumpedKey);

        const pastDaySet = new Set();
        for (const k of pastByDay.keys()) {
          if (k !== todayKey) pastDaySet.add(k);
        }
        if (jumpedKey && jumpedKey < todayKey) pastDaySet.add(jumpedKey);

        const futureDayKeys = Array.from(futureDaySet).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
        const pastDayKeys = Array.from(pastDaySet).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
        hasRenderedFutures = futureDayKeys.length > 0;

        if (futureDayKeys.length) {
          html += `<div class="future-zone py-1 mb-1">`;
          for (const dayKey of futureDayKeys) {
            const dayEntries = futureByDay.get(dayKey) || [];
            html += renderDateDividerHTML(dayKey, dayKey === todayKey ? 'Later today' : formatDateKeyLabel(dayKey), false, dayKey === jumpedKey, { isEmpty: !dayEntries.length, noEvents: dayKey === todayKey });
            dayEntries.forEach((e, i) => {
              html += renderRailRow(e, i, dayEntries.length, {
                isFuture: true,
                connectTop: i > 0,
                connectBottom: i < dayEntries.length - 1
              });
            });
          }
          html += `</div>`;
        }

        html += renderDateDividerHTML(todayKey, 'TODAY', true, jumpedKey === todayKey);

        if (rolledMissed.length) {
          html += `<div data-overdue-rolled="1" class="mb-1.5 pb-1.5 border-b" style="border-color: var(--ql-overdue-border);">`;
          html += `<div class="px-1.5 pt-1 pb-0.5 text-[11px] font-medium" style="color: var(--ql-overdue);">Overdue · ${rolledMissed.length}</div>`;
          html += rolledMissed.map((e, i) =>
            renderRailRow(e, i, rolledMissed.length, { isFuture: false, connectTop: false, connectBottom: false })
          ).join('');
          html += `</div>`;
        }

        if (pinnedTodos.length) {
          html += `<div class="mb-1.5 pb-1.5 border-b border-[var(--card-border)]">`;
          html += `
            <div class="flex items-center justify-between px-1.5 pt-1 pb-0.5 text-[11px] font-medium">
              <span style="color: var(--ql-col-todo);">To-Do · showing ${pinnedTodos.length} of ${totalUndatedCount}</span>
              ${totalUndatedCount > pinnedTodos.length ? `<button type="button" onclick="setAppTab('todos')" class="hover:underline" style="color: var(--ql-accent);">See all →</button>` : ''}
            </div>
          `;
          html += pinnedTodos.map((e, i) =>
            renderRailRow(e, i, pinnedTodos.length, { isFuture: false, connectTop: false, connectBottom: false })
          ).join('');
          html += `</div>`;
        }

        const todayEntries = pastByDay.get(todayKey) || [];
        todayEntries.forEach((e, i) => {
          html += renderRailRow(e, i, todayEntries.length, {
            isFuture: false,
            connectTop: i > 0,
            connectBottom: i < todayEntries.length - 1
          });
        });

        // Only the most recent past days are drawn; older ones are appended
        // by loadMoreRailDays() as the user scrolls towards them.
        const shownDays = railInitialDayCount(pastDayKeys, pastByDay, jumpedKey);
        for (const dayKey of pastDayKeys.slice(0, shownDays)) {
          html += renderRailDayHTML(dayKey, pastByDay.get(dayKey) || [], jumpedKey);
        }
        state.railShownDays = shownDays;
        state.railMore = shownDays < pastDayKeys.length
          ? { keys: pastDayKeys.slice(shownDays), byDay: pastByDay, jumpedKey }
          : null;
        if (state.railMore) {
          // overflow-anchor: none stops the browser pinning the marker in view while
          // days are inserted above it, which would trigger load after load.
          html += `<div id="rail-load-more" class="py-4 text-center text-[11px] text-[var(--muted-foreground)]" style="overflow-anchor: none;">Loading earlier days…</div>`;
        }

        html += `<div class="h-[90vh] pointer-events-none" aria-hidden="true" style="overflow-anchor: none;"></div>`;
      } else {
        const hasFutureJumped = jumpedKey && jumpedKey > todayKey;
        let jumpedFutureInserted = false;
        const futureDayKeys = new Set(futures.map(e => toLocalDateKey(e.timestamp)));

        if (futures.length || hasFutureJumped) {
          html += `<div class="future-zone py-1 mb-1">`;
          let lastFutDayKey = null;
          futures.forEach((e, i) => {
            const dayKey = toLocalDateKey(e.timestamp);
            if (hasFutureJumped && !jumpedFutureInserted && !futureDayKeys.has(jumpedKey) && dayKey < jumpedKey) {
              html += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true);
              jumpedFutureInserted = true;
            }
            if (dayKey !== lastFutDayKey) {
              lastFutDayKey = dayKey;
              html += renderDateDividerHTML(dayKey, formatDateKeyLabel(dayKey), false, dayKey === jumpedKey);
            }
            const nextDifferentDay = i < futures.length - 1 && toLocalDateKey(futures[i + 1].timestamp) !== dayKey;
            const prevDifferentDay = i === 0 || toLocalDateKey(futures[i - 1].timestamp) !== dayKey;
            html += renderRailRow(e, i, futures.length, {
              isFuture: true,
              connectTop: !prevDifferentDay,
              connectBottom: i < futures.length - 1 && !nextDifferentDay
            });
          });
          if (hasFutureJumped && !jumpedFutureInserted && !futureDayKeys.has(jumpedKey)) {
            html += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true);
          }
          html += `</div>`;
        }

        const todayIn = !q || rolledMissed.length || past.some(e => toLocalDateKey(e.timestamp) >= todayKey);
        if (todayIn) html += renderDateDividerHTML(todayKey, 'TODAY', true, jumpedKey === todayKey);

        if (rolledMissed.length) {
          html += `<div data-overdue-rolled="1" class="mb-1.5 pb-1.5 border-b" style="border-color: var(--ql-overdue-border);">`;
          html += `<div class="px-1.5 pt-1 pb-0.5 text-[11px] font-medium" style="color: var(--ql-overdue);">Overdue · ${rolledMissed.length}</div>`;
          html += rolledMissed.map((e, i) =>
            renderRailRow(e, i, rolledMissed.length, { isFuture: false, connectTop: false, connectBottom: false })
          ).join('');
          html += `</div>`;
        }

        if (pinnedTodos.length) {
          html += `<div class="mb-1.5 pb-1.5 border-b border-[var(--card-border)]">`;
          html += `
            <div class="flex items-center justify-between px-1.5 pt-1 pb-0.5 text-[11px] font-medium">
              <span style="color: var(--ql-col-todo);">To-Do · showing ${pinnedTodos.length} of ${totalUndatedCount}</span>
              ${totalUndatedCount > pinnedTodos.length ? `<button type="button" onclick="setAppTab('todos')" class="hover:underline" style="color: var(--ql-accent);">See all →</button>` : ''}
            </div>
          `;
          html += pinnedTodos.map((e, i) =>
            renderRailRow(e, i, pinnedTodos.length, { isFuture: false, connectTop: false, connectBottom: false })
          ).join('');
          html += `</div>`;
        }

        const hasPastJumped = jumpedKey && jumpedKey < todayKey;
        let jumpedPastInserted = false;
        const pastDayKeys = new Set(past.map(e => toLocalDateKey(e.timestamp)));

        if (past.length) {
          let lastDayKey = todayKey;
          past.forEach((e, i) => {
            const dayKey = toLocalDateKey(e.timestamp);
            if (hasPastJumped && !jumpedPastInserted && !pastDayKeys.has(jumpedKey) && dayKey < jumpedKey) {
              html += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true);
              jumpedPastInserted = true;
            }
            if (dayKey !== lastDayKey) {
              lastDayKey = dayKey;
              html += renderDateDividerHTML(dayKey, formatDateKeyLabel(dayKey), false, dayKey === jumpedKey);
            }
            const nextDifferentDay = i < past.length - 1 && toLocalDateKey(past[i + 1].timestamp) !== dayKey;
            const prevDifferentDay = i === 0 || toLocalDateKey(past[i - 1].timestamp) !== dayKey;
            html += renderRailRow(e, i, past.length, {
              isFuture: false,
              connectTop: !prevDifferentDay,
              connectBottom: i < past.length - 1 && !nextDifferentDay
            });
          });
        }
        if (hasPastJumped && !jumpedPastInserted && !pastDayKeys.has(jumpedKey)) {
          html += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true);
        }
      }

      el.innerHTML = html;

      // Wire up swipe gestures on rendered rows
      el.querySelectorAll('[data-swipe-id]').forEach(row => {
        attachSwipe(row, row.dataset.swipeId, row.dataset.swipeTodo === '1');
      });

      if (!state.initialScrollDone && !isFiltered && hasRenderedFutures) {
        state.initialScrollDone = true;
        requestAnimationFrame(() => {
          const sc = document.getElementById('rail-scroll-container');
          const anchor = document.getElementById('today-anchor');
          if (sc && anchor) scrollAnchorToTop(sc, anchor, false);
          onRailScroll();
        });
      } else {
        requestAnimationFrame(onRailScroll);
      }
    }

    // --- Timeline window -------------------------------------------------
    // How many past days to draw: at least the last 21 days and at least 60
    // entries, every day the user already loaded, and the day Go to date
    // jumped to (plus a week beyond it).
    const RAIL_MIN_DAYS_BACK = 21;
    const RAIL_MIN_ROWS = 60;
    const RAIL_CHUNK_DAYS = 30;
    function railInitialDayCount(keys, byDay, jumpedKey) {
      const cutoff = toLocalDateKey(new Date(Date.now() - RAIL_MIN_DAYS_BACK * 864e5));
      let n = 0;
      let rows = 0;
      while (n < keys.length && (keys[n] >= cutoff || rows < RAIL_MIN_ROWS)) {
        rows += (byDay.get(keys[n]) || []).length;
        n++;
      }
      n = Math.max(n, Math.min(keys.length, state.railShownDays || 0));
      if (jumpedKey) {
        const j = keys.indexOf(jumpedKey);
        if (j >= 0) n = Math.max(n, Math.min(keys.length, j + 8));
      }
      return n;
    }

    function renderRailDayHTML(dayKey, dayEntries, jumpedKey) {
      let html = renderDateDividerHTML(dayKey, formatDateKeyLabel(dayKey), false, dayKey === jumpedKey, { isEmpty: !dayEntries.length });
      dayEntries.forEach((e, i) => {
        html += renderRailRow(e, i, dayEntries.length, {
          isFuture: false,
          connectTop: i > 0,
          connectBottom: i < dayEntries.length - 1
        });
      });
      return html;
    }

    // Appends the next chunk of older days above the bottom marker.
    function loadMoreRailDays() {
      const more = state.railMore;
      const marker = document.getElementById('rail-load-more');
      if (!more || !marker) return false;
      const chunk = more.keys.slice(0, RAIL_CHUNK_DAYS);
      rowRenderPane = 'rail';
      const tpl = document.createElement('template');
      tpl.innerHTML = chunk.map(k => renderRailDayHTML(k, more.byDay.get(k) || [], more.jumpedKey)).join('');
      const rows = Array.from(tpl.content.querySelectorAll('[data-swipe-id]'));
      marker.before(tpl.content);
      rows.forEach(row => attachSwipe(row, row.dataset.swipeId, row.dataset.swipeTodo === '1'));
      more.keys = more.keys.slice(chunk.length);
      state.railShownDays = (state.railShownDays || 0) + chunk.length;
      if (!more.keys.length) {
        state.railMore = null;
        marker.remove();
      }
      return true;
    }

    // Called from onRailScroll(): load more when the marker is within ~1.5 screens.
    function maybeLoadMoreRailDays(sc) {
      const marker = document.getElementById('rail-load-more');
      if (!marker || !state.railMore || !sc) return;
      const reach = sc.getBoundingClientRect().bottom + sc.clientHeight * 1.5;
      if (marker.getBoundingClientRect().top < reach) loadMoreRailDays();
    }

    // The "To-Do N" count on the tab, kept current while the list itself is hidden.
    // Counts exactly what renderTodos() counts.
    function updateTodoTabCount() {
      const dateFilter = state.activeDateFilter;
      const q = ((document.getElementById('todo-search') && document.getElementById('todo-search').value) || '').toLowerCase().trim();
      const search = readSearch(q, db.entries.filter(e => e.type === 'todo'));
      const n = db.entries.filter(e => e.type === 'todo' && !e.isFuture && !e.archived
        && (!dateFilter || toLocalDateKey(e.timestamp) === dateFilter)
        && (!search || search.test(e))).length;
      const el = document.getElementById('tab-todo-count');
      if (el) el.textContent = n ? `${n}` : '';
    }

    function renderTodos() {
      beginRowRender('todos');
      const dateFilter = state.activeDateFilter;
      const todayKey = toLocalDateKey(new Date());
      const q = ((document.getElementById('todo-search') && document.getElementById('todo-search').value) || '').toLowerCase().trim();
      const tdClear = document.getElementById('todo-search-clear');
      if (tdClear) tdClear.classList.toggle('hidden', q.length === 0);
      const filterByDate = (e, useCompleted = false) => !dateFilter || toLocalDateKey(useCompleted ? (e.completedAt || e.timestamp) : e.timestamp) === dateFilter;
      const search = readSearch(q && document.getElementById('todo-search').value, db.entries.filter(e => e.type === 'todo' && filterByDate(e, e.archived)));
      const filterByQ = (e) => !search || search.test(e);

      const todoDatePill = document.getElementById('todo-date-pill');
      if (todoDatePill) {
        if (dateFilter) {
          document.getElementById('todo-date-text').textContent = `Viewing: ${formatDateKeyLabel(dateFilter)}`;
          todoDatePill.classList.remove('hidden');
        } else {
          todoDatePill.classList.add('hidden');
        }
      }

      const allFuture = db.entries
        .filter(e => e.type === 'todo' && e.isFuture && !e.archived && filterByDate(e) && filterByQ(e))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      // The nearest ones only, as many as the timeline shows (same setting); a
      // search, a date filter or "Show all" lifts the limit.
      const futLimit = Math.max(0, Math.min(20, db.settings.timelineFutureCount ?? 10));
      const limitFuture = !q && !dateFilter && !state.todoShowAllFuture;
      const futureTodos = !limitFuture ? allFuture : allFuture.filter((e, i) =>
        i >= allFuture.length - futLimit || toLocalDateKey(e.timestamp) === state.jumpedDateKey);
      const moreFuture = !q && !dateFilter && allFuture.length > futLimit
        ? `<button type="button" onclick="toggleTodoFuture()" class="tap-feel ql-more-future">${state.todoShowAllFuture ? 'Show fewer' : `Show all ${allFuture.length} upcoming`}</button>` : '';
      const allActive = db.entries
        .filter(e => e.type === 'todo' && !e.isFuture && !e.archived && filterByDate(e) && filterByQ(e));
      const rollOverdue = db.settings.autoRollMissedTodos !== false && !dateFilter;
      const overdueTodos = rollOverdue
        ? allActive.filter(e => isOverdueTodo(e)).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        : [];
      const overdueIds = new Set(overdueTodos.map(e => e.id));
      const undatedTodos = allActive
        .filter(e => !overdueIds.has(e.id) && e.isDated === false)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      const undatedIds = new Set(undatedTodos.map(e => e.id));
      const datedTodos = allActive
        .filter(e => !overdueIds.has(e.id) && !undatedIds.has(e.id))
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      const finished = db.entries
        .filter(e => e.type === 'todo' && e.archived && filterByDate(e, true) && filterByQ(e))
        .sort((a, b) => new Date(b.completedAt || b.timestamp) - new Date(a.completedAt || a.timestamp));
      showSearchRead('todo', search, allFuture.length + allActive.length + finished.length);
      const done = finished.filter(e => !e.hiddenFromTodoArchive);
      const archived = finished.filter(e => e.hiddenFromTodoArchive);

      document.getElementById('tab-todo-count').textContent = allActive.length ? `${allActive.length}` : '';
      document.getElementById('archive-count').textContent = done.length;
      const autoLogEl = document.getElementById('setting-autolog-todo');
      if (autoLogEl) autoLogEl.checked = !!db.settings.autoLogTodo;

      const jumpedKey = state.jumpedDateKey;
      const futDaySet = new Set(futureTodos.map(f => toLocalDateKey(f.timestamp)));
      const hasFutJump = jumpedKey && jumpedKey > todayKey;
      const futEl = document.getElementById('app-todo-future');
      if (futureTodos.length || hasFutJump) {
        let fHtml = `<div class="future-zone py-1 mb-1">`;
        let lastFutDay = null;
        let jumpedFutInserted = false;
        futureTodos.forEach((f, i) => {
          const dayKey = toLocalDateKey(f.timestamp);
          if (hasFutJump && !jumpedFutInserted && !futDaySet.has(jumpedKey) && dayKey < jumpedKey) {
            fHtml += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true, { idPrefix: 'todo-day-anchor-', isEmpty: true });
            jumpedFutInserted = true;
          }
          if (dayKey !== lastFutDay) {
            lastFutDay = dayKey;
            fHtml += renderDateDividerHTML(dayKey, formatDateKeyLabel(dayKey), false, dayKey === jumpedKey, { idPrefix: 'todo-day-anchor-' });
          }
          const nextDiff = i < futureTodos.length - 1 && toLocalDateKey(futureTodos[i + 1].timestamp) !== dayKey;
          const prevDiff = i === 0 || toLocalDateKey(futureTodos[i - 1].timestamp) !== dayKey;
          fHtml += renderRailRow(f, i, futureTodos.length, {
            isFuture: true,
            connectTop: !prevDiff,
            connectBottom: i < futureTodos.length - 1 && !nextDiff
          });
        });
        if (hasFutJump && !jumpedFutInserted && !futDaySet.has(jumpedKey)) {
          fHtml += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true, { idPrefix: 'todo-day-anchor-', isEmpty: true });
        }
        fHtml += `</div>`;
        futEl.innerHTML = moreFuture + fHtml;
      } else {
        futEl.innerHTML = moreFuture;
      }
      futEl.querySelectorAll('[data-swipe-id]').forEach(row => attachSwipe(row, row.dataset.swipeId, true));

      const actEl = document.getElementById('app-todo-active');
      let aHtml = `<div id="todo-today-anchor">${renderDateDividerHTML(todayKey, 'TODAY', true, jumpedKey === todayKey, { idPrefix: 'todo-day-anchor-' }).replace('id="todo-today-anchor"', '')}</div>`;
      if (overdueTodos.length) {
        aHtml += `<div data-overdue-rolled="1" class="mb-1.5 pb-1.5 border-b" style="border-color: var(--ql-overdue-border);">`;
        aHtml += `<div class="px-1 pt-1 pb-0.5 text-[11px] font-medium" style="color: var(--ql-overdue);">Overdue · ${overdueTodos.length}</div>`;
        aHtml += overdueTodos.map((t, i) =>
          renderRailRow(t, i, overdueTodos.length, { isFuture: false, connectTop: false, connectBottom: false })
        ).join('');
        aHtml += `</div>`;
      }
      if (undatedTodos.length) {
        aHtml += `<div class="mb-1.5 pb-1.5 border-b border-[var(--card-border)]">`;
        aHtml += undatedTodos.map((t, i) =>
          renderRailRow(t, i, undatedTodos.length, { isFuture: false, connectTop: false, connectBottom: false })
        ).join('');
        aHtml += `</div>`;
      }
      const hasPastJump = jumpedKey && jumpedKey < todayKey;
      const datedDaySet = new Set(datedTodos.map(t => toLocalDateKey(t.timestamp)));
      let jumpedPastInserted = false;
      if (datedTodos.length) {
        let lastDayKey = todayKey;
        datedTodos.forEach((t, i) => {
          const dayKey = toLocalDateKey(t.timestamp);
          if (hasPastJump && !jumpedPastInserted && !datedDaySet.has(jumpedKey) && dayKey < jumpedKey) {
            aHtml += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true, { idPrefix: 'todo-day-anchor-', isEmpty: true });
            jumpedPastInserted = true;
          }
          if (dayKey !== lastDayKey) {
            lastDayKey = dayKey;
            aHtml += renderDateDividerHTML(dayKey, formatDateKeyLabel(dayKey), false, dayKey === jumpedKey, { idPrefix: 'todo-day-anchor-' });
          }
          const nextDiff = i < datedTodos.length - 1 && toLocalDateKey(datedTodos[i + 1].timestamp) !== dayKey;
          const prevDiff = i === 0 || toLocalDateKey(datedTodos[i - 1].timestamp) !== dayKey;
          aHtml += renderRailRow(t, i, datedTodos.length, {
            isFuture: false,
            connectTop: !prevDiff,
            connectBottom: i < datedTodos.length - 1 && !nextDiff
          });
        });
      }
      if (hasPastJump && !jumpedPastInserted && !datedDaySet.has(jumpedKey)) {
        aHtml += renderDateDividerHTML(jumpedKey, formatDateKeyLabel(jumpedKey), false, true, { idPrefix: 'todo-day-anchor-', isEmpty: true });
      }
      if (!allActive.length) {
        aHtml += dateFilter
          ? `<div class="py-5 text-center space-y-2 text-xs text-[var(--muted-foreground)]"><div>No to-dos on <strong>${escapeHTML(formatDateKeyLabel(dateFilter))}</strong>.</div><button type="button" onclick="openInlineForDate('${jsArg(dateFilter)}')" class="tap-feel px-3 py-1 ql-pill-radius font-medium" style="background: var(--ql-accent); color: var(--ql-accent-fg);">+ Add to-do for ${escapeHTML(formatDateKeyLabel(dateFilter))}</button></div>`
          : `<div class="py-4 text-center text-xs text-[var(--muted-foreground)]">${q ? 'No open to-dos match.' : 'No active to-dos — tap + to add one.'}</div>`;
      }
      actEl.innerHTML = aHtml;
      actEl.querySelectorAll('[data-swipe-id]').forEach(row => attachSwipe(row, row.dataset.swipeId, true));

      const doneRow = t => `
        <div data-done-id="${escapeHTML(t.id)}" class="ql-done-row">
          <button type="button" onclick="uncompleteTodoAnimated('${jsArg(t.id)}')" title="Not done yet: put back on the list" aria-label="Mark as not done" class="tap-feel ql-done-tick"><span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.8 8.4l2.8 2.8 5.6-6.2"/></svg></span></button>
          <span class="ql-done-text">${escapeHTML(t.text)}</span>
          <span class="font-mono shrink-0 text-[10px] text-[var(--muted-foreground)]">${escapeHTML(formatShortMonthDay(t.completedAt || t.timestamp))}</span>
        </div>
      `;
      const MAX_DONE_ROWS = 60;
      const capped = list => list.slice(0, MAX_DONE_ROWS).map(doneRow).join('')
        + (list.length > MAX_DONE_ROWS ? `<div class="px-1 py-1.5 text-[11px] text-[var(--muted-foreground)]">and ${list.length - MAX_DONE_ROWS} older · search to find them</div>` : '');
      document.getElementById('todo-done-section').classList.toggle('hidden', !done.length);
      const doneEl = document.getElementById('app-todo-archived');
      doneEl.innerHTML = capped(done);
      doneEl.querySelectorAll('[data-done-id]').forEach(row => attachSwipe(row, row.dataset.doneId, false, { done: true }));

      // Archived: one quiet line, opened by a tap (or by a search that finds some).
      const showArchive = !!state.todoShowArchive || !!q;
      document.getElementById('todo-archive-section').classList.toggle('hidden', !archived.length);
      const archToggle = document.getElementById('todo-archive-toggle');
      archToggle.textContent = `Archived · ${archived.length} ${showArchive ? '▴' : '▾'}`;
      archToggle.setAttribute('aria-expanded', String(showArchive));
      document.getElementById('todo-archive-list').innerHTML = showArchive ? capped(archived) : '';

      if (!state.todoInitialScrollDone && futureTodos.length && state.appTab === 'todos') {
        state.todoInitialScrollDone = true;
        requestAnimationFrame(() => {
          const sc = document.getElementById('todo-scroll-container');
          const anchor = document.getElementById('todo-today-anchor');
          if (sc && anchor) scrollAnchorToTop(sc, anchor, false);
          onTodoScroll();
        });
      } else {
        requestAnimationFrame(onTodoScroll);
      }
    }

    // Redraws what is on screen. Hidden views are redrawn when they are
    // opened: setAppTab() renders the To-Do list and Settings, and the
    // simulated home-screen widget only exists in the desktop preview.
    function renderAll() {
      if (!isNativeApp()) {
        renderWidgetSize();
        renderWidgetTimeline();
      }
      renderRailFeed();
      if (state.appTab === 'todos') renderTodos();
      else updateTodoTabCount();
      if (state.appTab === 'export') renderExportStats();
      requestAnimationFrame(moveAppUnderline);
      setTimeout(() => { state.lastAddedId = null; }, 60);
    }

    // Outside click & keyboard shortcuts
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('[id$="-mode-pill"]') && !e.target.closest('[id$="-mode-menu"]')) {
        closeModeMenus();
      }
      if (!e.target.closest('#goto-year-btn') && !e.target.closest('#goto-year-drum-pop')) {
        closeYearDrumPop();
      }
      if (!e.target.closest('[id$="-date-btn"]') && !e.target.closest('#when-sheet') && !e.target.closest('#setting-morning-time-btn, [id^="setting-hour-"], .ql-settings-drum')) {
        closeAllFloatingPopovers();
      }
    });

    // Tapping outside an open composer saves it (if there is anything to save)
    // and closes it; that tap does nothing else. Parts that belong to the
    // editing (the When sheet, menus, dialogs, toasts) don't count as outside.
    const EDITOR_KEEP = '#when-sheet, [id$="-mode-menu"], [id$="-mode-pill"], #photo-lightbox, #photo-markup-modal, #notes-fullscreen-modal, #ql-toast-host, .ql-toast, #story-modal, [id$="-voice-pill"], #capture-overlay, #autotag-rules-modal, #goto-date-modal';
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest || !e.isTrusted) return;
      // Done in the When sheet acts on finger-up and removes the sheet, so the
      // browser's own click lands on what was behind it. It is not a new tap.
      if (whenGhostClick && Date.now() - whenTapFiredAt < 400) {
        whenGhostClick = false;
        if (!t.closest('#when-sheet')) { e.stopPropagation(); e.preventDefault(); return; }
      }
      if (fabHeld && t.closest('#app-new-btn')) return; // lifting the finger after holding + to speak
      if (!t.isConnected || t.closest(EDITOR_KEEP)) return;
      let left = false;
      if (state.editingEntryId && !t.closest('[data-rowedit-box]')) left = (leaveEditor('rowedit'), true);
      const box = document.getElementById('app-inline-composer');
      if (box && box.classList.contains('is-open') && !t.closest('#app-inline-composer')) left = (leaveEditor('inline'), true);
      if (left) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (document.getElementById('notes-fullscreen-modal').classList.contains('is-open')) { closeFullscreenNoteEditor(); return; }
        if (state.editingEntryId) { cancelInlineEdit(); return; }
        if (isStoryOpen()) { storyBack(); return; }
        closeYearDrumPop();
        closeAllFloatingPopovers();
        closeGotoDateModal();
        closePhotoLightbox();
        closeOverlay();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (document.getElementById('notes-fullscreen-modal').classList.contains('is-open')) saveFullscreenNote();
        else if (document.getElementById('capture-overlay').classList.contains('is-open')) saveComposerEntry('overlay');
        else if (document.getElementById('app-inline-composer').classList.contains('is-open')) saveComposerEntry('inline');
      }
    });

    // The keyboard opening or closing resizes the window on some phones; only a
    // change of width (rotation, split screen) should close the popovers.
    let lastWindowWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      renderPaneVisibility();
      moveAppUnderline();
      if (window.innerWidth !== lastWindowWidth) {
        lastWindowWidth = window.innerWidth;
        closeAllFloatingPopovers();
      }
    });

    // Keyboard shown or hidden: the visual viewport changed, or Android
    // reported new insets (alden-insets, from MainActivity / QuickCaptureActivity).
    function onKeyboardChange() {
      const kbdH = window.visualViewport ? Math.max(0, window.innerHeight - window.visualViewport.height) : 0;
      // On Android the native side owns --alden-kb-bottom (MainActivity /
      // QuickCaptureActivity); writing it here too made the two fight.
      if (!isNativeApp()) document.documentElement.style.setProperty('--alden-kb-bottom', kbdH > 80 ? `${Math.round(kbdH)}px` : '0px');
      const modal = document.getElementById('notes-fullscreen-modal');
      if (modal && modal.classList.contains('is-open')) {
        const spacer = document.getElementById('notes-fs-kbd-spacer');
        if (spacer && kbdH > 80) spacer.style.height = `${kbdH}px`;
        return;
      }
      const activeTarget = document.getElementById('rowedit-input')
        || (document.getElementById('capture-overlay')?.classList.contains('is-open') ? document.getElementById('overlay-input') : null)
        || (document.getElementById('app-inline-composer')?.classList.contains('is-open') ? document.getElementById('inline-input') : null);
      ensureEditBoxVisible(activeTarget);
    }
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onKeyboardChange);
    window.addEventListener('alden-insets', () => { if (typeof syncSheetViewport === 'function') syncSheetViewport(); onKeyboardChange(); });
    // The keyboard slides in over ~300 ms and Android reports its height late or
    // in steps, so one check on focus is not enough: check again as it settles.
    let kbSettleTimers = [];
    document.addEventListener('focusin', (ev) => {
      const t = ev.target;
      if (!t || !t.closest || !t.closest('[data-rowedit-box], #overlay-sheet, #app-inline-composer')) return;
      kbSettleTimers.forEach(clearTimeout);
      kbSettleTimers = [120, 360, 700, 1200].map(ms => setTimeout(() => ensureEditBoxVisible(t), ms));
    });

