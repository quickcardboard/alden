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

      const rule = buildEntryRRULE(entry);
      if (rule) params.set('recur', `RRULE:${rule}`);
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

