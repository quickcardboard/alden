    // --- NOTIFICATION TOGGLE & RECURRING ADVANCE (WITH END AFTER # EVENTS) ---
    function toggleFutureNotify(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      item.notify = !item.notify;
      saveDB(); renderAll();
      showToast(item.notify ? 'Notification ON' : 'Notification muted');
    }

    function triggerNextFutureNotification() {
      const futures = db.entries.filter(e => e.isFuture && !e.archived && e.notify !== false);
      const target = futures.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))[0];
      if (!target) { showToast('No future items with alerts ON'); return; }
      state.activeNotifId = target.id;
      setMobilePane('home');
      document.getElementById('notif-header-label').textContent = target.repeat && target.repeat !== 'none'
        ? `↻ ${repeatSummary(target)}` : 'Scheduled for Today';
      document.getElementById('notif-type-badge').textContent = MODE_LABELS[target.type];
      document.getElementById('notif-text').textContent = target.text;
      if (target.hasTime === false) {
        document.getElementById('notif-date').textContent = formatDate(target.timestamp);
      } else {
        const timesStr = target.reminderTimes && target.reminderTimes.length
          ? target.reminderTimes.map(formatHHMM).join(', ') : formatTime(target.timestamp);
        document.getElementById('notif-date').textContent = `${formatDate(target.timestamp)} · ${timesStr}`;
      }
      const banner = document.getElementById('future-notif-banner');
      banner.classList.remove('swipe-right', 'swipe-left');
      banner.classList.add('is-visible');
    }

    function dismissNotification() {
      state.activeNotifId = null;
      document.getElementById('future-notif-banner').classList.remove('is-visible', 'swipe-right', 'swipe-left');
    }

    function advanceRecurringDate(entry) {
      const d = new Date(entry.timestamp);
      const interval = entry.repeatInterval && entry.repeatInterval > 1 ? entry.repeatInterval : 1;
      let nextISO = null;
      if (entry.repeat === 'daily') {
        d.setDate(d.getDate() + interval);
        nextISO = d.toISOString();
      } else if (entry.repeat === 'weekdays') {
        d.setDate(d.getDate() + (d.getDay() === 5 ? 3 : d.getDay() === 6 ? 2 : 1));
        nextISO = d.toISOString();
      } else if (entry.repeat === 'weekends') {
        d.setDate(d.getDate() + (d.getDay() === 6 ? 1 : 6));
        nextISO = d.toISOString();
      } else if (entry.repeat === 'weekly') {
        const days = entry.repeatDays && entry.repeatDays.length ? entry.repeatDays : [d.getDay()];
        const cur = d.getDay();
        const laterInWeek = days.find(x => x > cur);
        if (laterInWeek !== undefined) d.setDate(d.getDate() + (laterInWeek - cur));
        else d.setDate(d.getDate() + (7 * interval - cur + days[0]));
        nextISO = d.toISOString();
      } else if (entry.repeat === 'monthly') {
        if (entry.repeatByDay) {
          const m = entry.repeatByDay.match(/^(-?\d)(SU|MO|TU|WE|TH|FR|SA)$/);
          if (m) {
            const next = getNthWeekdayOfMonth(d.getFullYear(), d.getMonth() + interval, DAY_RRULE.indexOf(m[2]), parseInt(m[1], 10));
            next.setHours(d.getHours(), d.getMinutes(), 0, 0);
            nextISO = next.toISOString();
          }
        } else if (entry.repeatMonthDays && entry.repeatMonthDays.length) {
          const next = nextDateForMonthDays(entry.repeatMonthDays, new Date(d.getTime() + 60000));
          next.setHours(d.getHours(), d.getMinutes(), 0, 0);
          nextISO = next.toISOString();
        } else {
          d.setMonth(d.getMonth() + interval);
          nextISO = d.toISOString();
        }
      } else if (entry.repeat === 'yearly') {
        d.setFullYear(d.getFullYear() + interval);
        nextISO = d.toISOString();
      } else {
        nextISO = d.toISOString();
      }

      if (entry.repeatExcludeDays && entry.repeatExcludeDays.length > 0 && nextISO) {
        const nd = new Date(nextISO);
        let guard = 0;
        while (entry.repeatExcludeDays.includes(nd.getDay()) && guard < 7) {
          nd.setDate(nd.getDate() + 1);
          guard++;
        }
        nextISO = nd.toISOString();
      }

      if (entry.repeatUntil && nextISO && new Date(nextISO).getTime() > new Date(entry.repeatUntil).getTime()) {
        return null;
      }
      return nextISO;
    }

    function resolveNotification(action) {
      const banner = document.getElementById('future-notif-banner');
      const id = state.activeNotifId;
      banner.classList.add(action === 'remove' ? 'swipe-left' : 'swipe-right');
      setTimeout(() => {
        const item = db.entries.find(e => e.id === id);
        dismissNotification();
        if (!item) return;

        if (action === 'log') {
          if (item.repeat && item.repeat !== 'none') {
            const logged = {
              id: nextEntryId('log'), type: item.type, text: item.text,
              timestamp: new Date().toISOString(), hasTime: true, isFuture: false, notify: false,
              repeat: 'none', repeatDays: [], repeatMonthDays: [], repeatInterval: 1, repeatByDay: null, repeatCount: null, repeatUntil: null, reminderTimes: [], archived: false, photo: item.photo
            };
            db.entries.unshift(logged);
            state.lastAddedId = logged.id;

            const nextTs = advanceRecurringDate(item);
            if (item.repeatCount) {
              item.repeatCount -= 1;
              if (item.repeatCount <= 0 || !nextTs) {
                db.entries = db.entries.filter(e => e.id !== item.id);
                showToast('Logged final recurring event!');
              } else {
                item.timestamp = nextTs;
                showToast(`Logged · ${item.repeatCount} left`);
              }
            } else if (!nextTs) {
              db.entries = db.entries.filter(e => e.id !== item.id);
              showToast('Logged final event in date range!');
            } else {
              item.timestamp = nextTs;
              showToast(`Logged & next set for ${formatDate(item.timestamp)}`);
            }
          } else {
            item.isFuture = false; item.timestamp = new Date().toISOString();
            state.lastAddedId = item.id;
            showToast(`Logged into Today's ${MODE_LABELS[item.type]}`);
          }
        } else if (action === 'snooze') {
          const d = new Date(item.timestamp); d.setDate(d.getDate() + 1);
          item.timestamp = d.toISOString();
          showToast(`Snoozed to ${formatDate(item.timestamp)}`);
        } else if (action === 'remove') {
          db.entries = db.entries.filter(e => e.id !== item.id);
          showToast('Removed');
        }
        saveDB(); renderAll();
      }, 220);
    }

