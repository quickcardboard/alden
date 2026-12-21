// Full-screen sheets lock page scrolling while open (see syncSheetViewport).
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

test('opening the notes editor locks page scroll; closing unlocks it', () => {
  const { run, document } = loadApp();
  run("openFullscreenNoteEditor(null, 'hi')");
  assert.ok(document.documentElement.classList.contains('ql-scroll-lock'));
  run('closeFullscreenNoteEditor()');
  assert.ok(!document.documentElement.classList.contains('ql-scroll-lock'));
});

test('auto-tag rules sheet locks page scroll too', () => {
  const { run, document } = loadApp();
  run('openAutoTagRulesModal()');
  assert.ok(document.documentElement.classList.contains('ql-scroll-lock'));
  run('closeAutoTagRulesModal()');
  assert.ok(!document.documentElement.classList.contains('ql-scroll-lock'));
});

function shrinkViewport(app) {
  app.mockWindow.visualViewport.height = 400;
  app.mockWindow.visualViewport.fire('resize');
}

test('in a browser the keyboard height comes from the visual viewport', () => {
  const app = loadApp();
  shrinkViewport(app);
  assert.strictEqual(app.document.documentElement.style.getPropertyValue('--alden-kb-bottom'), '368px');
});

test('on Android the page never writes the keyboard height (native owns it)', () => {
  const app = loadApp({ capacitor: { isNativePlatform: () => true, Plugins: {} } });
  shrinkViewport(app);
  assert.strictEqual(app.document.documentElement.style.getPropertyValue('--alden-kb-bottom'), '');
});

test('an open sheet is pinned to the visual viewport', () => {
  const app = loadApp();
  app.run("openFullscreenNoteEditor(null, 'hi')");
  shrinkViewport(app);
  assert.strictEqual(app.getEl('notes-fullscreen-modal').style.height, '400px');
});
