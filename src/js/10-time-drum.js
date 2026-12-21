    // --- PRESET-TRIGGERED GPU-SMOOTH VERTICAL DRUM TIME PICKER (Hold preset -> drum opens -> slide -> release) ---
    function buildTimeDrum() {
      const vp = document.getElementById('time-drum-scroll');
      if (!vp || state.drumBuilt) return;
      state.drumBuilt = true;
      let html = `<div id="time-drum-track" class="drum-track">`;
      for (let mins = 0; mins <= 1410; mins += 30) {
        const hhmm = minutesToHHMM(mins);
        html += `<div class="drum-item" data-drum-min="${mins}">${formatHHMM(hhmm)}</div>`;
      }
      html += `</div>`;
      vp.innerHTML = html;
    }

    function highlightDrumItem(mins) {
      const track = document.getElementById('time-drum-track');
      if (!track) return;
      const activeIdx = Math.max(0, Math.min(47, Math.round(mins / 30)));
      track.querySelectorAll('.drum-item').forEach((el, idx) => {
        el.classList.toggle('is-active', idx === activeIdx);
        el.classList.toggle('is-near', Math.abs(idx - activeIdx) === 1);
      });
    }

    function scrollDrumTo(mins, instant = false) {
      const track = document.getElementById('time-drum-track');
      if (!track) return;
      const idx = Math.max(0, Math.min(47, Math.round(mins / 30)));
      if (instant) {
        track.classList.add('is-instant');
        track.style.transform = `translateY(${60 - idx * 36}px)`;
        void track.offsetHeight;
        track.classList.remove('is-instant');
      } else {
        track.style.transform = `translateY(${60 - idx * 36}px)`;
      }
      highlightDrumItem(idx * 30);
      if (state.drumActiveMin !== idx * 30 && !instant) triggerHaptic('light');
      state.drumActiveMin = idx * 30;
    }

    // --- SETTINGS MORNING REMINDER TIME DRUM PICKER ---
    function parseHHMMToMinutes(hhmm) {
      if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return 480;
      const [h, m] = hhmm.split(':').map(Number);
      return Math.max(0, Math.min(1410, Math.round((h * 60 + m) / 30) * 30));
    }

    function buildSettingsTimeDrum() {
      const vp = document.getElementById('settings-time-drum-scroll');
      if (!vp || state.settingsDrumBuilt) return;
      state.settingsDrumBuilt = true;
      let html = '<div id="settings-time-drum-track" class="drum-track">';
      for (let mins = 0; mins <= 1410; mins += 30) {
        const hhmm = minutesToHHMM(mins);
        html += `<div class="drum-item" data-sdrum-min="${mins}" onclick="selectSettingsDrumMin(${mins})">${formatHHMM(hhmm)}</div>`;
      }
      html += '</div>';
      vp.innerHTML = html;
    }

    function highlightSettingsDrumItem(mins) {
      const track = document.getElementById('settings-time-drum-track');
      if (!track) return;
      const activeIdx = Math.max(0, Math.min(47, Math.round(mins / 30)));
      track.querySelectorAll('.drum-item').forEach((el, idx) => {
        el.classList.toggle('is-active', idx === activeIdx);
        el.classList.toggle('is-near', Math.abs(idx - activeIdx) === 1);
      });
    }

    function scrollSettingsTimeDrumTo(mins, instant = false) {
      buildSettingsTimeDrum();
      const clamped = Math.max(0, Math.min(1410, Math.round(mins / 30) * 30));
      const idx = Math.round(clamped / 30);
      const track = document.getElementById('settings-time-drum-track');
      if (track) {
        if (instant) {
          track.classList.add('is-instant');
          track.style.transform = `translateY(${60 - idx * 36}px)`;
          void track.offsetHeight;
          track.classList.remove('is-instant');
        } else {
          track.style.transform = `translateY(${60 - idx * 36}px)`;
        }
      }
      highlightSettingsDrumItem(clamped);
      state.settingsDrumMin = clamped;
      const hhmm = minutesToHHMM(clamped);
      db.settings.morningTodoTime = hhmm;
      const lbl = document.getElementById('setting-morning-time-label');
      if (lbl) lbl.textContent = formatHHMM(hhmm);
      saveDB();
    }

    function applySettingsDayHourSlot(slot, mins, instant = false) {
      buildSettingsTimeDrum();
      const clamped = Math.max(0, Math.min(1410, Math.round(mins / 30) * 30));
      const idx = Math.round(clamped / 30);
      const track = document.getElementById('settings-time-drum-track');
      if (track) {
        if (instant) {
          track.classList.add('is-instant');
          track.style.transform = `translateY(${60 - idx * 36}px)`;
          void track.offsetHeight;
          track.classList.remove('is-instant');
        } else {
          track.style.transform = `translateY(${60 - idx * 36}px)`;
        }
      }
      highlightSettingsDrumItem(clamped);
      state.settingsDrumMin = clamped;
      if (!db.settings.dayHours) db.settings.dayHours = { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const hhmm = minutesToHHMM(clamped);
      db.settings.dayHours[slot] = hhmm;
      const lbl = document.getElementById(`setting-hour-${slot}-label`);
      if (lbl) lbl.textContent = formatHHMM(hhmm);
      renderTimeQuickJumps();
      saveDB();
    }

    function selectSettingsDrumMin(mins) {
      const slot = state.settingsDrumSlot;
      if (slot === 'morning' || slot === 'afternoon' || slot === 'evening') {
        applySettingsDayHourSlot(slot, mins, false);
      } else {
        scrollSettingsTimeDrumTo(mins, false);
      }
    }

    function onSettingsMorningTimeDown(e) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      const pop = document.getElementById('settings-time-drum-pop');
      if (!pop) return;
      closeAllFloatingPopovers();
      buildSettingsTimeDrum();
      state.settingsDrumSlot = 'morningTodo';

      const anchorMins = 540; // Anchored to 9:00 AM, matching composer time pickers
      let currentMins = anchorMins;
      const startY = e ? e.clientY : 0;

      scrollSettingsTimeDrumTo(anchorMins, true);
      const btn = document.getElementById('setting-morning-time-btn');
      if (btn) positionFloatingEl(pop, btn, true, true);
      pop.classList.add('is-open');

      const onMove = (ev) => {
        const steps = Math.round((ev.clientY - startY) / 18);
        const nextMins = Math.max(0, Math.min(1410, anchorMins + steps * 30));
        if (nextMins !== currentMins) {
          currentMins = nextMins;
          scrollSettingsTimeDrumTo(currentMins, false);
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        scrollSettingsTimeDrumTo(currentMins, false);
        setTimeout(() => pop.classList.remove('is-open'), 120);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    }

    function closeSettingsTimeDrum() {
      const pop = document.getElementById('settings-time-drum-pop');
      if (pop) pop.classList.remove('is-open');
    }

    function resetPresetBtnStyles() {
      document.querySelectorAll('.time-preset-btn').forEach(btn => {
        btn.style.background = 'var(--ql-accent-soft)';
        btn.style.color = 'var(--ql-accent)';
        btn.style.borderColor = 'var(--ql-accent-border)';
      });
    }

    function onSettingsDayHourDown(e, slot) {
      if (e) { e.preventDefault(); e.stopPropagation(); }
      const pop = document.getElementById('settings-time-drum-pop');
      if (!pop) return;
      closeAllFloatingPopovers();
      buildSettingsTimeDrum();
      state.settingsDrumSlot = slot;

      if (!db.settings.dayHours) db.settings.dayHours = { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const anchorMins = parseHHMMToMinutes(db.settings.dayHours[slot] || (slot === 'morning' ? '09:00' : slot === 'afternoon' ? '15:00' : '18:00'));
      let currentMins = anchorMins;
      const startY = e ? e.clientY : 0;

      applySettingsDayHourSlot(slot, anchorMins, true);
      const btn = document.getElementById(`setting-hour-${slot}-btn`);
      if (btn) positionFloatingEl(pop, btn, true, true);
      pop.classList.add('is-open');

      const onMove = (ev) => {
        const steps = Math.round((ev.clientY - startY) / 18);
        const nextMins = Math.max(0, Math.min(1410, anchorMins + steps * 30));
        if (nextMins !== currentMins) {
          currentMins = nextMins;
          applySettingsDayHourSlot(slot, currentMins, false);
          triggerHaptic('light');
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        applySettingsDayHourSlot(slot, currentMins, false);
        triggerHaptic('medium');
        setTimeout(() => pop.classList.remove('is-open'), 120);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    }

    function renderTimeQuickJumps() {
      const box = document.getElementById('time-quick-jumps');
      if (!box) return;
      const dh = (typeof db !== 'undefined' && db.settings && db.settings.dayHours)
        ? db.settings.dayHours
        : { morning: '09:00', afternoon: '15:00', evening: '18:00' };
      const slots = [
        { label: 'Morning', hhmm: dh.morning || '09:00' },
        { label: 'Afternoon', hhmm: dh.afternoon || '15:00' },
        { label: 'Evening', hhmm: dh.evening || '18:00' }
      ];
      box.innerHTML = slots.map(sl => {
        const mins = parseHHMMToMinutes(sl.hhmm);
        return `<button type="button" data-anchor-min="${mins}" onpointerdown="onTimePresetDown(event, ${mins})" class="time-preset-btn tap-feel flex flex-col items-center py-1 ql-pill-radius text-[11px] font-medium select-none touch-none cursor-ns-resize" style="background: var(--ql-accent-soft); color: var(--ql-accent); border: 1px solid var(--ql-accent-border);"><span class="text-[9px] opacity-75 font-sans">${sl.label}</span><span>${formatHHMM(sl.hhmm)}</span></button>`;
      }).join('');
    }

    function openTimePopover(scope) {
      closeAllFloatingPopovers();
      state.activeComposer = scope;
      const c = state.composers[scope];
      const base = c.manualDateISO ? new Date(c.manualDateISO) : new Date();
      document.getElementById('time-pop-date-label').textContent = `${formatDate(base.toISOString())} · Time`;

      renderTimeQuickJumps();
      const wrap = document.getElementById('time-drum-wrap');
      if (wrap) wrap.classList.remove('is-expanded');
      resetPresetBtnStyles();

      const pop = document.getElementById('floating-time-pop');
      const btn = document.getElementById(`${scope}-date-btn`);
      positionFloatingEl(pop, btn, scope === 'overlay');
      pop.classList.add('is-open');
    }

    function onTimePresetDown(e, anchorMins) {
      e.preventDefault();
      e.stopPropagation();
      buildTimeDrum();
      resetPresetBtnStyles();

      const btn = e.currentTarget;
      if (btn) {
        btn.style.background = 'var(--ql-accent)';
        btn.style.color = 'var(--ql-accent-fg)';
        btn.style.borderColor = 'var(--ql-accent)';
      }

      const wrap = document.getElementById('time-drum-wrap');
      if (wrap) wrap.classList.add('is-expanded');

      let currentMins = anchorMins;
      const startY = e.clientY;
      const pop = document.getElementById('floating-time-pop');
      const anchorBtn = document.getElementById(`${state.activeComposer}-date-btn`);

      scrollDrumTo(currentMins, true);
      applyMinutesToComposer(state.activeComposer, currentMins);
      updateComposerLive(state.activeComposer);
      requestAnimationFrame(() => positionFloatingEl(pop, anchorBtn, state.activeComposer === 'overlay'));

      const onMove = (ev) => {
        const steps = Math.round((ev.clientY - startY) / 18);
        const nextMins = Math.max(0, Math.min(1410, anchorMins + steps * 30));
        if (nextMins !== currentMins) {
          currentMins = nextMins;
          scrollDrumTo(currentMins, false);
          applyMinutesToComposer(state.activeComposer, currentMins);
          updateComposerLive(state.activeComposer);
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        applyMinutesToComposer(state.activeComposer, currentMins);
        updateComposerLive(state.activeComposer);
        setTimeout(() => {
          document.getElementById('floating-time-pop').classList.remove('is-open');
          if (wrap) wrap.classList.remove('is-expanded');
          resetPresetBtnStyles();
        }, 120);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    }

    function applyMinutesToComposer(scope, totalMin) {
      const clamped = Math.max(0, Math.min(1410, totalMin));
      const hhmm = minutesToHHMM(clamped);
      const [h, m] = hhmm.split(':').map(Number);
      const c = state.composers[scope];
      const d = c.manualDateISO ? new Date(c.manualDateISO) : new Date();
      d.setHours(h, m, 0, 0);
      c.manualDateISO = d.toISOString();
      c.manualHasTime = true;
      c.reminderTimes = [hhmm];
      return hhmm;
    }

    function clearActiveTimeOnly() {
      const c = state.composers[state.activeComposer];
      c.manualHasTime = false;
      c.reminderTimes = [];
      if (!c.manualDateISO) c.manualDateISO = new Date().toISOString();
      closeAllFloatingPopovers();
      updateComposerLive(state.activeComposer);
    }

    function resetActiveDate() {
      const c = state.composers[state.activeComposer];
      c.manualDateISO = null;
      c.manualHasTime = false;
      c.reminderTimes = [];
      closeAllFloatingPopovers();
      updateComposerLive(state.activeComposer);
    }

