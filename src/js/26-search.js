    // --- SEARCH IN WORDS ---
    // "maya photos november", "good days in december", "saved ramen". What it
    // understands is tinted in the search field and said in a line below it; every
    // other word is looked for in the text. A search it understands nothing of is the
    // plain one, and so is one that would find nothing where the plain one does.
    const SEARCH_FILLER = new Set('a all an and any at by during entries everything find for from in me my of on show the when where with'.split(' '));
    const SEARCH_WORDS = [
      // [kind, value, pattern]
      ['mood', 'good', /\b(?:good|great|happy) days?\b/gi],
      ['mood', 'rough', /\b(?:rough|bad|hard|sad) days?\b/gi],
      ['photo', true, /\b(?:photos?|pictures?|pics?)\b/gi],
      ['type', 'notes', /\bnotes\b/gi],
      ['type', 'todo', /\b(?:to-?dos|to-do|tasks)\b/gi],
      ['type', 'log', /\blogs\b/gi],
      ['saved', true, /^\s*saved\b|\bsaved\s*$/gi]
    ];
    const SEARCH_MONTH = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)';

    const dayKeyOf = (y, m, d) => toLocalDateKey(new Date(y, m, d, 12));
    const monthSpan = (y, m) => ({ from: dayKeyOf(y, m, 1), to: dayKeyOf(y, m + 1, 0), words: `in ${MONTH_FULL[m]} ${y}` });
    const yearSpan = y => ({ from: dayKeyOf(y, 0, 1), to: dayKeyOf(y, 11, 31), words: `in ${y}` });

    // The dates in a search: [{ start, end, spans, day }]. A month without its year
    // has several spans, the likeliest first.
    function searchDatesIn(text, entries) {
      const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
      const out = [];
      const add = (x, spans, day = false) => {
        const start = x.index, end = start + x[0].length;
        if (!out.some(o => start < o.end && end > o.start)) out.push({ start, end, kind: 'date', spans, day });
      };
      const dayAt = (month, day, year) => {
        const yr = year || (new Date(y, month, day) > now ? y - 1 : y);
        const label = new Date(yr, month, day).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
        return { from: dayKeyOf(yr, month, day), to: dayKeyOf(yr, month, day), words: `on ${label}` };
      };
      const years = entries.map(e => +toLocalDateKey(e.timestamp).slice(0, 4)).filter(Boolean);
      const first = years.reduce((a, b) => Math.min(a, b), y);
      for (const x of text.matchAll(new RegExp(`\\b${SEARCH_MONTH}\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (20\\d\\d))?\\b`, 'gi'))) {
        if (+x[2] >= 1 && +x[2] <= 31) add(x, [dayAt(parseMonthToken(x[1].toLowerCase()), +x[2], +x[3])], true);
      }
      for (const x of text.matchAll(new RegExp(`\\b(last |this |next )?${SEARCH_MONTH}\\b(?:,? (20\\d\\d)\\b)?`, 'gi'))) {
        const month = parseMonthToken(x[2].toLowerCase()), which = (x[1] || '').trim().toLowerCase();
        if (month === undefined) continue;
        // "may" and "march" are words too
        if (/^(?:may|mar|march)$/i.test(x[2]) && !which && !x[3] && !/\b(?:in|from|during|of)\s+$/i.test(text.slice(0, x.index)) && text.trim().toLowerCase() !== x[2].toLowerCase()) continue;
        if (x[3]) { add(x, [monthSpan(+x[3], month)]); continue; }
        const recent = month <= m ? y : y - 1;
        if (which === 'next') { add(x, [monthSpan(recent + 1, month)]); continue; }
        const spans = [monthSpan(which === 'last' && month === m ? y - 1 : recent, month)];
        if (!which) { spans.push(monthSpan(recent + 1, month)); for (let k = recent - 1; k >= first; k--) spans.push(monthSpan(k, month)); }
        add(x, spans);
      }
      const weekStart = db.settings.weekStart === 1 ? 1 : 0, sinceStart = (now.getDay() - weekStart + 7) % 7;
      const week = back => ({ from: dayKeyOf(y, m, d - sinceStart - 7 * back), to: dayKeyOf(y, m, d - sinceStart - 7 * back + 6) });
      for (const x of text.matchAll(/\b(last|this|next) (week|month|year)\b/gi)) {
        const off = { last: -1, this: 0, next: 1 }[x[1].toLowerCase()], unit = x[2].toLowerCase();
        const span = unit === 'week' ? week(-off) : unit === 'month' ? monthSpan(new Date(y, m + off, 1).getFullYear(), new Date(y, m + off, 1).getMonth()) : yearSpan(y + off);
        add(x, [{ ...span, words: x[0].toLowerCase() }]);
      }
      for (const x of text.matchAll(/\b(today|yesterday|tomorrow)\b/gi)) {
        const k = addDaysToDateKey(toLocalDateKey(now), { today: 0, yesterday: -1, tomorrow: 1 }[x[1].toLowerCase()]);
        add(x, [{ from: k, to: k, words: x[1].toLowerCase() }], true);
      }
      for (const x of text.matchAll(/\b20\d\d\b/g)) if (years.includes(+x[0])) add(x, [yearSpan(+x[0])]);
      return out;
    }

    // Reads a search over these entries. Returns { test, marks, say } where marks and
    // say are null for a plain search, or null when there is nothing to search for.
    function readSearch(raw, entries) {
      const text = String(raw || ''), low = text.toLowerCase().trim();
      if (!low) return null;
      const plain = { test: e => (e.text || '').toLowerCase().includes(low), marks: null, say: null };
      if (state.searchExact === low) return plain;
      const spaced = text.replace(/[\t\u00a0]/g, ' ');
      const dates = searchDatesIn(spaced, entries);
      const marks = [...dates];
      const free = (s, e) => !marks.some(o => s < o.end && e > o.start);
      for (const x of spaced.matchAll(/"([^"]+)"/g)) if (free(x.index, x.index + x[0].length)) marks.push({ start: x.index, end: x.index + x[0].length, kind: 'word', value: x[1].toLowerCase() });
      const anySaved = entries.some(e => SAVED_RE.test(e.text || ''));
      SEARCH_WORDS.forEach(([kind, value, re]) => {
        if (kind === 'saved' && !anySaved) return;
        for (const x of spaced.matchAll(re)) {
          const start = x.index + x[0].search(/\S/), end = x.index + x[0].trimEnd().length;
          if (free(start, end)) marks.push({ start, end, kind, value });
        }
      });
      const known = marks.filter(o => o.kind !== 'word');
      if (!known.length || (marks.length === 1 && dates.length === 1 && dates[0].day)) return plain; // one day alone: "Go to" is there
      for (const x of spaced.matchAll(/[^\s,"]+/g)) {
        const w = x[0].toLowerCase();
        if (free(x.index, x.index + w.length) && !SEARCH_FILLER.has(w)) marks.push({ start: x.index, end: x.index + w.length, kind: 'word', value: w });
      }
      marks.sort((a, b) => a.start - b.start);

      const of = kind => marks.filter(o => o.kind === kind);
      const words = of('word'), types = new Set(of('type').map(o => o.value)), moods = new Set(of('mood').map(o => o.value));
      const others = e => {
        const t = (e.text || '').toLowerCase();
        if (!words.every(w => t.includes(w.value))) return false;
        if (!words.length && isBesideDate(e)) return false; // a holiday is not something you wrote
        if (types.size && !types.has(e.type)) return false;
        if (of('photo').length && !e.photo) return false;
        if (of('saved').length && !SAVED_RE.test(e.text || '')) return false;
        if (moods.size) {
          const mood = e.isFuture || e.type === 'todo' ? undefined : dayMood(toLocalDateKey(e.timestamp));
          if (mood === undefined || !((moods.has('good') && mood >= 3) || (moods.has('rough') && mood <= 1))) return false;
        }
        return true;
      };
      const left = entries.filter(others);
      const within = (e, spans) => { const k = toLocalDateKey(e.timestamp); return e.isDated !== false && spans.every(s => k >= s.from && k <= s.to); };
      // Of the years a month could mean, the first that finds something
      const spans = dates.map(o => o.spans.find(s => left.some(e => within(e, [s]))) || o.spans[0]);
      const test = spans.length ? e => others(e) && within(e, spans) : others;
      if (!left.some(test) && entries.some(plain.test)) return plain;

      const names = storyNames(entries.slice(0, 1500).map(e => ({ text: e.text || '' })));
      const having = [...words.map(w => names.get(w.value) || `“${w.value}”`), ...(of('photo').length ? ['a photo'] : [])];
      const say = n => {
        const one = types.size === 1 ? { notes: 'note', todo: 'to-do', log: 'log' }[[...types][0]] : 'entry';
        const noun = `${of('saved').length ? 'saved ' : ''}${n === 1 ? one : one === 'entry' ? 'entries' : `${one}s`}`;
        const rest = [
          having.length ? `with ${having.length > 1 ? `${having.slice(0, -1).join(', ')} and ${having[having.length - 1]}` : having[0]}` : '',
          moods.size ? `on ${[...moods].join(' or ')} days` : ''
        ].filter(Boolean).join(' ');
        return [`${n || 'No'} ${noun}`, `${rest ? ` ${rest}` : ''}${spans.length ? `${rest ? ',' : ''} ${spans.map(s => s.words).join(', ')}` : ''}`];
      };
      return { test, marks, say };
    }

    // Called by the lists each time they draw: the tints in the field, and below it
    // the line that says what was understood, or the days to go to.
    function showSearchRead(which, search, n) {
      const inp = document.getElementById(`${which}-search`), back = document.getElementById(`${which}-search-marks`);
      const marks = (search && search.marks) || [];
      state.searchSaid = { ...state.searchSaid, [which]: search && search.say ? search.say(n) : null };
      if (back && inp) {
        const text = inp.value;
        let at = 0, html = '';
        marks.forEach(o => { html += `${escapeHTML(text.slice(at, o.start))}<mark class="is-${o.kind}">${escapeHTML(text.slice(o.start, o.end))}</mark>`; at = o.end; });
        back.innerHTML = marks.length ? `<span>${html}${escapeHTML(text.slice(at))}</span>` : '';
        syncSearchMarks(which);
      }
      renderSearchDates(which);
    }
    // A long search scrolls inside its field; the tints go along.
    function syncSearchMarks(which) {
      const inp = document.getElementById(`${which}-search`), back = document.getElementById(`${which}-search-marks`);
      if (inp && back) back.scrollLeft = inp.scrollLeft || 0;
    }

    function searchExactly(which) {
      const inp = document.getElementById(`${which}-search`);
      state.searchExact = (inp.value || '').toLowerCase().trim();
      if (which === 'todo') renderTodos(); else renderRailFeed();
    }
