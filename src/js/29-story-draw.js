    // --- ALDEN'S CARDS: DRAWING ---
    // Every card is one SVG string, text included, so what is on screen is
    // exactly what gets shared. Colours are fixed on purpose: a card is a
    // picture, the same in light and dark mode. Movement: 08-story.css (al-*).
    // Alden is always drawn from the front, with eyes only (no mouth or nose).
    const AL_INK = '#1d2a28', AL_EYE = '#fffaf0';
    const AL_FONT = "Gabarito, 'Trebuchet MS', sans-serif";

    const alLine = (d, w = 5, x = '') => `<path d="${d}" fill="none" stroke="${AL_INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
    const alLight = (d, w) => `<path d="${d}" fill="none" stroke="${AL_EYE}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const alShape = d => `<path d="${d}" fill="${AL_INK}" stroke="${AL_INK}" stroke-width="7" stroke-linejoin="round"/>`;
    const alAt = (x, y, k, g) => `<g transform="translate(${x} ${y}) scale(${k})">${g}</g>`;
    const alFlip = g => `<g transform="scale(-1 1)">${g}</g>`;
    const alText = (x, y, size, weight, t, extra = '') => `<text x="${x}" y="${y}" font-family="${AL_FONT}" font-size="${size}" font-weight="${weight}" fill="${AL_INK}" ${extra}>${escapeHTML(t)}</text>`;

    // One eye. Kinds: round, slit, half, side, cross, worried, wide, happy,
    // sleep, squeeze, wink, star.
    function alEye(x, y, kind, dx = 0, dy = 0, r = 9.4) {
      const sd = x < 0 ? -1 : 1, q = r * .72, w = r * .36, f = n => n.toFixed(1);
      if (kind === 'wink') kind = sd < 0 ? 'round' : 'happy';
      if (kind === 'happy') return alLight(`M${f(x - q)} ${f(y + q * .4)}q${f(q)} ${f(-q * 1.6)} ${f(2 * q)} 0`, w);
      if (kind === 'sleep') return alLight(`M${f(x - q)} ${f(y)}q${f(q)} ${f(q)} ${f(2 * q)} 0`, w);
      if (kind === 'squeeze') return alLight(`M${f(x + sd * q * .8)} ${f(y - q * .8)}L${f(x - sd * q * .8)} ${f(y)}L${f(x + sd * q * .8)} ${f(y + q * .8)}`, w);
      if (kind === 'star') {
        const R = r * 1.2, k = R * .2;
        return `<path d="M${x} ${f(y - R)}Q${f(x + k)} ${f(y - k)} ${f(x + R)} ${y}Q${f(x + k)} ${f(y + k)} ${x} ${f(y + R)}Q${f(x - k)} ${f(y + k)} ${f(x - R)} ${y}Q${f(x - k)} ${f(y - k)} ${x} ${f(y - R)}Z" fill="${AL_EYE}" stroke="${AL_EYE}" stroke-width="${f(r * .2)}" stroke-linejoin="round"/>`;
      }
      const c = (a, b, R, fill) => `<circle cx="${f(a)}" cy="${f(b)}" r="${f(R)}" fill="${fill}"/>`;
      if (kind === 'wide') return c(x, y, r * 1.14, AL_EYE) + c(x + dx, y + dy, r * .34, AL_INK);
      if (kind === 'slit') return c(x, y, r, AL_EYE) + `<ellipse cx="${x + dx}" cy="${y}" rx="${f(r * .24)}" ry="${f(r * .78)}" fill="${AL_INK}"/>`;
      if (kind === 'side') { dx = r * .42; dy = 0; }
      const lid = { half: [-.12, -.12], side: [-.45, -.45], cross: [-.9, -.02], worried: [-.02, -.9] }[kind];
      const pupil = { side: .58, half: .5, cross: .52, worried: .56 }[kind] || .74;
      let e = c(x, y, r, AL_EYE) + c(x + dx, y + dy + (lid && kind !== 'side' ? r * .3 : 0), r * pupil, AL_INK);
      if (kind === 'round') e += c(x + dx + r * .26, y + dy - r * .26, r * .26, AL_EYE);
      if (lid) {
        const xo = x + sd * r * 1.15, xi = x - sd * r * 1.15;
        e += `<path d="M${f(xo)} ${f(y - r * 1.2)}L${f(xi)} ${f(y - r * 1.2)}L${f(xi)} ${f(y + lid[1] * r)}L${f(xo)} ${f(y + lid[0] * r)}Z" fill="${AL_INK}"/>`;
      }
      return e;
    }

    function alFace(kind, y = -59, dx = 1.3, dy = 0) {
      const e = alEye(-13.5, y, kind, dx, dy) + alEye(13.5, y, kind, dx, dy);
      return ['happy', 'sleep', 'squeeze', 'star', 'wink'].includes(kind) ? e : `<g class="al-blink">${e}</g>`;
    }

    const PUP_EAR = alShape('M-20 -88C-38 -96 -52 -80 -50 -58C-49 -44 -36 -44 -33 -56L-27 -76Z') + alLight('M-27 -80C-33 -72 -30 -62 -34 -54', 2.6);
    const PUP_EARS = PUP_EAR + alFlip(PUP_EAR);

    // The two characters. Same poses, same eyes; only shapes differ.
    const ALDENS = {
      cat: {
        label: 'Cat',
        sit: alShape('M-36 -3C-42 -40 -28 -46 -28 -60V-97L-13 -83H13L28 -97V-60C28 -46 42 -40 36 -3Z'),
        tail: `<g transform="translate(30 -8)"><g class="al-tail">${alLine('M0 0C26 6 14 34 20 46C24 54 32 52 34 46', 9)}</g></g>`,
        loaf: alShape('M-46 -3C-52 -30 -40 -40 -28 -44V-76L-13 -62H13L28 -76V-44C40 -40 52 -30 46 -3Z'),
        head: alShape('M-30 -18V-52L-14 -38H14L30 -52V-18C30 2 16 6 0 6S-30 2 -30 -18Z'),
        peek: [26, 72, .5]
      },
      puppy: {
        label: 'Puppy',
        sit: alShape('M-34 -3C-38 -28 -27 -36 -25 -42C-36 -60 -30 -92 0 -92S36 -60 25 -42C27 -36 38 -28 34 -3Z') + PUP_EARS,
        tail: `<g transform="translate(28 -10)"><g class="al-wag">${alLine('M0 0C16 0 24 -10 24 -26', 10)}</g></g>`,
        loaf: alShape('M-46 -3C-50 -24 -40 -30 -28 -32C-32 -54 -24 -70 0 -70S32 -54 28 -32C40 -30 50 -24 46 -3Z') + `<g transform="translate(0 22)">${PUP_EARS}</g>`,
        head: alShape('M0 -50C22 -50 31 -34 31 -18C31 0 18 6 0 6S-31 0 -31 -18C-31 -34 -22 -50 0 -50Z') + `<g transform="translate(0 42)">${PUP_EARS}</g>`,
        peek: [26, 64, .41]
      }
    };
    const aldenKind = () => Object.hasOwn(ALDENS, db.settings.aldenCharacter) ? db.settings.aldenCharacter : 'cat';
    const alden = () => ALDENS[aldenKind()];

    const alSit = (eyes, { tail = true, dy = 0 } = {}) => (tail ? alden().tail : '') + alden().sit + alFace(eyes, -59, 1.3, dy) + alLight('M-9 -3v-8M9 -3v-8', 2.4);
    const alNap = () => `<g class="al-breathe">${alden().loaf}${alFace('sleep', -37)}</g>`;
    const alHead = eyes => alden().head + alEye(-13.5, -17, eyes, 1.1) + alEye(13.5, -17, eyes, 1.1);
    // Running towards you: the body bounds while two front paws take turns.
    const alRun = eyes => `<g class="al-bound">${alAt(0, -9, 1, alden().tail + alden().sit + alFace(eyes))}</g>`
      + [-15, 15].map((x, i) => `<g class="al-step${i ? ' al-late' : ''}">${alLine(`M${x} -13v8`, 14)}</g>`).join('');
    const alBox = (x, y, w, h) => `<path d="M${x} ${y}h${w}v${h}h-${w}z" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4.5" stroke-linejoin="round"/>${alLine(`M${x} ${y}l-12 10M${x + w} ${y}l12 10`, 4.5)}`;
    const alSun = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${AL_INK}" stroke-width="4"/>`;

    // --- The widget's button: the chosen character on a light tone of the theme ---
    // Alden is dark, so the accent itself would hide the cat.
    function aldenTones(hex) {
      const c = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#4d7c6f';
      const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
      const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
      const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      const tone = (S, L) => '#' + [0, 8, 4].map(n => {
        const k = (n + h * 2) % 12;
        return Math.round(255 * (L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
      }).join('');
      const sat = s < .08 ? s : Math.min(.8, Math.max(.48, s)); // greys stay grey
      // Blues and purples look darker than greens: lighten until Alden stands out.
      const bright = t => [1, 3, 5].reduce((sum, i, n) => sum + [.2126, .7152, .0722][n] * (parseInt(t.slice(i, i + 2), 16) / 255) ** 2.2, 0);
      let L = .72;
      while (L < .9 && bright(tone(sat, L)) < .42) L += .02;
      return { bg: tone(sat, L), ground: tone(sat * .85, L - .16) };
    }

    function aldenLogoData(hex) {
      const t = aldenTones(hex);
      return { character: aldenKind(), logoBg: t.bg, logoGround: t.ground };
    }

    // The desktop preview's copy of ic_widget_cat / ic_widget_puppy.
    function renderWidgetLogo() {
      const btn = document.getElementById('widget-open-app-btn');
      if (!btn) return;
      const t = aldenTones(db.settings.customAccent), k = aldenKind() === 'puppy' ? .6 : .72;
      btn.innerHTML = `<svg class="w-full h-full" viewBox="18 18 72 72" aria-hidden="true"><path d="M0 0H108V108H0Z" fill="${t.bg}"/><path d="M0 76H108V108H0Z" fill="${t.ground}"/>`
        + `<clipPath id="al-wl"><path d="M0 0H108V77H0Z"/></clipPath><g clip-path="url(#al-wl)">${alAt(54, 76 + 38 * k, k, alSit('round', { tail: false }))}</g>${alLine('M0 76H108')}${alLine(`M${54 - 15 * k} 76v3.5M${54 + 15 * k} 76v3.5`, 9)}</svg>`;
    }

    // --- Text that wraps, inside an SVG ---
    let _alMeasure = null;
    function alWidth(text, size, weight) {
      if (_alMeasure === null) {
        const cv = document.createElement('canvas');
        _alMeasure = (cv && typeof cv.getContext === 'function' && cv.getContext('2d')) || false;
      }
      if (!_alMeasure) return text.length * size * .52;
      _alMeasure.font = `${weight} ${size}px ${AL_FONT}`;
      return _alMeasure.measureText(text).width;
    }

    function alWrap(text, size, weight, max, maxLines) {
      const lines = [];
      let line = '';
      const words = String(text).split(/\s+/).filter(Boolean).flatMap(w => {
        const parts = [];
        while (alWidth(w, size, weight) > max && w.length > 1) { // one word wider than the card
          let n = w.length - 1;
          while (n > 1 && alWidth(w.slice(0, n), size, weight) > max) n--;
          parts.push(w.slice(0, n)); w = w.slice(n);
        }
        return [...parts, w];
      });
      words.forEach(w => {
        const next = line ? `${line} ${w}` : w;
        if (line && alWidth(next, size, weight) > max) { lines.push(line); line = w; } else line = next;
      });
      if (line) lines.push(line);
      if (lines.length > maxLines) {
        lines.length = maxLines;
        lines[maxLines - 1] = lines[maxLines - 1].replace(/\W*\s?\S*$/, m => m.length > 14 ? m.slice(0, -2) : '') + '…';
      }
      return lines;
    }

    // Lines of about equal length: the narrowest width that adds no line.
    function alBalance(text, size, weight, max) {
      const best = alWrap(text, size, weight, max, 99);
      for (let w = max - 12; w > max / 2; w -= 12) {
        const next = alWrap(text, size, weight, w, 99);
        if (next.length > best.length) break;
        best.splice(0, best.length, ...next);
      }
      return best;
    }

    function alHeading(title, sub, max = 296) {
      let size = 34, lines = alBalance(title, 34, 800, max);
      if (lines.length > 2) { size = 28; lines = alWrap(title, 28, 800, max, 3); }
      const step = Math.round(size * 1.03);
      let y = 24 + Math.round(size * .86);
      let out = lines.map((l, i) => alText(24, y + i * step, size, 800, l, 'letter-spacing="-0.5"')).join('');
      y += (lines.length - 1) * step + 28;
      return out + alWrap(sub, 16, 500, 296, 2).map((l, i) => alText(24, y + i * 20, 16, 500, l)).join('');
    }

    // --- The cards ---
    // Each entry: bg, short (label on the small card), title/sub, scene, thumb.
    // `hide` replaces names, for sharing.
    const alTag = d => d.tag ? `#${String(d.tag).replace(/^#/, '')}` : '';
    const alNum = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || 0));
    const alWaves = y => `M0 ${y}` + 'q28.5 -20 57 0t57 0'.repeat(5);

    const STORY_CARDS = {
      mentions: {
        bg: '#a9b4ff',
        title: (d, hide) => `${hide && d.isName ? 'Someone' : d.who} came up ${storyNumber(d.count)} times.`,
        sub: d => d.around ? `Lately, mostly around ${d.around}.` : 'In the last four weeks.',
        short: d => `${d.who} ×${d.count}`,
        hasNames: d => !!d.isName || (d.words || []).some(w => w && w.name),
        scene(d, hide) {
          const spots = [[62, 232, 30], [122, 196, 34], [188, 214, 30], [246, 186, 32], [290, 240, 28]];
          const fills = ['#fff3d6', '#ffc24b', '#fffaf0', '#ff9c82', '#ffe08a'];
          const words = (Array.isArray(d.words) ? d.words : []).filter(w => w && w.t && !(hide && w.name)).slice(0, 5);
          const use = [[1, 2, 3], [2], [1, 3], [1, 2, 3], [0, 1, 3, 4], [0, 1, 2, 3, 4]][words.length];
          const balloons = use.map((n, i) => {
            const [x, y, r] = spots[n], t = words[i] ? String(words[i].t) : '';
            const size = Math.min(15, 15 * (r * 1.66) / Math.max(1, alWidth(t, 15, 700)));
            return alLine(`M${x} ${y + r}Q${Math.round((x + 176) / 2)} ${y + r + 44} 176 312`, 2.5)
              + `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${(r * 1.12).toFixed(1)}" fill="${fills[n]}" stroke="${AL_INK}" stroke-width="4"/>`
              + (t ? alText(x, y + 5, size.toFixed(1), 700, t, 'text-anchor="middle"') : '');
          }).join('');
          return alLine('M-5 424H347') + `<g class="al-bob">${balloons}${alLine('M136 370L176 312L216 370', 3)}${alAt(176, 394, .74, alSit('happy', { tail: false }))}${alBox(136, 370, 80, 40)}${alLine('M160 369v5M192 369v5', 10)}</g>`;
        },
        thumb: () => alLine('M0 56H107M53 26L34 6M53 26V2M53 26L74 6', 3) + alAt(53, 55, .36, alSit('happy', { tail: false }))
      },

      busiest: {
        bg: '#ffc24b',
        title: d => `${d.day} was a tower.`,
        sub: d => `${d.count} of your ${d.total} entries, in one day.`,
        short: () => 'A tall day',
        scene(d) {
          const days = (Array.isArray(d.days) ? d.days : []).slice(0, 7), max = Math.max(1, ...days.map(x => alNum(x && x.n, 0, 9999)));
          const big = alNum(d.big, 0, 6);
          return alLine('M-5 392H347') + days.map((day, i) => {
            const x = 39 + i * 44, n = alNum(day.n, 0, 9999), dots = n ? Math.max(1, max > 9 ? Math.round(n * 9 / max) : n) : 0;
            const stack = Array.from({ length: dots }, (_, j) => `<circle cx="${x}" cy="${379 - j * 18}" r="8" fill="${i === big ? AL_EYE : AL_INK}" stroke="${AL_INK}" stroke-width="3"/>`).join('');
            const top = i === big ? alAt(x, 387 - dots * 18, .66, alSit('wide', { tail: i < 6, dy: 3 })) : '';
            return `<g${i === big ? ' class="al-wob"' : ''}>${stack}${top}</g>` + alText(x, 414, 16, 700, day.d, 'text-anchor="middle"');
          }).join('');
        },
        thumb: () => alLine('M0 56H107M53 54V34', 3) + alAt(53, 35, .36, alSit('wide'))
      },

      streak: {
        bg: '#8fd8bb',
        title: d => `${capFirst(storyNumber(d.count))} ${d.unit === 'day' ? 'days' : 'weeks'}, still ${d.ing || 'going'}.`,
        sub(d) {
          const since = storyDay(d.since, { month: 'long', day: 'numeric' });
          if (d.unit === 'day') return `You wrote something every day since ${since}.`;
          return d.tag ? `${alTag(d)} every week since ${since}.` : `A ${d.noun} every week since ${since}.`;
        },
        short: d => `Still ${d.ing || 'going'}`,
        scene() {
          const hy = x => 352 - 20 * Math.cos(2 * Math.PI * (x - 140) / 171);
          let hill = 'M0 ' + hy(0).toFixed(1);
          for (let x = 6; x < 690; x += 6) hill += `L${x} ${hy(x).toFixed(1)}`;
          const colours = ['#ff9c82', '#ffe08a', '#fffaf0', '#a9b4ff'];
          const flags = [40, 125, 210, 296, 382, 467, 552, 638].map((x, i) => {
            const y = Math.round(hy(x));
            return alLine(`M${x} ${y}v-34`, 4) + `<path d="M${x} ${y - 34}l20 8-20 8z" fill="${colours[i % 4]}" stroke="${AL_INK}" stroke-width="3" stroke-linejoin="round"/>`;
          }).join('');
          return alSun(270, 196, 30, '#ffe08a') + `<g class="al-ground"><path d="${hill}V440H0Z" fill="#5fbd99"/>${alLine(hill)}${flags}</g><g class="al-ride">${alAt(136, 334, .86, alRun('cross'))}</g>`;
        },
        thumb: () => alLine('M0 54Q27 30 54 46T107 46', 3) + alAt(40, 41, .36, alSit('cross'))
      },

      idea: {
        bg: '#ffe08a',
        titleWidth: 226, // left of the lamp's cord
        title(d) {
          const at = new Date(d.at);
          return d.late ? `You wrote this at ${at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: db.settings.timeFormat !== '24h' }).toLowerCase()}.` : `You wrote this on ${storyDay(at, { weekday: 'long' })}.`;
        },
        sub: d => d.late ? 'Still good in daylight.' : 'Worth another look.',
        short: d => d.late ? 'A late idea' : 'A good idea',
        hasNames: d => (d.names || []).length > 0,
        scene(d, hide) {
          let quote = String(d.text || '');
          if (hide) (d.names || []).forEach(n => { quote = quote.replace(storyNameRe(String(n)), 'someone'); });
          const size = quote.length > 75 ? 18 : 22, step = Math.round(size * 1.16);
          const lines = alWrap(`“${quote}”`, size, 700, 176, size === 22 ? 7 : 9);
          return '<clipPath id="al-floor"><rect x="0" y="0" width="342" height="400"/></clipPath><g clip-path="url(#al-floor)"><g class="al-sway">' + alLine('M276 -5V176')
            + `<path class="al-glow" d="M240 214L176 470H376L312 214Z" fill="${AL_EYE}" opacity=".8"/><path d="M240 216q0-38 36-38t36 38z" fill="#ff9c82" stroke="${AL_INK}" stroke-width="5" stroke-linejoin="round"/></g></g>`
            + alLine('M-5 400H347') + alAt(262, 398, .86, alSit('star'))
            + lines.map((l, i) => alText(24, 196 + i * step, size, 700, l)).join('');
        },
        thumb: () => alLine('M0 44H107M84 -8V6M72 16q0-10 12-10t12 10z', 3) + alAt(38, 43, .36, alSit('star'))
      },

      comeback: {
        bg: '#8fd9f2',
        title(d) {
          const since = storyDay(d.last, d.long ? { month: 'long', year: 'numeric' } : { month: 'long' });
          return d.tag ? `${alTag(d)} is back!` : `First ${d.noun} since ${since}!`;
        },
        sub(d) {
          if (d.tag) return `First time since ${storyDay(d.last, d.long ? { month: 'long', year: 'numeric' } : { month: 'long' })}.`;
          return d.swim ? 'The water kept your spot.' : 'Right where you left it.';
        },
        short: () => 'A comeback',
        scene(d) {
          if (!d.swim) {
            const hill = 'M-5 352Q176 292 347 352';
            return alSun(66, 206, 26, '#ffc24b') + `<g class="al-bob">${alAt(176, 366, 1, alSit('squeeze', { tail: false }))}</g><path d="${hill}V445H-5Z" fill="#5fbd99"/>${alLine(hill)}${alLine('M148 322v7M204 322v7', 13)}${alLine('M40 384q10 -9 20 0M250 372q10 -9 20 0M150 402q10 -9 20 0', 4)}`;
          }
          return alSun(66, 196, 26, '#ffc24b')
            + `<g class="al-bob">${alAt(176, 336, 1, alSit('squeeze', { tail: false }))}<ellipse cx="176" cy="322" rx="64" ry="20" fill="#ff7a59"/><path d="M130 309l-9 25M160 303l-3 38M192 303l3 38M222 309l9 25" stroke="${AL_EYE}" stroke-width="9"/><ellipse cx="176" cy="322" rx="64" ry="20" fill="none" stroke="${AL_INK}" stroke-width="5"/></g>`
            + `<g class="al-wave"><path d="${alWaves(336)}V440H0Z" fill="#4fb4d8"/>${alLine(alWaves(336))}</g><g class="al-wave al-slow">${alLine(alWaves(384), 4)}</g>`;
        },
        thumb: () => alAt(53, 58, .4, alSit('squeeze', { tail: false })) + '<path d="M0 48q13 -9 27 0t27 0 27 0 27 0V62H0Z" fill="#4fb4d8"/>' + alLine('M0 48q13 -9 27 0t27 0 27 0 27 0', 3)
      },

      mood: {
        bg: '#ff9c82',
        title: d => d.week ? `A mostly ${STORY_MOODS[alNum(d.average, 0, 4)][0].toLowerCase()} week.` : 'How was this week?',
        sub: (d, hide, mood) => d.week ? (d.best ? `${d.best} was the best of it.` : 'Steady all the way through.') : mood === undefined ? 'Tap the face that fits.' : ['Noted. Next week is a fresh line.', 'They can’t all be winners.', 'Fine is underrated.', 'Good. Keep whatever that was.', 'Look at you go!'][mood],
        short: () => 'Your week',
        scene(d, hide, mood, past) {
          if (Array.isArray(d.week)) {
            const px = i => 39 + i * 44, py = m => 372 - alNum(m, 0, 4) * 32;
            const got = d.week.slice(0, 7).map((x, i) => ({ i, m: x && x.m })).filter(x => Number.isInteger(x.m));
            if (!got.length) return '';
            const last = got[got.length - 1];
            let from = { x: -5, y: py(got[0].m) }, line = `M-5 ${from.y}`;
            [...got.map(p => ({ x: px(p.i), y: py(p.m) })), { x: 347, y: py(last.m) }].forEach(p => { const c = (from.x + p.x) / 2; line += `C${c} ${from.y} ${c} ${p.y} ${p.x} ${p.y}`; from = p; });
            return alLine(line) + got.slice(0, -1).map(p => `<circle cx="${px(p.i)}" cy="${py(p.m)}" r="8" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4"/>`).join('')
              + alAt(px(last.i), py(last.m), .62, alSit(STORY_MOODS[last.m][1], { tail: last.i < 6 }))
              + d.week.slice(0, 7).map((x, i) => alText(px(i), 420, 16, 700, String((x && x.d) || ''), 'text-anchor="middle"')).join('');
          }
          const y = m => 318 - m * 34;
          const dots = past.map((m, i) => ({ x: 270 - (past.length - i) * 48, y: y(m) }));
          const end = { x: 284, y: y(mood === undefined ? 2 : mood) };
          let prev = { x: -5, y: dots.length ? dots[0].y : end.y }, path = `M-5 ${prev.y}`;
          [...dots, end].forEach(p => { const c = (prev.x + p.x) / 2; path += `C${c} ${prev.y} ${c} ${p.y} ${p.x} ${p.y}`; prev = p; });
          return alLine(path) + dots.map(p => `<circle cx="${p.x}" cy="${p.y}" r="7" fill="${AL_EYE}" stroke="${AL_INK}" stroke-width="4"/>`).join('')
            + alAt(end.x, end.y, .74, alSit(mood === undefined ? 'side' : STORY_MOODS[mood][1]));
        },
        thumb: (d, given, mood = d.week ? alNum(d.average, 0, 4) : given) => alLine('M0 44C20 44 20 56 38 52S58 45 107 45', 3) + alAt(72, 44, .36, alSit(mood === undefined ? 'side' : STORY_MOODS[mood][1]))
      }
    };
    const STORY_MOODS = [['Rough', 'worried'], ['Meh', 'half'], ['Fine', 'round'], ['Good', 'happy'], ['Great', 'star']];

    function storyMoodOf(card) {
      const m = storyState().moods[card.id];
      return Number.isInteger(m) && m >= 0 && m <= 4 ? m : undefined;
    }

    // Up to five earlier answers, oldest first, for the line on a mood card.
    function storyMoodsBefore(card) {
      return storyState().cards.filter(c => c.type === 'mood' && new Date(c.at) < new Date(card.at))
        .map(storyMoodOf).filter(m => m !== undefined).slice(0, 5).reverse();
    }

    const storyHasNames = card => !!(STORY_CARDS[card.type].hasNames && STORY_CARDS[card.type].hasNames(card.data));

    // The whole card. `style` is only used for the shared picture (its font).
    function storyCardSVG(card, { hide = false, style = '', width = '100%', height = '' } = {}) {
      const k = STORY_CARDS[card.type], d = card.data, mood = card.type === 'mood' ? storyMoodOf(card) : undefined;
      const title = k.title(d, hide, mood), sub = k.sub(d, hide, mood);
      return `<svg xmlns="http://www.w3.org/2000/svg" class="al" viewBox="0 0 342 440" width="${width}"${height ? ` height="${height}"` : ''} role="img" aria-label="${escapeHTML(`${title} ${sub}`)}">${style}<rect width="342" height="440" fill="${k.bg}"/>${k.scene(d, hide, mood, card.type === 'mood' ? storyMoodsBefore(card) : [])}${alHeading(title, sub, k.titleWidth)}</svg>`;
    }

    function storyThumbSVG(card) {
      return `<svg class="al-still" viewBox="0 0 107 60" aria-hidden="true">${STORY_CARDS[card.type].thumb(card.data, card.type === 'mood' ? storyMoodOf(card) : undefined)}</svg>`;
    }
