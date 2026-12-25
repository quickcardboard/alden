    // --- ALDEN'S CARDS: WHAT TO SAY ---
    // Looks through the entries on the phone and finds one thing worth a card.
    // Nothing here draws anything or leaves the device. Drawing: 29-story-draw.js.
    //
    // db.settings.story (in settings, so backups carry it):
    //   cards: newest first, { id, type, subject, at, seen, data }
    //   days: { 'YYYY-MM-DD': 0..4 }   the daily mood, only ever set by the person
    //   moods: { <cardId>: 0..4 }      answers to the weekly question older versions asked
    //   fewer: { <type>: true }
    const STORY_TYPES = ['mentions', 'busiest', 'streak', 'idea', 'comeback', 'mood'];
    const STORY_KEEP = 24;
    const DAY_MS = 86400000;

    // Things people do, in the forms they write them. `noun` completes
    // "First ___ since August", `ing` completes "still ___".
    const STORY_ACTIVITIES = [
      { id: 'run', noun: 'run', ing: 'running', re: /\b(?:runs?|ran|running|jog(?:s|ged|ging)?)\b(?!\s+(?:out|into|errands?|the|a|an|late|over|long|through|by|low|away|tests?)\b)/i },
      { id: 'swim', noun: 'swim', ing: 'swimming', re: /\b(?:swims?|swam|swimming)\b/i },
      { id: 'walk', noun: 'walk', ing: 'walking', re: /\b(?:walks?|walked|walking)\b(?!\s+(?:through|away|out)\b)/i },
      { id: 'hike', noun: 'hike', ing: 'hiking', re: /\b(?:hikes?|hiked|hiking)\b/i },
      { id: 'ride', noun: 'bike ride', ing: 'riding', re: /\b(?:bike ride|biked|biking|cycled|cycling)\b/i },
      { id: 'gym', noun: 'gym visit', ing: 'lifting', re: /\b(?:gym|workout|worked out|weights)\b/i },
      { id: 'yoga', noun: 'yoga session', ing: 'stretching', re: /\b(?:yoga|pilates)\b/i },
      { id: 'climb', noun: 'climb', ing: 'climbing', re: /\b(?:climbed|climbing|bouldering)\b/i },
      { id: 'read', noun: 'reading session', ing: 'reading', re: /\b(?:reading|read (?:a|my|\d+) (?:book|chapters?|pages?)|finished (?:a|my|the) book)\b(?!\s+(?:emails?|glasses)\b)/i },
      { id: 'meditate', noun: 'meditation', ing: 'breathing', re: /\b(?:meditat(?:e|ed|ing|ion))\b/i },
      { id: 'music', noun: 'practice session', ing: 'practising', re: /\b(?:piano|guitar|violin|drum lesson|band practice)\b/i },
      { id: 'paint', noun: 'painting session', ing: 'painting', re: /\b(?:painted|painting|sketched|sketching|watercolou?r)\b/i },
      { id: 'bake', noun: 'bake', ing: 'baking', re: /\b(?:baked|baking)\b/i },
      { id: 'tennis', noun: 'tennis game', ing: 'playing', re: /\b(?:tennis|pickleball|badminton)\b/i },
      { id: 'ski', noun: 'ski day', ing: 'skiing', re: /\b(?:skied|skiing|snowboard(?:ed|ing)?)\b/i }
    ];

    const STORY_STOP = new Set(('a an and or but the this that these those of in on at to for from by with without about after before into over under up down out off as is are was were be been being am do did does done doing have has had having get got getting go going went gone make made making take took taken see saw seen say said will would can could should must may might not no yes so if then than too very just also still again more most some any all each every other another one two three four five six seven eight nine ten i me my mine we us our you your he him his she her they them their it its who what when where why how there here now today tonight tomorrow yesterday morning afternoon evening night day days week weeks month year time times hour hours minute minutes min mins am pm new old good great nice bad big small first last next back came come around really much many lot few bit thing things stuff new completed need want like felt feel started finished met had long short quick via per etc re').split(' '));
    const STORY_NOT_NAMES = new Set(('monday tuesday wednesday thursday friday saturday sunday mon tue tues wed thu thur thurs fri sat sun january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec christmas easter thanksgiving halloween english french spanish ok okay tv pr qa hr ceo pdf everyone someone people friends family team work home').split(' '));
    const STORY_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

    const storyNumber = n => STORY_NUMBERS[n] || String(n);
    const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
    const storyDay = (d, opts) => new Date(d).toLocaleDateString('en-US', opts);

    // The saved story state, repaired where a hand-edited or old backup left gaps.
    function storyState(settings = db.settings) {
      const s = (settings.story && typeof settings.story === 'object') ? settings.story : (settings.story = {});
      const obj = v => v && typeof v === 'object' && !Array.isArray(v);
      s.cards = (Array.isArray(s.cards) ? s.cards : []).filter(c => obj(c) && c.id && STORY_TYPES.includes(c.type) && obj(c.data) && !isNaN(new Date(c.at)));
      if (!obj(s.moods)) s.moods = {};
      if (!obj(s.days)) s.days = {};
      if (!obj(s.fewer)) s.fewer = {};
      return s;
    }

    // Cards that can be shown. A card quoting an entry goes when the entry goes.
    function storyCards() {
      const ids = new Set(db.entries.map(e => e.id));
      return storyState().cards.filter(c => c.type !== 'idea' || ids.has(c.data.entryId));
    }

    // Restoring a backup must not lose cards or moods from either side.
    function mergeStories(mine, theirs) {
      const a = storyState({ story: mine }), b = storyState({ story: theirs });
      const byId = new Map();
      [...b.cards, ...a.cards].forEach(c => {
        const had = byId.get(c.id);
        byId.set(c.id, { ...had, ...c, seen: !!(c.seen || (had && had.seen)) });
      });
      return {
        ...b, ...a,
        cards: [...byId.values()].sort((x, y) => new Date(y.at) - new Date(x.at)).slice(0, STORY_KEEP),
        moods: { ...b.moods, ...a.moods },
        days: { ...b.days, ...a.days },
        fewer: { ...b.fewer, ...a.fewer }
      };
    }

    // What actually happened, newest first: logs, notes and finished to-dos.
    function storyMoments(now) {
      const end = now.getTime();
      return db.entries.map(e => {
        if (!e || e.fromCalendar || typeof e.text !== 'string' || SAVED_RE.test(e.text)) return null; // someone else's words
        const isTodo = e.type === 'todo';
        if (isTodo && (!e.completedAt || e.completedLogId)) return null; // its "Completed:" log counts instead
        const at = new Date(isTodo ? e.completedAt : e.timestamp).getTime();
        if (isNaN(at) || at > end) return null;
        return { id: e.id, type: e.type, at, hasTime: e.hasTime !== false, text: e.text.replace(/^Completed: /, '') };
      }).filter(Boolean).sort((a, b) => b.at - a.at);
    }

    const storyTags = text => [...new Set((text.match(/#[\p{L}\p{N}_-]+/gu) || []).map(t => t.toLowerCase()))];

    // Names: capitalised in the middle of a sentence and never written in lower
    // case, or following "with" / "called" for people who don't use capitals.
    function storyNames(moments) {
      const mid = new Map(), lower = new Set();
      const add = (w, shown) => { if (!mid.has(w)) mid.set(w, shown); };
      moments.forEach(m => {
        const text = m.text.replace(/#\S+|https?:\S+/g, ' ');
        const words = text.match(/[\p{L}'’]+/gu) || [];
        // "Team Architecture Review" is a title; "Dinner with Maya" is not. The first word says nothing.
        const rest = words.slice(1), titleCase = rest.length > 1 && rest.filter(w => /^\p{Lu}/u.test(w)).length > rest.length * .7;
        for (const x of text.matchAll(/[\p{L}]+/gu)) {
          const w = x[0], key = w.toLowerCase();
          if (/^\p{Ll}/u.test(w)) { lower.add(key); continue; }
          if (titleCase || !/^\p{Lu}\p{Ll}{1,13}$/u.test(w) || STORY_STOP.has(key) || STORY_NOT_NAMES.has(key)) continue;
          const before = text.slice(0, x.index).trimEnd();
          if (before && !/[.!?:;\n•*\-–—"“(]$/.test(before)) add(key, w);
        }
      });
      lower.forEach(w => mid.delete(w));
      moments.forEach(m => {
        for (const x of m.text.matchAll(/\b(?:with|called|texted|visited)\s+(\p{Ll}{3,14})\b/gu)) {
          if (!STORY_STOP.has(x[1]) && !STORY_NOT_NAMES.has(x[1])) add(x[1], capFirst(x[1]));
        }
      });
      return mid;
    }

    // \b only knows A-Z, so a name like Zoë needs its own word edges.
    const storyNameRe = n => new RegExp(`(?<!\\p{L})${escapeRegex(n)}(?!\\p{L})`, 'giu');
    const storyWordSet = text => new Set((text.replace(/https?:\S+/g, ' ').toLowerCase().match(/\p{L}+/gu) || []));

    function factMentions(moments, now) {
      const recent = moments.filter(m => m.at > now - 28 * DAY_MS);
      const names = storyNames(moments);
      const sets = recent.map(m => storyWordSet(m.text));
      const out = [];
      const build = (subject, who, isName, hits) => {
        const count = new Map();
        hits.forEach(i => sets[i].forEach(w => {
          if (w === subject.replace('#', '') || w.length < 3 || w.length > 9 || STORY_STOP.has(w) || STORY_NOT_NAMES.has(w)) return;
          count.set(w, (count.get(w) || 0) + 1);
        }));
        const words = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => names.has(w) ? { t: names.get(w), name: true } : { t: w });
        const tags = new Map();
        hits.forEach(i => storyTags(recent[i].text).forEach(t => { if (t !== subject) tags.set(t, (tags.get(t) || 0) + 1); }));
        const top = [...tags].sort((a, b) => b[1] - a[1])[0];
        const around = top && top[1] >= 2 && top[1] >= hits.length / 2 ? top[0].slice(1) : '';
        out.push({ type: 'mentions', subject, score: Math.min(90, (isName ? 40 : 22) + hits.length * 5), data: { who, isName, count: hits.length, words, around } });
      };
      const hitsOf = test => sets.map((s, i) => test(s, i) ? i : -1).filter(i => i >= 0);
      names.forEach((shown, key) => {
        const hits = hitsOf(s => s.has(key));
        if (hits.length >= 4) build(key, shown, true, hits);
      });
      new Set(recent.flatMap(m => storyTags(m.text))).forEach(tag => {
        const hits = hitsOf((s, i) => storyTags(recent[i].text).includes(tag));
        if (hits.length >= 6 && tag.length <= 14) build(tag, tag, false, hits);
      });
      return out;
    }

    // The last seven full days, when one of them clearly stands out.
    function factBusiest(moments, now) {
      const today = new Date(now); today.setHours(0, 0, 0, 0);
      const days = [];
      for (let i = 7; i >= 1; i--) {
        const d = new Date(today); d.setDate(d.getDate() - i);
        days.push({ key: toLocalDateKey(d), name: storyDay(d, { weekday: 'long' }), n: 0 });
      }
      const byKey = new Map(days.map(d => [d.key, d]));
      moments.forEach(m => { const d = byKey.get(toLocalDateKey(new Date(m.at))); if (d) d.n++; });
      const total = days.reduce((s, d) => s + d.n, 0);
      const ranked = days.slice().sort((a, b) => b.n - a.n);
      const top = ranked[0];
      if (top.n < 5 || total < 8 || top.n < ranked[1].n * 1.4) return [];
      return [{ type: 'busiest', subject: top.key, score: Math.min(80, 35 + (top.n / total) * 60),
        data: { day: top.name, count: top.n, total, days: days.map(d => ({ d: d.name[0], n: d.n })), big: days.indexOf(top) } }];
    }

    function storySubjects(moments) {
      const list = STORY_ACTIVITIES.map(a => ({ subject: a.id, activity: a, test: m => a.re.test(m.text) }));
      new Set(moments.flatMap(m => storyTags(m.text))).forEach(tag => {
        if (tag.length <= 14) list.push({ subject: tag, tag, test: m => storyTags(m.text).includes(tag) });
      });
      return list;
    }

    function factStreak(moments, now) {
      const out = [];
      storySubjects(moments).forEach(s => {
        const hits = moments.filter(s.test);
        let weeks = 0, since = 0;
        for (;;) {
          const inWeek = hits.filter(m => m.at > now - (weeks + 1) * 7 * DAY_MS && m.at <= now - weeks * 7 * DAY_MS);
          if (!inWeek.length) break;
          since = inWeek[inWeek.length - 1].at;
          weeks++;
        }
        if (weeks < (s.activity ? 3 : 5)) return;
        const what = s.activity ? { noun: s.activity.noun, ing: s.activity.ing } : { tag: s.tag };
        out.push({ type: 'streak', subject: s.subject, score: Math.min(85, (s.activity ? 45 : 25) + weeks * 3), data: { unit: 'week', count: weeks, since: new Date(since).toISOString(), ...what } });
      });
      const keys = new Set(moments.map(m => toLocalDateKey(new Date(m.at))));
      let day = toLocalDateKey(now), days = 0;
      if (!keys.has(day)) day = addDaysToDateKey(day, -1);
      while (keys.has(day)) { days++; day = addDaysToDateKey(day, -1); }
      if (days >= 7) {
        const [y, mo, d] = addDaysToDateKey(day, 1).split('-').map(Number);
        out.push({ type: 'streak', subject: 'daily', score: Math.min(60, 30 + days), data: { unit: 'day', count: days, since: new Date(y, mo - 1, d, 12).toISOString() } });
      }
      return out;
    }

    function factComeback(moments, now) {
      return storySubjects(moments).map(s => {
        const hits = moments.filter(s.test);
        const fresh = hits.filter(m => m.at > now - 7 * DAY_MS);
        const older = hits.slice(fresh.length);
        if (!fresh.length || older.length < 2) return null;
        const gap = (fresh[fresh.length - 1].at - older[0].at) / DAY_MS;
        if (gap < 56) return null;
        const what = s.activity ? { noun: s.activity.noun } : { tag: s.tag };
        return { type: 'comeback', subject: s.subject, score: Math.min(88, (s.activity ? 50 : 32) + gap / 7),
          data: { ...what, swim: s.subject === 'swim', last: new Date(older[0].at).toISOString(), long: gap > 300 } };
      }).filter(Boolean);
    }

    function factIdea(moments, now) {
      const names = [...storyNames(moments).values()];
      return moments.filter(m => m.at > now - 28 * DAY_MS && m.type !== 'todo').map(m => {
        const line = (m.text.split('\n').map(l => l.trim()).find(Boolean) || '');
        const text = line.replace(/#[\p{L}\p{N}_-]+/gu, '').replace(/[*_`]+/g, '').replace(/^(?:[-•]\s*|idea\s*[:\-–]\s*)/i, '').replace(/\s+/g, ' ').trim();
        const marked = /#ideas?\b/i.test(m.text) || /^\W*idea\b/i.test(line);
        const sounds = /\b(?:what if|idea|imagine|could we|why not|would be (?:cool|fun|nice))\b/i.test(line);
        if (!(marked || sounds) || text.length < 12 || text.length > 130 || /https?:/.test(text)) return null;
        const h = new Date(m.at).getHours(), late = m.hasTime && (h >= 21 || h < 5);
        return { type: 'idea', subject: m.id, score: (marked ? 48 : 30) + (late ? 15 : 0) + (m.type === 'notes' ? 5 : 0),
          data: { entryId: m.id, text: capFirst(text), at: new Date(m.at).toISOString(), late, names: names.filter(n => storyNameRe(n).test(text)) } };
      }).filter(Boolean);
    }

    // The mood of a day, or undefined when none was logged.
    function dayMood(key) {
      const m = storyState().days[key];
      return Number.isInteger(m) && m >= 0 && m <= 4 ? m : undefined;
    }

    // The last seven days, oldest first: [{ key, d: 'M', mood }]
    function moodWeek(now = new Date()) {
      const today = toLocalDateKey(now);
      return [6, 5, 4, 3, 2, 1, 0].map(back => {
        const key = addDaysToDateKey(today, -back), [y, m, d] = key.split('-').map(Number);
        return { key, d: storyDay(new Date(y, m - 1, d, 12), { weekday: 'long' }), mood: dayMood(key) };
      });
    }

    // Sums up moods that were logged. Alden never asks for them.
    function factMood(moments, now) {
      const week = moodWeek(new Date(now)), logged = week.filter(x => x.mood !== undefined);
      if (logged.length < 4) return [];
      const average = Math.round(logged.reduce((s, x) => s + x.mood, 0) / logged.length);
      const best = logged.reduce((a, b) => b.mood > a.mood ? b : a), low = Math.min(...logged.map(x => x.mood));
      return [{ type: 'mood', subject: week[6].key, score: 38 + logged.length * 2,
        data: { week: week.map(x => ({ d: x.d[0], m: x.mood === undefined ? null : x.mood })), average, best: best.mood > low ? best.d : '' } }];
    }

    // The best card for right now, or null. Recent kinds and subjects wait
    // their turn; kinds marked "Fewer like this" only come when little else does.
    function pickStory(now = new Date()) {
      const s = storyState();
      const moments = storyMoments(now);
      if (moments.length < 5) return null;
      const recent = s.cards.map(c => c.type);
      const weigh = c => {
        const ago = recent.indexOf(c.type);
        let k = ago === 0 ? .3 : ago === 1 ? .6 : ago === 2 ? .85 : 1.1;
        if (s.fewer[c.type]) k *= .25;
        return c.score * k;
      };
      const ms = now.getTime();
      const all = [factMentions, factBusiest, factStreak, factIdea, factComeback, factMood].flatMap(f => f(moments, f === factStreak || f === factBusiest ? now : ms));
      const ranked = all
        // The same subject may come back after six weeks (its numbers have moved on); a quoted idea may not.
        .filter(c => !s.cards.some(o => o.type === c.type && o.subject === c.subject && (c.type === 'idea' || ms - new Date(o.at) < 42 * DAY_MS)))
        .map(c => ({ c, w: weigh(c) })).filter(x => x.w >= 8).sort((a, b) => b.w - a.w);
      return ranked.length ? ranked[0].c : null;
    }

    // At most one card per calendar week, on a day that differs from week to
    // week, and never within four days of the last. The first comes right away.
    function storyDueAt(now = new Date()) {
      const last = storyState().cards[0];
      if (!last) return new Date(now);
      const start = d => {
        const x = new Date(d); x.setHours(0, 0, 0, 0);
        x.setDate(x.getDate() - (x.getDay() - (db.settings.weekStart === 1 ? 1 : 0) + 7) % 7);
        return x;
      };
      const week = start(now);
      if (start(last.at) >= week) return null;
      let h = 2166136261;
      for (const ch of toLocalDateKey(week) + last.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      const due = new Date(week); due.setDate(due.getDate() + (h >>> 8) % 7); due.setHours(9, 0, 0, 0);
      return new Date(Math.max(due, new Date(last.at).getTime() + 4 * DAY_MS));
    }

    // Adds this week's card if it is time and there is something to say.
    function checkStory(now = new Date()) {
      if (state.isOverlayOnly) return null;
      const due = storyDueAt(now);
      if (!due || due > now) return null;
      const fact = pickStory(now);
      if (!fact) return null;
      const s = storyState();
      const card = { id: 'st' + now.getTime(), type: fact.type, subject: fact.subject, at: now.toISOString(), seen: false, data: fact.data };
      s.cards = [card, ...s.cards].slice(0, STORY_KEEP);
      saveDB();
      return card;
    }
