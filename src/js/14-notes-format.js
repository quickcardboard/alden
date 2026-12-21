    // --- QUIET NOTES FORMATTING & AUTO-LIST HELPERS ---
    function getComposerTA(scope) {
      return document.getElementById(scope === 'notesfs' ? 'notes-fs-textarea' : `${scope}-input`);
    }

    function wrapSelection(scope, before, after) {
      const ta = getComposerTA(scope);
      if (!ta) return;
      const s = ta.selectionStart, e = ta.selectionEnd;
      const sel = ta.value.slice(s, e) || 'text';
      ta.value = ta.value.slice(0, s) + before + sel + after + ta.value.slice(e);
      ta.focus();
      ta.setSelectionRange(s + before.length, s + before.length + sel.length);
      if (scope !== 'notesfs') updateComposerLive(scope);
    }

    function insertBullet(scope) {
      const ta = getComposerTA(scope);
      if (!ta) return;
      const s = ta.selectionStart;
      const prefix = (s > 0 && ta.value[s - 1] !== '\n') ? '\n- ' : '- ';
      ta.value = ta.value.slice(0, s) + prefix + ta.value.slice(s);
      ta.focus();
      ta.setSelectionRange(s + prefix.length, s + prefix.length);
      if (scope !== 'notesfs') updateComposerLive(scope);
    }

    function insertOrderedBullet(scope) {
      const ta = getComposerTA(scope);
      if (!ta) return;
      const s = ta.selectionStart;
      const prefix = (s > 0 && ta.value[s - 1] !== '\n') ? '\n1. ' : '1. ';
      ta.value = ta.value.slice(0, s) + prefix + ta.value.slice(s);
      ta.focus();
      ta.setSelectionRange(s + prefix.length, s + prefix.length);
      if (scope !== 'notesfs') updateComposerLive(scope);
    }

    function handleComposerKeydown(e, scope) {
      if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const ta = e.target;
      const s = ta.selectionStart;
      const end = ta.selectionEnd;
      if (s !== end) return;

      const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
      const currentLine = ta.value.slice(lineStart, s);

      // Empty bullet or numbered marker -> exit list cleanly
      const emptyList = currentLine.match(/^(\s*)(?:[-*•]|\d+\.)\s*$/);
      if (emptyList) {
        e.preventDefault();
        ta.value = ta.value.slice(0, lineStart) + ta.value.slice(s);
        ta.setSelectionRange(lineStart, lineStart);
        if (scope !== 'notesfs') updateComposerLive(scope);
        return;
      }

      // Unordered list continuation (-, *, •)
      const ul = currentLine.match(/^(\s*)([-*•])\s+(.+)$/);
      if (ul) {
        e.preventDefault();
        const insert = `\n${ul[1]}${ul[2]} `;
        ta.value = ta.value.slice(0, s) + insert + ta.value.slice(s);
        ta.setSelectionRange(s + insert.length, s + insert.length);
        if (scope !== 'notesfs') updateComposerLive(scope);
        return;
      }

      // Ordered list continuation (1. -> 2.)
      const ol = currentLine.match(/^(\s*)(\d+)\.\s+(.+)$/);
      if (ol) {
        e.preventDefault();
        const nextNum = parseInt(ol[2], 10) + 1;
        const insert = `\n${ol[1]}${nextNum}. `;
        ta.value = ta.value.slice(0, s) + insert + ta.value.slice(s);
        ta.setSelectionRange(s + insert.length, s + insert.length);
        if (scope !== 'notesfs') updateComposerLive(scope);
      }
    }

