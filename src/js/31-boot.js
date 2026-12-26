    function updateClock() {
      document.getElementById('phone-clock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    updateClock();
    setInterval(updateClock, 30000);
    setInterval(settleDueTodosNow, 10000);

    document.addEventListener('click', onTapWithSavedCard, true); // before the tap does its work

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
        // Leaving the app: back up now rather than in 20 s, when it may be gone.
        if (typeof runAutoBackup === 'function') runAutoBackup();
        runGoogleBackup();
      } else {
        if (isNativeApp() && !state.isOverlayOnly) {
          db = loadDB();
          idbHydratePhotos();
          Promise.resolve(consumeNativeWidgetToggles()).then(() => refreshCalendar());
          syncNativeNotifications(); // also notices notifications turned on or off meanwhile
          renderAll();
          refreshStory();
          if (autoBackupPending()) scheduleAutoBackup();
          if (googleBackupPending()) scheduleGoogleBackup();
        }
        if (db.settings.biometricLock && state.hiddenAt && Date.now() - state.hiddenAt > 30000) lockApp();
      }
    });
    applyTheme(db.settings.themeId, db.settings.themeId === 'custom' ? db.settings.customAccent : null);
    applyFontScale(db.settings.fontScale || 'md');
    applyFontFamily(db.settings.fontFamily);
    syncDateTimeControlsUI();
    renderGCalSettingsUI();

    // Everything the full app needs. The widget overlay skips this: it never
    // shows the app, and rendering a year of entries costs ~0.5 s on a phone.
    function bootFullApp() {
      setAppTab('timeline');
      if (isNativeApp()) setMobilePane('app');
      else renderPaneVisibility();
      renderAll();
      refreshStory();
      syncAldenCharacterUI();
      idbHydratePhotos();
      if (isNativeApp()) {
        syncNativeWidget();
        syncNativeNotifications();
        loadDeviceCalendars();
        refreshCalendar();
        if (autoBackupPending()) scheduleAutoBackup(5000);
        if (googleBackupPending()) scheduleGoogleBackup(5000);
        maybeWelcome().then(open => {
          if (open) return;
          readGoogleCopy().then(renderGoogleBackup);
          setTimeout(showOpeningTip, 1500); // after what the phone allows is known
        });
      }
      setTimeout(moveAppUnderline, 60);
    }

    if (!isNativeApp()) {
      bootFullApp();
    } else {
      window.addEventListener('alden-widget-launch', e => handleWidgetLaunchAction(e.detail));
      window.addEventListener('alden-overlay-back', handleNativeOverlayBack);
      window.addEventListener('alden-app-back', handleNativeAppBack);
      window.addEventListener('alden-calendar-changed', () => { if (!document.hidden) refreshCalendar(false); });
      // Done was pressed on a reminder while the app was open.
      window.addEventListener('alden-reminder-done', () => { if (!state.isOverlayOnly) consumeNativeWidgetToggles(); });
      // Show the page only once we know whether this is the app or the widget
      // overlay. The timeout is a safety net if the native call never answers.
      const revealAfterBoot = () => document.documentElement.classList.remove('alden-booting');
      setTimeout(revealAfterBoot, 1500);
      const plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AldenWidget;
      const launch = (plugin && typeof plugin.consumePendingLaunch === 'function')
        ? plugin.consumePendingLaunch()
        : Promise.resolve(null);
      // Apply widget check-offs first, so nothing this page saves can undo them.
      Promise.resolve(consumeNativeWidgetToggles())
        .catch(() => {})
        .then(() => launch)
        .then(res => {
          if (res && res.overlayOnly) {
            state.isOverlayOnly = true;
            return idbHydratePhotos().then(() => handleWidgetLaunchAction(res));
          }
          bootFullApp();
          handleWidgetLaunchAction(res);
        })
        .catch(() => { if (!state.isOverlayOnly) bootFullApp(); })
        .finally(() => requestAnimationFrame(revealAfterBoot));
    }
    if (storageProblem) showToast(storageProblem, null, { duration: 9000 });
