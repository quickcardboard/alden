    function updateClock() {
      document.getElementById('phone-clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    updateClock();
    setInterval(updateClock, 30000);

    // Boot
    if (isNativeApp()) {
      document.body.classList.add('is-native-app');
      state.mobilePane = 'app';
    }
    applyColorMode(db.settings.colorMode || 'system');
    if (window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
          if ((db.settings.colorMode || 'system') === 'system') applyColorMode('system');
        });
      } catch (e) {}
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        state.hiddenAt = Date.now();
      } else {
        if (isNativeApp() && !state.isOverlayOnly) {
          db = loadDB();
          idbHydratePhotos();
          consumeNativeWidgetToggles();
          pullNativeCalendarEvents();
          renderAll();
        }
        if (db.settings.biometricLock && state.hiddenAt && Date.now() - state.hiddenAt > 30000) lockApp();
      }
    });
    applyTheme(db.settings.themeId, db.settings.themeId === 'custom' ? db.settings.customAccent : null);
    applyFontScale(db.settings.fontScale || 'md');
    syncDateTimeControlsUI();
    renderTimeQuickJumps();
    renderGCalSettingsUI();
    setAppTab('timeline');
    if (isNativeApp()) setMobilePane('app');
    else renderPaneVisibility();
    renderAll();
    idbHydratePhotos();
    if (isNativeApp()) {
      window.addEventListener('alden-widget-launch', e => handleWidgetLaunchAction(e.detail));
      window.addEventListener('alden-overlay-back', handleNativeOverlayBack);
      window.addEventListener('alden-app-back', handleNativeAppBack);
      consumeNativeWidgetToggles();
      syncNativeWidget();
      syncNativeNotifications();
      loadDeviceCalendars();
      pullNativeCalendarEvents();
      // Show the page only once we know whether this is the app or the widget
      // overlay. The timeout is a safety net if the native call never answers.
      const revealAfterBoot = () => document.documentElement.classList.remove('alden-booting');
      setTimeout(revealAfterBoot, 1500);
      try {
        const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
        if (plugin && typeof plugin.consumePendingLaunch === 'function') {
          plugin.consumePendingLaunch()
            .then(res => { try { handleWidgetLaunchAction(res); } finally { requestAnimationFrame(revealAfterBoot); } })
            .catch(revealAfterBoot);
        } else {
          revealAfterBoot();
        }
      } catch (e) { revealAfterBoot(); }
    }
    setTimeout(moveAppUnderline, 60);
    if (storageProblem) showToast(storageProblem, null, { duration: 9000 });
