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

    // Holding the + button: speak an entry from anywhere. Opens the
    // composer (or, in Notes, the note editor) and starts listening. If an
    // editor is already open, it dictates into that one.
    function quickVoice() {
      if (state.isRecording) { stopVoiceCapture(); return; }
      if (state.editingEntryId) { triggerComposerVoice('rowedit'); return; }
      const box = document.getElementById('app-inline-composer');
      if (!(box && box.classList.contains('is-open'))) toggleInlineComposer();
      triggerComposerVoice(state.appTab === 'notes' ? 'notesfs' : 'inline');
    }

    // --- SPOKEN FORMATTING (notes only) ---
    // "next line", "new paragraph", "bullet point", "next number", "comma",
    // "full stop", "question mark"... Words that are also ordinary words
    // ("period", "colon", "dash") are left alone after an article or before "of".
    const SPOKEN_LAYOUT = [
      [/[,.]?\s*\b(?:new|next)\s+paragraph\b[,.]?\s*/gi, '\n\n'],
      [/[,.]?\s*\b(?:(?:new|next)\s+)?bullet(?:\s+point)?\b[,.]?\s*/gi, '\n- '],
      [/[,.]?\s*\b(?:(?:new|next)\s+number|numbered\s+(?:list|item))\b[,.]?\s*/gi, '\n1. '],
      [/[,.]?\s*\b(?:(?:new|next)\s*line|line\s+break)\b[,.]?\s*/gi, '\n']
    ];
    const SPOKEN_MARKS = { 'full stop': '.', 'period': '.', 'comma': ',', 'question mark': '?', 'exclamation mark': '!', 'exclamation point': '!', 'semicolon': ';', 'colon': ':' };
    const SPOKEN_LAYOUT_CUE = /\b(?:(?:new|next)\s+(?:line|paragraph|bullet|number)|newline|bullet\s+point|numbered\s+list|line\s+break)\b/i;

    function applySpokenFormatting(before, spoken) {
      let s = String(spoken || '').trim();
      s = s.replace(/(\b[\w'’]+)?(\s*)\b(full stop|period|comma|question mark|exclamation mark|exclamation point|semicolon|colon)\b(?!\s+of\b)[,.]?/gi, (all, prev, gap, word) => {
        if (prev && /^(?:a|an|the|this|that|my|your|his|her|our|their|each|every|any|one|first|last|trial|grace|time)$/i.test(prev)) return all;
        return `${prev || ''}${SPOKEN_MARKS[word.toLowerCase()]}`;
      });
      // "a new line of work", "the next line": talking about lines, not asking for one.
      s = s.replace(/\b(a|the|this|that|my|each|every)\s+((?:new|next)\s+(?:line|paragraph|number)|bullet(?:\s+point)?)\b/gi, (all, art, w) => `${art} ${w.replace(/\b(\w)(?=\w)/g, '$1\u2060')}`);
      SPOKEN_LAYOUT.forEach(([re, to]) => { s = s.replace(re, to); });
      s = s.replace(/\u2060/g, '');
      const base = String(before || '').replace(/[ \t]+$/, '');
      let out = !base || /^[\n.,?!;:]/.test(s) || base.endsWith('\n') ? base + s : `${base} ${s}`;
      if (!base.trim()) out = out.replace(/^\n+/, '');
      const from = base.length;
      // Continue numbering from the line before: 1. 1. 1. becomes 1. 2. 3.
      const lastLine = (base.split('\n').filter(l => l.trim()).pop() || '').match(/^(\d+)\. /);
      let n = lastLine ? parseInt(lastLine[1], 10) : 0;
      const added = out.slice(from).split('\n').map((line, i) => {
        const m = i || !base ? line.match(/^1\. ?(.*)$/) : null;
        if (!m) { if (i && line.trim()) n = 0; return line; }
        n += 1;
        return `${n}. ${m[1]}`;
      }).join('\n');
      // Capitals at the start of a line and after a full stop.
      return out.slice(0, from) + added
        .replace(/((?:^|\n)(?:- |\d+\. )?)([a-z])/g, (all, p, c, off) => (off === 0 && !p && base && !/[.?!\n]$/.test(base) ? all : p + c.toUpperCase()))
        .replace(/([.?!]\s+)([a-z])/g, (all, p, c) => p + c.toUpperCase());
    }

    // Is what is being dictated a note? (Only notes get spoken formatting.)
    function isDictatingNote(target, before, transcript) {
      if (target === 'notesfs') return true;
      const mode = target === 'widget' ? state.activeWidgetTab : (state.composers[target] && state.composers[target].mode);
      if (mode === 'notes') return true;
      if (mode !== 'auto') return false;
      return SPOKEN_LAYOUT_CUE.test(transcript) || parseEntry(`${before} ${transcript}`, makeComposerState('auto')).type === 'notes';
    }

    // What the text box should hold: what was there before, then what was said.
    function withDictation(target, before, transcript) {
      if (isDictatingNote(target, before, transcript)) return applySpokenFormatting(before, transcript);
      return before.trim() ? `${before.trim()} ${transcript}` : transcript;
    }

    const voiceField = target => document.getElementById(target === 'notesfs' ? 'notes-fs-textarea' : `${target}-input`);

    // The listening bubble grows out of the button that was pressed.
    let voiceButton = null;
    function voiceStartPoint(target) {
      const btn = voiceButton || document.getElementById(`${target}-mic-btn`);
      voiceButton = null;
      const r = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
      if (!r || !r.width) return {};
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: Math.min(r.width, r.height) };
    }

    function startVoiceCapture(target) {
      state.isRecording = true; state.recordingTarget = target;
      const field = target === 'widget' ? null : voiceField(target);
      state.voiceBefore = field ? field.value : '';
      document.getElementById('app-new-btn')?.classList.toggle('is-listening', target !== 'widget');
      if (target === 'widget') {
        document.getElementById('widget-voice-pill')?.classList.remove('hidden');
        const tr = document.getElementById('widget-voice-transcript');
        if (tr) tr.textContent = 'Listening...';
      } else {
        const lbl = document.getElementById(`${target}-mic-label`);
        const btn = document.getElementById(`${target}-mic-btn`);
        if (lbl) lbl.textContent = 'Listening...';
        if (btn) btn.classList.add('is-listening');
      }

      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      if (plugin && typeof plugin.startNativeDictation === 'function') {
        plugin.startNativeDictation(voiceStartPoint(target)).then(res => {
          if (res && res.text && res.text.trim()) {
            const field = target === 'widget' ? null : voiceField(target);
            if (field) state.voiceBefore = field.value;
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
            } else {
              const inp = voiceField(target);
              if (inp) {
                inp.value = withDictation(target, state.voiceBefore || '', combined);
                if (target !== 'notesfs') updateComposerLive(target);
              }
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
        else {
          voiceField(target).value = withDictation(target, state.voiceBefore || '', built);
          if (target !== 'notesfs') updateComposerLive(target);
        }
        if (i >= words.length) {
          clearInterval(state.simTimer); state.simTimer = null;
          setTimeout(() => finishVoiceCapture(target, built), 320);
        }
      }, 130);
    }

    function finishVoiceCapture(target, transcript) {
      const before = state.voiceBefore || '';
      stopVoiceCapture(true);
      if (target === 'widget' && transcript) {
        if (isDictatingNote('widget', '', transcript)) transcript = applySpokenFormatting('', transcript);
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
          reminderTimes: parsed.reminderTimes, remindBefore: parsed.remindBefore, archived: false, photo: null
        };
        state.lastAddedId = entry.id;
        db.entries.unshift(entry);
        saveDB(); renderAll();
        showToast(`Voice saved → ${parsed.isFuture ? 'Upcoming ' : ''}${MODE_LABELS[parsed.type]}`);
      } else if (target !== 'widget') {
        const inp = voiceField(target);
        if (inp) {
          inp.value = withDictation(target, before, transcript);
          if (target !== 'notesfs') updateComposerLive(target);
          inp.focus();
          inp.scrollTop = inp.scrollHeight;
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
      document.getElementById('app-new-btn')?.classList.remove('is-listening');
      state.voiceBefore = '';
      ['overlay', 'inline', 'rowedit', 'notesfs'].forEach(s => {
        const lbl = document.getElementById(`${s}-mic-label`);
        const btn = document.getElementById(`${s}-mic-btn`);
        if (lbl) lbl.textContent = 'Dictate';
        if (btn) btn.classList.remove('is-listening');
      });
      if (!silent && target === 'widget' && currentText) finishVoiceCapture('widget', currentText);
    }

