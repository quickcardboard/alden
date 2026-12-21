    // --- VOICE DICTATION ---
    const DEMO_VOICE_SAMPLES = [
      'Walk the dog at 9pm from Jan 15 to Feb 10 #pets',
      'Had dinner at a great restaurant last week #life',
      'Pay bills on the 10th and 19th of every month #finance',
      'Remind me to take out garbage at 7pm every tue and thur for 6 times #home',
      'Check visa bill 5 days after chirstmas #finance'
    ];
    let demoVoiceIdx = 0;

    function triggerWidgetVoice() { state.isRecording ? stopVoiceCapture() : startVoiceCapture('widget'); }
    function triggerComposerVoice(scope) { state.isRecording ? stopVoiceCapture() : startVoiceCapture(scope); }

    function startVoiceCapture(target) {
      state.isRecording = true; state.recordingTarget = target;
      if (target === 'widget') {
        document.getElementById('widget-voice-pill')?.classList.remove('hidden');
        const tr = document.getElementById('widget-voice-transcript');
        if (tr) tr.textContent = 'Listening...';
      } else {
        const lbl = document.getElementById(`${target}-mic-label`);
        const btn = document.getElementById(`${target}-mic-btn`);
        if (lbl) lbl.textContent = 'Listening...';
        if (btn) {
          btn.style.borderColor = 'var(--ql-accent)';
          btn.style.background = 'var(--ql-accent-soft)';
          btn.classList.add('animate-pulse');
        }
      }

      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      if (plugin && typeof plugin.startNativeDictation === 'function') {
        plugin.startNativeDictation().then(res => {
          if (res && res.text && res.text.trim()) {
            finishVoiceCapture(target, res.text.trim());
          } else {
            stopVoiceCapture(true);
            if (res && res.error === 'unavailable') showToast('Voice dictation unavailable on this device');
          }
        }).catch(() => {
          stopVoiceCapture(true);
          showToast('Voice dictation unavailable on this device');
        });
        return;
      }

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = false;
          let finalTranscript = '';
          rec.onresult = (event) => {
            let interim = '';
            for (let i = event.resultIndex; i < event.results.length; i++) {
              if (event.results[i].isFinal) finalTranscript += event.results[i][0].transcript;
              else interim += event.results[i][0].transcript;
            }
            const combined = (finalTranscript + interim).trim();
            if (target === 'widget') {
              const tr = document.getElementById('widget-voice-transcript');
              if (tr) tr.textContent = combined || 'Listening...';
            } else if (target === 'notesfs') {
              const ta = document.getElementById('notes-fs-textarea');
              if (ta) ta.value = combined;
            } else {
              const inp = document.getElementById(`${target}-input`);
              if (inp) { inp.value = combined; updateComposerLive(target); }
            }
          };
          rec.onerror = () => {
            if (!finalTranscript) {
              if (isNativeApp()) { stopVoiceCapture(true); showToast('Voice dictation unavailable'); }
              else runSimulatedDictation(target);
            }
          };
          rec.onend = () => {
            if (state.isRecording && finalTranscript.trim()) finishVoiceCapture(target, finalTranscript.trim());
            else if (state.isRecording && !state.simTimer) {
              if (isNativeApp()) stopVoiceCapture(true);
              else runSimulatedDictation(target);
            }
          };
          state.recognition = rec; rec.start();
          return;
        } catch (e) {}
      }
      if (isNativeApp()) {
        stopVoiceCapture(true);
        showToast('Voice dictation is not available on this device');
        return;
      }
      runSimulatedDictation(target);
    }

    function runSimulatedDictation(target) {
      const sample = DEMO_VOICE_SAMPLES[demoVoiceIdx++ % DEMO_VOICE_SAMPLES.length];
      const words = sample.split(' ');
      let i = 0, built = '';
      clearInterval(state.simTimer);
      state.simTimer = setInterval(() => {
        if (!state.isRecording) { clearInterval(state.simTimer); state.simTimer = null; return; }
        built += (i === 0 ? '' : ' ') + words[i++];
        if (target === 'widget') document.getElementById('widget-voice-transcript').textContent = `"${built}"`;
        else { document.getElementById(`${target}-input`).value = built; updateComposerLive(target); }
        if (i >= words.length) {
          clearInterval(state.simTimer); state.simTimer = null;
          setTimeout(() => finishVoiceCapture(target, built), 320);
        }
      }, 130);
    }

    function finishVoiceCapture(target, transcript) {
      stopVoiceCapture(true);
      if (target === 'widget' && transcript) {
        const parsed = parseEntry(transcript, makeComposerState(state.activeWidgetTab));
        const entryIsDated = parsed.type === 'todo' ? !!parsed.dateDetected : true;
        const entryHasTime = parsed.type === 'todo' ? parsed.hasTime : (parsed.dateDetected ? parsed.hasTime : true);
        const entry = {
          id: nextEntryId('id'), type: parsed.type,
          text: (db.settings.stripTitle && parsed.type !== 'notes' && parsed.dateDetected) ? parsed.cleanText : transcript,
          timestamp: parsed.timestamp, hasTime: entryHasTime, isDated: entryIsDated, isFuture: parsed.isFuture, notify: parsed.isFuture && !!db.settings.defaultNotify,
          repeat: parsed.repeat, repeatDays: parsed.repeatDays, repeatMonthDays: parsed.repeatMonthDays,
          repeatInterval: parsed.repeatInterval, repeatByDay: parsed.repeatByDay, repeatCount: parsed.repeatCount,
          repeatUntil: parsed.repeatUntil,
          reminderTimes: parsed.reminderTimes, archived: false, photo: null
        };
        state.lastAddedId = entry.id;
        db.entries.unshift(entry);
        saveDB(); renderAll();
        showToast(`Voice saved → ${parsed.isFuture ? 'Upcoming ' : ''}${MODE_LABELS[parsed.type]}`);
      } else if (target === 'notesfs') {
        const ta = document.getElementById('notes-fs-textarea');
        if (ta) {
          ta.value = ta.value.trim() ? `${ta.value.trim()} ${transcript}` : transcript;
          ta.focus();
        }
      } else if (target !== 'widget') {
        const inp = document.getElementById(`${target}-input`);
        if (inp) {
          inp.value = inp.value.trim() ? `${inp.value.trim()} ${transcript}` : transcript;
          updateComposerLive(target);
          inp.focus();
        }
      }
    }

    function stopVoiceCapture(silent = false) {
      const target = state.recordingTarget;
      const currentText = target === 'widget'
        ? (document.getElementById('widget-voice-transcript')?.textContent || '').replace(/^"|"$|Listening\.\.\./g, '').trim()
        : '';
      state.isRecording = false; state.recordingTarget = null;
      clearInterval(state.simTimer); state.simTimer = null;
      if (state.recognition) { try { state.recognition.abort(); } catch (e) {} state.recognition = null; }
      document.getElementById('widget-voice-pill')?.classList.add('hidden');
      ['overlay', 'inline', 'rowedit'].forEach(s => {
        const lbl = document.getElementById(`${s}-mic-label`);
        const btn = document.getElementById(`${s}-mic-btn`);
        if (lbl) lbl.textContent = 'Dictate';
        if (btn) {
          btn.style.borderColor = 'var(--card-border)';
          btn.style.background = s === 'overlay' ? 'var(--background)' : 'var(--card)';
          btn.classList.remove('animate-pulse');
        }
      });
      if (!silent && target === 'widget' && currentText) finishVoiceCapture('widget', currentText);
    }

