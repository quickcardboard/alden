    // --- ALDEN'S CARDS: THE BUTTON, THE SCREEN, SHARING ---
    const storyUI = { cardId: null, moodDay: null, view: 'report', hide: true, busy: false };

    // Bottom right: Alden peeks over the rim, with a dot when a card is new.
    function renderAldenButton() {
      const btn = document.getElementById('app-story-btn');
      if (!btn) return;
      const top = storyCards()[0], fresh = !!top && !top.seen;
      const [x, y, k] = alden().peek;
      btn.setAttribute('aria-label', fresh ? 'Alden’s cards, new card ready' : 'Alden’s cards');
      btn.innerHTML = `<svg viewBox="0 0 52 66" aria-hidden="true"><circle cx="26" cy="40" r="25" fill="${AL_EYE}" stroke="var(--card-border)"/>`
        + `<clipPath id="al-rim"><path d="M0 0H52V40A26 26 0 0 1 48 54H4A26 26 0 0 1 0 40Z"/></clipPath><g clip-path="url(#al-rim)"><g${fresh ? ' class="al-peek"' : ''}>${alAt(x, y, k, alSit('round', { tail: false }))}</g></g>`
        + `<path d="M7 54H45" stroke="var(--ql-accent)" stroke-width="3.5" stroke-linecap="round"/>${alLine('M17 53v2M35 53v2', 7)}</svg>`
        + (fresh ? '<span class="ql-story-dot"></span>' : '');
    }

    function refreshStory() {
      checkStory();
      renderAldenButton();
    }

    const isStoryOpen = () => !!document.getElementById('story-modal')?.classList.contains('is-open');
    const currentStory = () => storyCards().find(c => c.id === storyUI.cardId) || storyCards()[0] || null;

    function openStory() {
      triggerHaptic('light');
      checkStory();
      const top = storyCards()[0];
      storyUI.cardId = top ? top.id : null;
      storyUI.view = 'report';
      storyUI.moodDay = null;
      if (top && !top.seen) { top.seen = true; saveDB(); }
      renderAldenButton();
      renderStory();
      document.getElementById('story-modal').classList.add('is-open');
      if (top && top.type === 'photo' && !storyPhotoSrc(top.data.entryId)) idbHydratePhotos().then(() => { if (isStoryOpen()) renderStory(); });
      // Line breaks were measured before the card font arrived the first time.
      try {
        if (document.fonts && !document.fonts.check('800 34px Gabarito')) {
          Promise.all(['500 16px', '700 22px', '800 34px'].map(f => document.fonts.load(`${f} Gabarito`))).then(() => { if (isStoryOpen()) renderStory(); }).catch(() => {});
        }
      } catch (e) {}
    }

    function closeStory() {
      const modal = document.getElementById('story-modal');
      if (!modal || !modal.classList.contains('is-open')) return;
      modal.classList.remove('is-open');
      setTimeout(() => { if (!isStoryOpen()) modal.innerHTML = ''; }, 300); // stops its animations
    }

    // Back: from the share preview to the card, from the card to the app.
    function storyBack() {
      if (storyUI.view === 'share') { storyUI.view = 'report'; renderStory(); } else closeStory();
    }

    function showStory(id) {
      triggerHaptic('light');
      storyUI.cardId = id;
      const card = currentStory();
      if (card && !card.seen) { card.seen = true; saveDB(); renderAldenButton(); }
      renderStory(true);
    }

    function openStoryShare() {
      triggerHaptic('light');
      storyUI.view = 'share';
      storyUI.hide = true;
      renderStory();
    }

    function setStoryHide(on) { storyUI.hide = !!on; renderStory(); }

    function setStoryMood(mood) {
      const card = currentStory();
      if (!card || card.type !== 'mood' || card.data.week) return;
      triggerHaptic('light');
      storyState().moods[card.id] = mood;
      saveDB();
      renderStory();
    }

    // --- What some cards can do besides being shared ---
    const cardEntry = type => { const c = currentStory(); return c && c.type === type ? db.entries.find(e => e.id === c.data.entryId) : null; };
    function openSavedLink() {
      const e = cardEntry('saved'), link = e && (e.text.match(/https?:\/\/[^\s<>"]+/i) || [])[0];
      if (link) window.open(link, '_blank', 'noopener,noreferrer');
    }
    function letSavedGo() {
      const e = cardEntry('saved');
      if (!e) return;
      deleteEntry(e.id); // with Undo; its card goes and comes back with it
      renderStory();
    }
    function pickAnotherPhoto() {
      const card = currentStory();
      if (!card || card.type !== 'photo') return;
      const photos = monthPhotos(card.data.month), i = photos.findIndex(p => p.e.id === card.data.entryId);
      if (photos.length < 2) return;
      triggerHaptic('light');
      card.data = photoData(photos[(i + 1) % photos.length], card.data.month, storyMoments(new Date()));
      saveDB();
      renderStory();
    }
    function storyExtraHTML(card) {
      const btn = (fn, label) => `<button type="button" onclick="${fn}()" class="ql-btn ql-btn-quiet">${label}</button>`;
      const row = card.type === 'saved' ? btn('openSavedLink', 'Open') + btn('letSavedGo', 'Let it go')
        : card.type === 'photo' && monthPhotos(card.data.month).length > 1 ? btn('pickAnotherPhoto', 'Pick another') : '';
      return row ? `<div class="ql-story-actions">${row}</div>` : '';
    }

    function toggleStoryFewer() {
      const card = currentStory(), fewer = storyState().fewer;
      if (!card) return;
      triggerHaptic('light');
      if (fewer[card.type]) delete fewer[card.type]; else fewer[card.type] = true;
      saveDB();
      renderStory();
    }

    const storyMoodButtons = card => `<div class="ql-story-moods">${STORY_MOODS.map(([name, eyes], i) => {
      const on = storyMoodOf(card) === i;
      return `<button type="button" aria-label="${name}" aria-pressed="${on}" class="${on ? 'is-on' : ''}" onclick="setStoryMood(${i})"><svg viewBox="-58 -68 116 88" aria-hidden="true">${alHead(eyes)}</svg></button>`;
    }).join('')}</div>`;

    // Today's mood: always here, never asked for. No dot, no reminder, and a day
    // without one stays an empty ring. A tap saves; the same face again clears it.
    function setDayMood(mood) {
      const days = storyState().days, key = storyUI.moodDay || toLocalDateKey(new Date());
      triggerHaptic('light');
      if (dayMood(key) === mood) delete days[key]; else days[key] = mood;
      saveDB();
      renderStory();
    }

    function pickMoodDay(key) {
      triggerHaptic('light');
      storyUI.moodDay = key;
      renderStory();
    }

    function moodPanelHTML() {
      const week = moodWeek(), today = week[6].key;
      if (!week.some(x => x.key === storyUI.moodDay)) storyUI.moodDay = null; // the day changed while open
      const key = storyUI.moodDay || today, picked = week.find(x => x.key === key), mood = picked.mood;
      const face = eyes => `<svg viewBox="-58 -68 116 88" aria-hidden="true">${alHead(eyes)}</svg>`;
      return `<section class="ql-mood" aria-label="Mood"><div class="ql-mood-head"><b>Mood</b><span>${key === today ? 'Today' : picked.d}${mood === undefined ? '' : ` · ${STORY_MOODS[mood][0]}`}</span></div>
        <div class="ql-mood-faces">${STORY_MOODS.map(([name, eyes], i) => `<button type="button" aria-label="${name}" aria-pressed="${mood === i}" class="${mood === i ? 'is-on' : ''}" onclick="setDayMood(${i})">${face(eyes)}</button>`).join('')}</div>
        <div class="ql-mood-week">${week.map(x => `<button type="button" onclick="pickMoodDay('${x.key}')" aria-pressed="${x.key === key}" aria-label="${x.key === today ? 'Today' : x.d}: ${x.mood === undefined ? 'nothing logged' : STORY_MOODS[x.mood][0]}" class="${x.key === key ? 'is-on' : ''}">${x.mood === undefined ? '<i></i>' : face(STORY_MOODS[x.mood][1])}<span>${x.d[0]}</span></button>`).join('')}</div></section>`;
    }

    function renderStory(pop = false) {
      const modal = document.getElementById('story-modal');
      if (!modal) return;
      const card = currentStory();
      const close = `<button type="button" onclick="closeStory()" class="ql-icon-btn" aria-label="Close"><svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
      if (!card) {
        modal.innerHTML = `<div class="ql-story-page"><div class="ql-story-top"><h2>Alden</h2>${close}</div>${moodPanelHTML()}
          <div class="ql-story-empty"><svg class="al" viewBox="-70 -110 140 134" aria-hidden="true"><circle cx="0" cy="-42" r="62" fill="#8fd8bb"/>${alNap()}<path d="M-66 1H66" stroke="#1d2a28" stroke-width="5" stroke-linecap="round"/></svg>
          <p>Nothing to show yet.</p><p class="ql-story-note">Keep logging. When something stands out, Alden makes a card of it, at most one a week.</p></div></div>`;
        return;
      }
      const picture = hide => `<div class="ql-story-card${pop ? ' is-pop' : ''}">${storyCardSVG(card, { hide })}${card.type === 'mood' && !card.data.week && storyUI.view === 'report' ? storyMoodButtons(card) : ''}</div>`;
      if (storyUI.view === 'share') {
        const names = storyHasNames(card);
        modal.innerHTML = `<div class="ql-story-page"><div class="ql-story-top"><h2>Share this card</h2></div>${picture(names && storyUI.hide)}
          ${names ? `<label class="ql-story-option">Hide names<input type="checkbox" ${storyUI.hide ? 'checked' : ''} onchange="setStoryHide(this.checked)" /></label>` : ''}
          <p class="ql-story-note">Shared as a picture. Nothing leaves your phone until you tap Share picture.</p>
          <div class="ql-story-actions is-bottom"><button type="button" onclick="storyBack()" class="ql-btn ql-btn-quiet">Cancel</button><button type="button" id="story-share-btn" onclick="shareStory()" class="ql-btn ql-btn-primary">Share picture</button></div></div>`;
        return;
      }
      const past = storyCards().filter(c => c.id !== card.id).slice(0, 3);
      const day = c => storyDay(c.at, { weekday: 'short', month: 'short', day: 'numeric' });
      modal.innerHTML = `<div class="ql-story-page"><div class="ql-story-top"><h2>Alden</h2>${close}</div>${moodPanelHTML()}<h3>Card of ${day(card)}</h3>${picture(false)}${storyExtraHTML(card)}
        <div class="ql-story-actions"><button type="button" onclick="openStoryShare()" class="ql-btn ql-btn-primary">Share</button><button type="button" onclick="toggleStoryFewer()" aria-pressed="${!!storyState().fewer[card.type]}" class="ql-btn ql-btn-quiet">${storyState().fewer[card.type] ? 'Got it, fewer' : 'Fewer like this'}</button></div>
        ${past.length ? `<h3>Other cards</h3><div class="ql-story-past">${past.map(c => `<button type="button" onclick="showStory(${jsArg(c.id)})" style="background:${STORY_CARDS[c.type].bg}"><b>${escapeHTML(STORY_CARDS[c.type].short(c.data))}</b>${storyThumbSVG(c)}<span>${day(c)}</span></button>`).join('')}</div>` : ''}</div>`;
    }

    // --- Sharing: the same SVG, drawn to a PNG on the phone ---
    let _storyFont = null;
    async function storyFontStyle() {
      if (_storyFont === null) {
        try {
          const buf = new Uint8Array(await (await fetch('Gabarito.woff2')).arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
          _storyFont = `<style>@font-face{font-family:Gabarito;font-weight:400 900;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}</style>`;
        } catch (e) { return ''; } // e.g. opened as a file: the picture falls back to a system font
      }
      return _storyFont;
    }

    async function storyPicture(card, hide) {
      const svg = storyCardSVG(card, { hide, style: await storyFontStyle(), width: 1026, height: 1320 });
      const img = new Image();
      await new Promise((ok, no) => {
        img.onload = ok; img.onerror = () => no(new Error('picture'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
      const cv = document.createElement('canvas');
      cv.width = 1026; cv.height = 1320;
      cv.getContext('2d').drawImage(img, 0, 0, 1026, 1320);
      return cv.toDataURL('image/png');
    }

    async function shareStory() {
      const card = currentStory();
      if (!card || storyUI.busy) return;
      storyUI.busy = true;
      const btn = document.getElementById('story-share-btn');
      if (btn) btn.disabled = true;
      try {
        const png = await storyPicture(card, storyHasNames(card) && storyUI.hide);
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (isNativeApp()) {
          if (!plugin || typeof plugin.shareImage !== 'function') throw new Error('no share');
          await plugin.shareImage({ data: png.slice(png.indexOf(',') + 1) });
        } else {
          const a = document.createElement('a');
          a.href = png; a.download = 'alden-card.png'; a.click();
          showToast('Picture saved');
        }
      } catch (e) {
        showToast('Could not make the picture. Please try again.');
      } finally {
        storyUI.busy = false;
        const now = document.getElementById('story-share-btn');
        if (now) now.disabled = false;
      }
    }

    // --- Cat or puppy (Settings, Appearance) ---
    function setAldenCharacter(kind) {
      db.settings.aldenCharacter = Object.hasOwn(ALDENS, kind) ? kind : 'cat';
      triggerHaptic('light');
      saveDB();
      syncAldenCharacterUI();
    }

    function syncAldenCharacterUI() {
      const wrap = document.getElementById('alden-character-controls');
      if (wrap) setSegActive(wrap.querySelectorAll('[data-alden]'), b => b.dataset.alden === aldenKind());
      renderAldenButton();
      renderWidgetLogo();
    }

    // --- The + button: tap to write, hold to speak ---
    let fabTimer = null, fabHeld = false;
    function fabDown(e) {
      fabHeld = false;
      clearTimeout(fabTimer);
      if (e && e.button > 0) return;
      const btn = document.getElementById('app-new-btn');
      btn?.classList.add('is-pressed');
      fabTimer = setTimeout(() => { fabHeld = true; btn?.classList.remove('is-pressed'); triggerHaptic('medium'); voiceButton = btn; quickVoice(); voiceButton = null; }, 420);
    }
    function fabUp() { clearTimeout(fabTimer); document.getElementById('app-new-btn')?.classList.remove('is-pressed'); }
    function fabClick() {
      fabUp();
      if (fabHeld) { fabHeld = false; return; } // the finger lifting after a hold
      toggleInlineComposer();
    }
