    function closeAllFloatingPopovers() {
      closeSettingsTimeDrum();
      if (typeof closeWhenSheet === 'function') closeWhenSheet();
    }
