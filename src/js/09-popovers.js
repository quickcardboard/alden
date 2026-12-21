    // --- POSITIONING HELPER (Viewport-safe so popovers NEVER clip!) ---
    function positionFloatingEl(popEl, anchorEl, preferAbove = true, centerOnAnchor = false) {
      const rect = anchorEl.getBoundingClientRect();
      const popW = popEl.offsetWidth || 280;
      const popH = popEl.offsetHeight || 220;
      const vw = window.innerWidth, vh = window.innerHeight;

      let left = centerOnAnchor
        ? rect.left + rect.width / 2 - popW / 2
        : rect.right - popW;
      if (left < 8) left = 8;
      if (left + popW > vw - 8) left = vw - popW - 8;

      const gap = centerOnAnchor ? 14 : 8;
      let top = preferAbove ? rect.top - popH - gap : rect.bottom + (centerOnAnchor ? 10 : 8);
      if (top < 8) top = rect.bottom + 8;
      if (top + popH > vh - 8) top = Math.max(8, vh - popH - 8);

      popEl.style.left = `${left}px`;
      popEl.style.top = `${top}px`;
    }

    function closeAllFloatingPopovers() {
      const sDrum = document.getElementById('settings-time-drum-pop');
      if (sDrum) sDrum.classList.remove('is-open');
      if (typeof closeWhenSheet === 'function') closeWhenSheet();
    }
