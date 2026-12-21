    // --- THEME ---
    function getContrastFg(hex) {
      const c = hex.replace('#', '');
      const r = parseInt(c.substr(0, 2), 16) || 0;
      const g = parseInt(c.substr(2, 2), 16) || 0;
      const b = parseInt(c.substr(4, 2), 16) || 0;
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.64 ? '#111827' : '#ffffff';
    }

    function entryTypeColor(type) {
      if (type === 'notes') return 'var(--ql-col-notes)';
      if (type === 'todo') return 'var(--ql-col-todo)';
      if (type === 'done') return 'var(--ql-col-done)';
      if (type === 'log') return 'var(--ql-col-log)';
      return 'var(--ql-accent)';
    }

    function derivePaletteFromHex(hex) {
      const c = String(hex || '#4d7c6f').replace('#', '');
      const full = c.length === 3 ? c.split('').map(x => x + x).join('') : c.padEnd(6, '0').slice(0, 6);
      const r = parseInt(full.slice(0, 2), 16) / 255;
      const g = parseInt(full.slice(2, 4), 16) / 255;
      const b = parseInt(full.slice(4, 6), 16) / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let h = 0, s = 0, l = (max + min) / 2;
      if (d !== 0) {
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        else if (max === g) h = ((b - r) / d + 2) / 6;
        else h = ((r - g) / d + 4) / 6;
      }
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const hslToHex = (hd, sp, lp) => {
        const hh = ((hd % 360) + 360) % 360;
        const ss = sp / 100, ll = lp / 100;
        const a = ss * Math.min(ll, 1 - ll);
        const f = n => {
          const k = (n + hh / 30) % 12;
          const col = ll - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
          return Math.round(255 * col).toString(16).padStart(2, '0');
        };
        return `#${f(0)}${f(8)}${f(4)}`;
      };
      const hDeg = h * 360;
      const sPct = clamp(Math.round(s * 100), 42, 68);
      const lPct = clamp(Math.round(l * 100), 40, 54);
      const todoHue = (hDeg > 15 && hDeg < 60) ? 205 : 30;
      const notesHue = ((hDeg + 125) % 360);
      return {
        log: '#' + full,
        notes: hslToHex(notesHue, clamp(sPct, 48, 66), lPct),
        todo: hslToHex(todoHue, 68, 48),
        done: hslToHex(148, 56, 40)
      };
    }

    function applyTheme(themeId, customHex = null) {
      const root = document.getElementById('ql-root');
      const docEl = document.documentElement;
      let hex = customHex;
      let palette = null;
      if (!hex) {
        const found = THEMES.find(t => t.id === themeId) || THEMES[1];
        hex = found.accent; db.settings.themeId = found.id;
        palette = found.palette;
      } else {
        db.settings.themeId = 'custom';
        palette = derivePaletteFromHex(hex);
      }
      db.settings.customAccent = hex;
      const fg = getContrastFg(hex);
      const feel = db.settings.feel || 'soft';
      [docEl, root].forEach(target => {
        if (!target) return;
        target.style.setProperty('--ql-accent', hex);
        target.style.setProperty('--ql-accent-fg', fg);
        target.style.setProperty('--ql-col-log', palette.log);
        target.style.setProperty('--ql-col-notes', palette.notes);
        target.style.setProperty('--ql-col-todo', palette.todo);
        target.style.setProperty('--ql-col-done', palette.done);
        target.setAttribute('data-feel', feel);
      });
      document.getElementById('custom-color-input').value = hex;
      document.getElementById('feel-toggle-btn').textContent = feel === 'sharp' ? 'Corners: Sharp' : 'Corners: Soft';
      renderSwatches();
      saveDB();
    }

    function applyCustomAccent(hex) { applyTheme('custom', hex); }

    function toggleCornerFeel() {
      db.settings.feel = db.settings.feel === 'soft' ? 'sharp' : 'soft';
      applyTheme(db.settings.themeId, db.settings.themeId === 'custom' ? db.settings.customAccent : null);
    }

    const FONT_SCALE_PX = { sm: '16px', md: '17.5px', lg: '19px', xl: '21px' };
    function applyFontScale(scale) {
      const key = FONT_SCALE_PX[scale] ? scale : 'md';
      document.documentElement.style.fontSize = FONT_SCALE_PX[key];
      const wrap = document.getElementById('font-scale-controls');
      if (wrap) {
        wrap.querySelectorAll('[data-fscale]').forEach(btn => {
          const active = btn.dataset.fscale === key;
          btn.style.background = active ? 'var(--ql-accent)' : 'var(--background)';
          btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
          btn.style.borderColor = active ? 'var(--ql-accent)' : 'var(--card-border)';
        });
      }
    }

    function setFontScale(scale) {
      db.settings.fontScale = FONT_SCALE_PX[scale] ? scale : 'md';
      applyFontScale(db.settings.fontScale);
      saveDB();
    }

    function applyColorMode(mode) {
      const m = (mode === 'dark' || mode === 'light') ? mode : 'system';
      const prefersDark = (typeof window !== 'undefined' && typeof window.matchMedia === 'function')
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
        : false;
      const resolved = m === 'system' ? (prefersDark ? 'dark' : 'light') : m;
      [document.documentElement, document.getElementById('ql-root')].forEach(el => {
        if (el) el.setAttribute('data-color-mode', resolved);
      });
      const wrap = document.getElementById('color-mode-controls');
      if (wrap) {
        wrap.querySelectorAll('[data-cmode]').forEach(btn => {
          const active = btn.dataset.cmode === m;
          btn.style.background = active ? 'var(--ql-accent)' : 'transparent';
          btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
        });
      }
    }

    function setColorMode(mode) {
      db.settings.colorMode = (mode === 'dark' || mode === 'light') ? mode : 'system';
      applyColorMode(db.settings.colorMode);
      triggerHaptic('light');
      saveDB();
    }

    function setTimeFormat(fmt) {
      db.settings.timeFormat = fmt === '24h' ? '24h' : '12h';
      state.drumBuilt = false;
      state.settingsDrumBuilt = false;
      syncDateTimeControlsUI();
      renderTimeQuickJumps();
      saveDB();
      renderAll();
      triggerHaptic('light');
    }

    function setWeekStart(day) {
      db.settings.weekStart = day === 1 ? 1 : 0;
      syncDateTimeControlsUI();
      buildIdeaCCalendar();
      if (document.getElementById('goto-date-modal')?.classList.contains('is-open')) renderGotoModal();
      saveDB();
      triggerHaptic('light');
    }

    function syncDateTimeControlsUI() {
      const tf = db.settings.timeFormat === '24h' ? '24h' : '12h';
      const tfWrap = document.getElementById('time-format-controls');
      if (tfWrap) {
        tfWrap.querySelectorAll('[data-tfmt]').forEach(btn => {
          const active = btn.dataset.tfmt === tf;
          btn.style.background = active ? 'var(--ql-accent)' : 'var(--card)';
          btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
          btn.style.borderColor = active ? 'var(--ql-accent)' : 'var(--card-border)';
        });
      }
      const ws = db.settings.weekStart === 1 ? 1 : 0;
      const wsWrap = document.getElementById('week-start-controls');
      if (wsWrap) {
        wsWrap.querySelectorAll('[data-wstart]').forEach(btn => {
          const active = parseInt(btn.dataset.wstart, 10) === ws;
          btn.style.background = active ? 'var(--ql-accent)' : 'var(--card)';
          btn.style.color = active ? 'var(--ql-accent-fg)' : 'var(--muted-foreground)';
          btn.style.borderColor = active ? 'var(--ql-accent)' : 'var(--card-border)';
        });
      }
      const dh = db.settings.dayHours || { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const mEl = document.getElementById('setting-hour-morning-label');
      const aEl = document.getElementById('setting-hour-afternoon-label');
      const eEl = document.getElementById('setting-hour-evening-label');
      if (mEl) mEl.textContent = formatHHMM(dh.morning);
      if (aEl) aEl.textContent = formatHHMM(dh.afternoon);
      if (eEl) eEl.textContent = formatHHMM(dh.evening);
      // Weekday header labels for both calendars
      const shortLabels = ws === 1 ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
      const fullLabels = ws === 1 ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const c2 = document.getElementById('cal-2d-weekdays');
      if (c2) c2.innerHTML = shortLabels.map(l => `<span>${l}</span>`).join('');
      const cg = document.getElementById('goto-cal-weekdays');
      if (cg) cg.innerHTML = fullLabels.map(l => `<span>${l}</span>`).join('');
    }

    function onBiometricToggleChange(el) {
      if (!el) return;
      if (el.checked) {
        db.settings.biometricLock = true;
        const lockBtn = document.getElementById('lock-now-btn');
        if (lockBtn) lockBtn.classList.remove('hidden');
        saveDB();
        triggerHaptic('light');
        showToast('Biometric unlock enabled');
        return;
      }
      if (db.settings.biometricLock) {
        el.checked = true;
        requestDisableBiometricLock();
      }
    }

    function requestDisableBiometricLock() {
      state.lockScreenPurpose = 'disable-biometric';
      const title = document.getElementById('lock-screen-title');
      const sub = document.getElementById('lock-screen-subtitle');
      const btnLbl = document.getElementById('lock-screen-btn-label');
      const cancelBtn = document.getElementById('lock-screen-cancel-btn');
      const st = document.getElementById('lock-screen-status');
      const el = document.getElementById('alden-lock-screen');
      if (title) title.textContent = 'Verify identity';
      if (sub) sub.textContent = 'Authenticate to turn off biometric unlock.';
      if (btnLbl) btnLbl.textContent = 'Verify with Biometrics';
      if (cancelBtn) cancelBtn.classList.remove('hidden');
      if (st) st.textContent = '';
      if (el) el.classList.add('is-open');
    }

    function cancelBiometricPrompt() {
      state.lockScreenPurpose = 'unlock';
      const el = document.getElementById('alden-lock-screen');
      const toggle = document.getElementById('setting-biometric-lock');
      if (el) el.classList.remove('is-open');
      if (toggle) toggle.checked = !!db.settings.biometricLock;
      showToast('Biometric unlock stays on');
    }

    function lockApp() {
      state.lockScreenPurpose = 'unlock';
      const el = document.getElementById('alden-lock-screen');
      const title = document.getElementById('lock-screen-title');
      const sub = document.getElementById('lock-screen-subtitle');
      const btnLbl = document.getElementById('lock-screen-btn-label');
      const cancelBtn = document.getElementById('lock-screen-cancel-btn');
      const st = document.getElementById('lock-screen-status');
      if (title) title.textContent = 'Alden is locked';
      if (sub) sub.textContent = 'Verify your identity to view your entries.';
      if (btnLbl) btnLbl.textContent = 'Unlock with Biometrics';
      if (cancelBtn) cancelBtn.classList.add('hidden');
      if (st) st.textContent = '';
      if (el) el.classList.add('is-open');
    }

    async function unlockWithBiometrics() {
      const el = document.getElementById('alden-lock-screen');
      const st = document.getElementById('lock-screen-status');
      const nativePlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      if (nativePlugin && typeof nativePlugin.authenticateBiometric === 'function') {
        try {
          if (st) st.textContent = 'Verifying...';
          const res = await nativePlugin.authenticateBiometric({
            title: state.lockScreenPurpose === 'disable-biometric' ? 'Disable Biometric Lock' : 'Unlock Alden',
            subtitle: 'Verify your identity to continue'
          });
          if (!res || !res.authenticated) {
            if (res && res.error === 'unavailable') {
              // No biometric hardware/OS < 9: allow graceful unlock
            } else {
              if (st) st.textContent = 'Verification cancelled';
              return;
            }
          }
        } catch (e) {
          if (st) st.textContent = 'Verification cancelled';
          return;
        }
      } else {
        try {
          if (window.PublicKeyCredential && typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
            const ok = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
            if (ok && navigator.credentials && typeof navigator.credentials.get === 'function') {
              if (st) st.textContent = 'Verifying...';
              try {
                await navigator.credentials.get({
                  publicKey: {
                    challenge: new Uint8Array(16),
                    timeout: 15000,
                    userVerification: 'preferred'
                  }
                });
              } catch (authErr) {
                if (authErr && authErr.name === 'NotAllowedError') {
                  if (st) st.textContent = 'Biometric check cancelled';
                  return;
                }
              }
            }
          }
        } catch (e) {}
      }
      if (el) el.classList.remove('is-open');
      if (state.lockScreenPurpose === 'disable-biometric') {
        state.lockScreenPurpose = 'unlock';
        db.settings.biometricLock = false;
        const toggle = document.getElementById('setting-biometric-lock');
        const lockBtn = document.getElementById('lock-now-btn');
        if (toggle) toggle.checked = false;
        if (lockBtn) lockBtn.classList.add('hidden');
        saveDB();
        triggerHaptic('medium');
        showToast('Biometric unlock disabled');
      } else {
        triggerHaptic('medium');
        showToast('Unlocked');
      }
    }

    function renderSwatches() {
      document.getElementById('theme-swatches').innerHTML = THEMES.map(t => `
        <button onclick="applyTheme('${jsArg(t.id)}')" title="${t.name}" class="swatch-btn w-4 h-4 rounded-full ${db.settings.themeId === t.id ? 'is-active' : ''}" style="background:${t.accent};"></button>
      `).join('');
    }

