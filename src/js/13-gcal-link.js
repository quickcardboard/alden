    // --- GOOGLE CALENDAR ZERO-ACCOUNT LINK (WITH RFC 5545 RRULE, EXCLUSIONS, DURATION, UNTIL & ALL-DAY SUPPORT!) ---
    function buildGoogleCalendarURL(entry) {
      const start = new Date(entry.timestamp);
      const pad = n => String(n).padStart(2, '0');
      let datesParam = '';
      if (entry.hasTime === false) {
        const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
        const nextDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
        datesParam = `${ymd(start)}/${ymd(nextDay)}`;
      } else {
        const durMin = (entry.durationMinutes && entry.durationMinutes > 0) ? entry.durationMinutes : 30;
        const end = new Date(start.getTime() + durMin * 60 * 1000);
        const fmtGCal = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
        datesParam = `${fmtGCal(start)}/${fmtGCal(end)}`;
      }
      const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: entry.text,
        dates: datesParam,
        details: `Created in Alden (${MODE_LABELS[entry.type]})`
      });

      if (entry.repeat && entry.repeat !== 'none') {
        const parts = [];
        const excl = new Set(entry.repeatExcludeDays || []);
        const interval = entry.repeatInterval && entry.repeatInterval > 1 ? entry.repeatInterval : 1;
        if (entry.repeat === 'daily') {
          if (excl.size > 0 && excl.size < 7) {
            const allowed = [0, 1, 2, 3, 4, 5, 6].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
            parts.push('FREQ=WEEKLY', `BYDAY=${allowed}`);
          } else {
            parts.push('FREQ=DAILY');
          }
        } else if (entry.repeat === 'weekdays') {
          const allowed = [1, 2, 3, 4, 5].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
          parts.push('FREQ=WEEKLY', `BYDAY=${allowed || 'MO,TU,WE,TH,FR'}`);
        } else if (entry.repeat === 'weekends') {
          const allowed = [6, 0].filter(d => !excl.has(d)).map(i => DAY_RRULE[i]).join(',');
          parts.push('FREQ=WEEKLY', `BYDAY=${allowed || 'SA,SU'}`);
        } else if (entry.repeat === 'weekly') {
          const rawDays = (entry.repeatDays && entry.repeatDays.length ? entry.repeatDays : [start.getDay()]);
          const filtered = rawDays.filter(d => !excl.has(d));
          const days = (filtered.length ? filtered : rawDays).map(i => DAY_RRULE[i]).join(',');
          parts.push('FREQ=WEEKLY', `BYDAY=${days}`);
        } else if (entry.repeat === 'monthly') {
          parts.push('FREQ=MONTHLY');
          if (entry.repeatByDay) parts.push(`BYDAY=${entry.repeatByDay}`);
          else if (entry.repeatMonthDays && entry.repeatMonthDays.length) parts.push(`BYMONTHDAY=${entry.repeatMonthDays.join(',')}`);
          else parts.push(`BYMONTHDAY=${start.getDate()}`);
        } else if (entry.repeat === 'yearly') {
          parts.push('FREQ=YEARLY');
        }
        if (interval > 1) parts.push(`INTERVAL=${interval}`);
        if (entry.repeatCount) parts.push(`COUNT=${entry.repeatCount}`);
        if (entry.repeatUntil) {
          const u = new Date(entry.repeatUntil);
          parts.push(`UNTIL=${u.getFullYear()}${pad(u.getMonth() + 1)}${pad(u.getDate())}T235959Z`);
        }
        if (parts.length) params.set('recur', `RRULE:${parts.join(';')}`);
      }
      return `https://calendar.google.com/calendar/render?${params.toString()}`;
    }

    function openInGoogleCalendar(id) {
      const item = db.entries.find(e => e.id === id);
      if (!item) return;
      const calPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenCalendar;
      if (item.gcalEventId && calPlugin && typeof calPlugin.openEvent === 'function') {
        calPlugin.openEvent({ eventId: String(item.gcalEventId) }).catch(() => {
          window.open(buildGoogleCalendarURL(item), '_blank', 'noopener,noreferrer');
        });
        return;
      }
      window.open(buildGoogleCalendarURL(item), '_blank', 'noopener,noreferrer');
      showToast('Opening Google Calendar...');
    }

