// The widget's button, the font choice and the listening panel.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const MAIN = 'android/app/src/main/';
const app = (settings = {}) => loadApp({ capacitor: nativeCapacitor(), storage: { alden_mvp_v15: JSON.stringify({ settings, entries: [] }) } });
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
  return .2126 * r + .7152 * g + .0722 * b;
};

test('widget button: Alden stands out on every accent colour', () => {
  const a = app();
  for (const hex of ['#4d7c6f', '#3b6fd4', '#b85d43', '#7a5388', '#000000', '#ffffff', '#808080', '#ffff00', '#0000ff', 'nonsense']) {
    const t = JSON.parse(a.run(`JSON.stringify(aldenTones('${hex}'))`));
    assert.match(t.bg, /^#[0-9a-f]{6}$/, hex);
    assert.match(t.ground, /^#[0-9a-f]{6}$/, hex);
    assert.ok((luminance(t.bg) + .05) / (luminance('#1d2a28') + .05) >= 4.5, `${hex} -> ${t.bg}`);
  }
});

test('widget button: the character and theme colours are sent to the widget', () => {
  const a = app({ aldenCharacter: 'puppy', themeId: 'cobalt' });
  const sent = JSON.parse(a.run(`(() => {
    let got = null; window.Capacitor.Plugins.AldenWidget = { syncWidgetData: p => { got = p; return Promise.resolve(); } };
    syncNativeWidget(); return JSON.stringify(got); })()`));
  assert.strictEqual(sent.character, 'puppy');
  assert.strictEqual(sent.logoBg, a.run("aldenTones('#3b6fd4').bg"));
  const plugin = read(MAIN + 'java/com/alden/app/AldenWidgetPlugin.java');
  for (const key of ['character', 'logoBg', 'logoGround']) assert.ok(plugin.includes(`getString("${key}"`), key);
});

test('fonts: an unknown font falls back to the default, and each font has its files', () => {
  const a = app({ fontFamily: 'comic' });
  a.run('applyFontFamily(db.settings.fontFamily)');
  assert.strictEqual(a.run("document.documentElement.getAttribute('data-font')"), 'default');
  a.run("setFontFamily('literata')");
  assert.strictEqual(a.run("document.documentElement.getAttribute('data-font')"), 'literata');
  assert.strictEqual(a.run('db.settings.fontFamily'), 'literata');
  const css = read('src/styles/01-base-theme.css'), html = read('src/markup/app.html');
  for (const f of JSON.parse(a.run('JSON.stringify(APP_FONTS)'))) {
    assert.ok(html.includes(`data-font-choice="${f}"`), f);
    if (f === 'default') continue;
    assert.ok(css.includes(`html[data-font="${f}"]`), f);
    const name = f[0].toUpperCase() + f.slice(1);
    assert.ok(css.includes(`url('${name}.woff2')`) && fs.existsSync(path.join(ROOT, 'src/assets', `${name}.woff2`)), name);
  }
});

test('dictation: app and widget both use the panel that waits, not the dialog that cuts off', () => {
  const manifest = read(MAIN + 'AndroidManifest.xml');
  assert.ok(manifest.includes('.DictationActivity'));
  assert.ok(manifest.includes('android.permission.RECORD_AUDIO'));
  assert.ok(manifest.includes('android.speech.RecognitionService'));
  for (const f of ['AldenWidgetPlugin', 'QuickCaptureActivity']) {
    const java = read(`${MAIN}java/com/alden/app/${f}.java`);
    assert.ok(java.includes('DictationActivity.class'), f);
    assert.ok(!java.includes('ACTION_RECOGNIZE_SPEECH'), f);
  }
});

test('listening bubble: grows from the pressed button, in the app and the widget', () => {
  const a = app();
  const point = JSON.parse(a.run(`(() => {
    const el = document.getElementById('inline-mic-btn');
    el.getBoundingClientRect = () => ({ left: 100, top: 200, width: 46, height: 46 });
    return JSON.stringify(voiceStartPoint('inline')); })()`));
  assert.deepStrictEqual(point, { x: 123, y: 223, size: 46 });
  const dir = MAIN + 'java/com/alden/app/';
  for (const k of ['x', 'y', 'size']) assert.ok(read(dir + 'AldenWidgetPlugin.java').includes(`getDouble("${k}")`), k);
  assert.ok(read(dir + 'QuickCaptureActivity.java').includes('getSourceBounds()'));
});

test('listening bubble: draws the same Alden as the cards', () => {
  const norm = d => d.replace(/[\s,]+/g, ' ').replace(/([A-Z]) /g, '$1').trim();
  const java = read(MAIN + 'java/com/alden/app/ListeningBubble.java').split('"').filter((_, i) => i % 2).map(norm);
  const js = app().run('ALDENS.cat.sit + ALDENS.puppy.sit');
  const shapes = [...js.matchAll(/ d="([^"]+)"/g)].map(m => norm(m[1]));
  assert.ok(java.includes(shapes[0]), 'cat');
  assert.ok(shapes.filter(d => java.includes(d)).length >= 3, 'cat, puppy ear and fold');
});

test('dictation: the panel is told the light/dark setting', () => {
  const sent = (settings) => { const a = app(settings); return a.run(`(() => {
    let got = null; window.Capacitor.Plugins.AldenWidget = { syncWidgetData: p => { got = p; return Promise.resolve(); } };
    syncNativeWidget(); return got.colorMode; })()`); };
  assert.strictEqual(sent({ colorMode: 'dark' }), 'dark');
  assert.strictEqual(sent({ colorMode: 'light' }), 'light');
  assert.strictEqual(sent({}), 'system');
  assert.ok(read(MAIN + 'java/com/alden/app/AldenWidgetPlugin.java').includes('getString("colorMode"'));
});
