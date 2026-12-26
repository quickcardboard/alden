    // --- ALDEN'S INTRO AND TIPS ---
    // The intro shows once, on a new and empty install; Settings can replay it.
    // Tips come later, one per opening, when the thing they are about comes up.
    const WELCOME_TRIES = ['Dentist Friday 3pm', 'Buy milk', 'Slept really well'];
    const welcomeUI = { step: 0, steps: [], timer: null, copy: null, shown: 0, text: '', google: false, busy: false };
    const WELCOME_STEPS = {
      copy: {
        bg: '#8fd9f2', title: () => 'Welcome back!',
        text: () => `Google kept a copy of your entries from ${formatDate(welcomeUI.copy.exportedAt)}. Photos are not in it.`,
        art: () => alAt(120, 224, 1.45, alSit('star', { tail: false })) + alBox(214, 164, 84, 60) + alLine('M10 226H332'),
        main: () => [`Bring back ${welcomeUI.copy.entries.length} entries`, 'welcomeRestore()'],
        other: ['Start fresh', 'welcomeFresh()']
      },
      write: {
        bg: '#8fd8bb', title: () => 'Hi, I’m Alden', text: () => 'Write a line and I’ll sort it: a log of what happened, or a to-do with its day and time. Try one.',
        art: () => alAt(171, 153, 1.35, alSit(welcomeEyes(), { dy: 2.5 })),
        extra: () => `<div class="ql-wel-paper" aria-live="polite"><p id="welcome-typed"></p><p id="welcome-read"></p></div>`,
        below: () => `<div class="ql-wel-tries">${WELCOME_TRIES.map(t => `<button type="button" onclick="welcomeTry(${jsArg(t)})" aria-pressed="${welcomeUI.text === t}">${escapeHTML(t)}</button>`).join('')}</div>`
      },
      speak: {
        bg: '#ffc24b', title: () => 'Hold + to speak', text: () => 'Tap + to write. Hold it and talk instead, and I’ll write it down.',
        art: () => `<g transform="translate(6 -20)"><g class="al-bob"><path d="M150 34H296a20 20 0 0 1 20 20V84a20 20 0 0 1-20 20H190l-24 20 4-20H150a20 20 0 0 1-20-20V54a20 20 0 0 1 20-20Z" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4.5" stroke-linejoin="round"/>${alText(223, 77, 21, 700, 'call Sam tonight', 'text-anchor="middle"')}</g></g>`
          + alAt(92, 224, 1.3, alSit('wide')) + alLine('M10 226H332')
          + `<circle class="al-glow" cx="252" cy="186" r="46" fill="${AL_EYE}" opacity=".6"/><circle cx="252" cy="186" r="33" fill="var(--ql-accent)" stroke="${AL_INK}" stroke-width="4.5"/><path d="M252 172v28M238 186h28" stroke="var(--ql-accent-fg)" stroke-width="5.5" stroke-linecap="round"/>`
      },
      widget: {
        bg: '#a9b4ff', title: () => 'Put me on your home screen', text: () => 'The widget shows your day. Tick things off or add a line without opening the app.',
        art: () => alAt(250, 100, 1, alSit('happy', { tail: false }))
          + `<rect x="36" y="94" width="270" height="134" rx="22" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4.5"/>${alLine('M239 95v5M261 95v5', 11)}`
          + [['Water the plants', true], ['Pick up parcel', false], ['Dinner with Sam', false]].map(([t, done], i) => {
            const y = 124 + i * 36;
            return `<circle cx="64" cy="${y}" r="9.5" fill="${done ? AL_INK : 'none'}" stroke="${AL_INK}" stroke-width="3.5"/>${done ? alLight(`M59.5 ${y}l3.4 3.6 6-7`, 2.8) : ''}${alText(86, y + 6, 18, 600, t, done ? 'opacity=".5" text-decoration="line-through"' : '')}`;
          }).join(''),
        below: () => isNativeApp() ? `<button type="button" onclick="welcomeAddWidget()" class="ql-btn ql-btn-soft ql-wel-wide">Add the widget</button>` : ''
      },
      safe: {
        bg: '#ffe08a', title: () => 'Your days stay yours', text: () => 'No account, no ads. Everything is kept on this phone.',
        art: () => alAt(171, 190, 1.35, alSit('round', { tail: false })) + `<path d="M84 160H258V224H84Z" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4.5" stroke-linejoin="round"/>${alLine('M84 160l-22 15M258 160l22 15', 4.5)}` + alLine('M147 158v7M195 158v7', 13) + alLine('M10 226H332'),
        below: () => googleBackup.supported && !db.settings.googleCopyWaiting ? `<label class="ql-story-option ql-wel-google"><span>Keep a copy in my Google backup<small>${escapeHTML(googleBackupWords())}</small></span><input type="checkbox" ${welcomeUI.google ? 'checked' : ''} onchange="welcomeUI.google = this.checked" /></label>` : '',
        main: () => ['Start', 'closeWelcome()']
      }
    };

    const welcomeEyes = () => welcomeUI.text && welcomeUI.shown >= welcomeUI.text.length ? 'happy' : 'round';
    const isWelcomeOpen = () => !!document.getElementById('welcome-modal')?.classList.contains('is-open');

    // Boot, on the phone. Resolves true when the intro was opened.
    async function maybeWelcome() {
      if (!isNativeApp() || state.isOverlayOnly || storageProblem || db.settings.welcomeDone) return false;
      if (db.entries.length) { db.settings.welcomeDone = true; saveDB(); return false; } // used before there was an intro
      state.newHere = true;
      const copy = await readGoogleCopy();
      openWelcome(copy);
      return true;
    }

    function openWelcome(copy = null) {
      const modal = document.getElementById('welcome-modal');
      if (!modal) return;
      Object.assign(welcomeUI, { step: 0, copy, google: !!db.settings.googleBackup, steps: [...(copy ? ['copy'] : []), 'write', 'speak', 'widget', 'safe'] });
      hideAldenTip();
      modal.classList.add('is-open');
      showWelcomeStep(0);
    }

    function showWelcomeStep(i) {
      clearInterval(welcomeUI.timer);
      welcomeUI.step = Math.max(0, Math.min(welcomeUI.steps.length - 1, i));
      welcomeUI.text = ''; welcomeUI.shown = 0;
      renderWelcome();
      if (welcomeUI.steps[welcomeUI.step] === 'write') welcomeTry(WELCOME_TRIES[0]);
    }

    function renderWelcome() {
      const modal = document.getElementById('welcome-modal'), id = welcomeUI.steps[welcomeUI.step], s = WELCOME_STEPS[id];
      if (!modal || !s) return;
      const [label, action] = s.main ? s.main() : ['Next', 'welcomeNext()'];
      const dots = welcomeUI.steps.map((_, i) => `<i class="${i === welcomeUI.step ? 'is-on' : ''}"></i>`).join('');
      modal.innerHTML = `<div class="ql-story-page"><div class="ql-story-top"><span class="ql-wel-dots" role="img" aria-label="Step ${welcomeUI.step + 1} of ${welcomeUI.steps.length}">${dots}</span>${id === 'safe' || id === 'copy' ? '' : '<button type="button" onclick="closeWelcome()" class="ql-wel-skip">Skip</button>'}</div>
        <div class="ql-story-card ql-wel-card" style="background:${s.bg}"><svg class="al" viewBox="0 -40 342 290" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${s.art()}</svg>${s.extra ? s.extra() : ''}</div>
        <h2>${escapeHTML(s.title())}</h2><p class="ql-wel-text">${escapeHTML(s.text())}</p>${s.below ? s.below() : ''}
        <div class="ql-story-actions is-bottom">${s.other ? `<button type="button" onclick="${s.other[1]}" class="ql-btn ql-btn-quiet">${s.other[0]}</button>` : ''}<button type="button" onclick="${action}" class="ql-btn ql-btn-primary">${escapeHTML(label)}</button></div></div>`;
      renderWelcomeTyped();
    }

    // What the real parser makes of the line, typed out letter by letter.
    function welcomeTry(text) {
      clearInterval(welcomeUI.timer);
      welcomeUI.text = text;
      const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      welcomeUI.shown = still ? text.length : 0;
      renderWelcome();
      if (still) return;
      welcomeUI.timer = setInterval(() => {
        welcomeUI.shown++;
        const end = welcomeUI.shown >= text.length;
        if (end) { clearInterval(welcomeUI.timer); renderWelcome(); } else renderWelcomeTyped();
      }, 55);
    }

    function renderWelcomeTyped() {
      const line = document.getElementById('welcome-typed'), read = document.getElementById('welcome-read');
      if (!line || !read || welcomeUI.steps[welcomeUI.step] !== 'write') return;
      const text = welcomeUI.text, done = text && welcomeUI.shown >= text.length;
      if (!done) { line.innerHTML = `${escapeHTML(text.slice(0, welcomeUI.shown))}<b class="ql-wel-caret"></b>`; read.innerHTML = '&nbsp;'; return; }
      const p = parseEntry(text, makeComposerState('auto'));
      let at = 0, html = '';
      const ranges = p.matchedRanges.reduce((l, r) => { // "Friday" and "3pm" as one
        const last = l[l.length - 1];
        if (last && !text.slice(last.end, r.start).trim()) last.end = r.end; else l.push({ ...r });
        return l;
      }, []);
      ranges.forEach(r => { html += escapeHTML(text.slice(at, r.start)) + `<u>${escapeHTML(text.slice(r.start, r.end))}</u>`; at = r.end; });
      line.innerHTML = html + escapeHTML(text.slice(at));
      const when = p.type === 'todo' || p.isFuture ? (p.dateDetected ? `${formatDate(p.timestamp)}${p.hasTime ? ` · ${formatTime(p.timestamp)}` : ''}` : 'No date') : `Now · ${formatTime(new Date().toISOString())}`;
      read.innerHTML = `<b>${p.type === 'todo' ? 'To-do' : 'Log'}</b> ${escapeHTML(when)}`;
    }

    function welcomeNext() { triggerHaptic('light'); showWelcomeStep(welcomeUI.step + 1); }

    // Back goes a step back; on the first one it skips the intro.
    function welcomeBack() {
      if (welcomeUI.step > 0 && !(welcomeUI.copy && welcomeUI.step === 1)) showWelcomeStep(welcomeUI.step - 1);
      else if (welcomeUI.steps[welcomeUI.step] === 'copy') welcomeFresh();
      else closeWelcome();
    }

    async function welcomeAddWidget() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      let asked = false;
      try { asked = !!(await plugin.addWidget()).asked; } catch (e) {}
      if (!asked) showToast('Hold an empty spot on your home screen, tap Widgets, then find Alden', null, { duration: 6000 });
    }

    function welcomeRestore() {
      const copy = welcomeUI.copy;
      if (!copy || !applyRestoredBackupData(copy)) return;
      welcomeUI.google = true;
      closeWelcome();
    }

    // The copy is kept until the person decides about it in Settings.
    function welcomeFresh() {
      db.settings.googleCopyWaiting = true;
      saveDB();
      welcomeUI.copy = null;
      welcomeUI.steps.shift();
      showWelcomeStep(0);
    }

    function closeWelcome() {
      const modal = document.getElementById('welcome-modal');
      if (!modal || !isWelcomeOpen()) return;
      clearInterval(welcomeUI.timer);
      triggerHaptic('light');
      const seen = welcomeUI.steps[welcomeUI.step] === 'safe';
      modal.classList.remove('is-open');
      setTimeout(() => { if (!isWelcomeOpen()) modal.innerHTML = ''; }, 300);
      db.settings.welcomeDone = true;
      if (seen) (db.settings.tipsSeen = db.settings.tipsSeen || {}).speak = true;
      saveDB();
      if ((seen || welcomeUI.google) && welcomeUI.google !== !!db.settings.googleBackup) setGoogleBackup(welcomeUI.google);
      renderGoogleBackup();
      if (isNativeApp()) syncNativeNotifications();
    }

    // --- Tips: Alden looks in from below with one line ---
    const ALDEN_TIPS = {
      parsed: { text: words => `I read “${words}” as the date. If that’s wrong, tap it.` },
      exact: { text: () => 'Android may show your reminders a few minutes late. Want them on the minute?', action: 'Turn on', run: () => openExactAlarms() },
      speak: { text: () => 'Hands full? Hold the + button and talk. I’ll write it down.' },
      swipe: { text: () => 'Done with a to-do? Swipe it right. Swipe left to delete.' },
      backup: { text: () => 'You have a good few entries now. Want a copy somewhere safe?', action: 'Set up', run: () => openSettingsGroup('privacy') }
    };
    let aldenTipShown = null, aldenTipUsed = false;

    // One tip per opening, each only ever once.
    function aldenTip(id, arg) {
      const tip = ALDEN_TIPS[id], box = document.getElementById('alden-tip'), seen = db.settings.tipsSeen || {};
      if (!tip || !box || savedCard || aldenTipUsed || seen[id] || state.isOverlayOnly || storageProblem || isWelcomeOpen() || isStoryOpen()) return false;
      aldenTipUsed = true;
      aldenTipShown = id;
      db.settings.tipsSeen = { ...seen, [id]: true };
      saveDB();
      box.innerHTML = `<svg class="al" viewBox="-46 -66 92 92" style="background:${aldenTones(db.settings.customAccent).bg}" aria-hidden="true"><g class="al-peek">${alAt(0, 26, 1, alHead(id === 'exact' ? 'wide' : 'round'))}</g></svg><div><p>${escapeHTML(tip.text(arg))}</p><div class="ql-tip-actions">${tip.action ? `<button type="button" onclick="runAldenTip()" class="ql-btn ql-btn-primary ql-btn-sm">${tip.action}</button>` : ''}<button type="button" onclick="hideAldenTip()" class="ql-btn ql-btn-quiet ql-btn-sm">${tip.action ? 'Not now' : 'Got it'}</button></div></div>`;
      box.classList.add('is-shown');
      return true;
    }
    function hideAldenTip() {
      aldenTipShown = null;
      document.getElementById('alden-tip')?.classList.remove('is-shown');
    }
    function runAldenTip() {
      const tip = ALDEN_TIPS[aldenTipShown];
      hideAldenTip();
      if (tip && tip.run) tip.run();
    }

    // After opening. "Notifications are off" matters more: then the tip waits.
    function showOpeningTip() {
      if (!isNativeApp() || !db.entries.length || (state.notifPermission && state.notifPermission !== 'granted')) return;
      const s = db.settings, todos = db.entries.filter(e => e.type === 'todo' && !e.archived).length;
      if (state.exactReminders === false && state.remindersWaiting && aldenTip('exact')) return;
      if (!s.holdToSpeakTip && aldenTip('speak')) return;
      if (todos >= 2 && s.gesturesEnabled !== false && aldenTip('swipe')) return;
      if (db.entries.length >= 20 && !s.backupFolderName && !s.googleBackup) aldenTip('backup');
    }

    // The first time a date is read in the app's own field, once typing pauses.
    let parsedTipTimer = null;
    function noteParsedForTip(text, ranges) {
      clearTimeout(parsedTipTimer);
      if (!ranges.length || aldenTipUsed || (db.settings.tipsSeen || {}).parsed || db.settings.parsedTapHintSeen) return;
      const words = text.slice(ranges[0].start, ranges[0].end).trim();
      if (words) parsedTipTimer = setTimeout(() => aldenTip('parsed', words), 900);
    }

    function openExactAlarms() {
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      return Promise.resolve(plugin && plugin.openExactAlarmSettings()).catch(() => showToast('Android has no settings page for this'));
    }

    function openSettingsGroup(name) {
      setAppTab('export');
      const group = document.querySelector(`[data-settings-group="${name}"]`);
      if (!group) return;
      group.open = true;
      setTimeout(() => group.scrollIntoView({ block: 'start' }), 60);
    }
