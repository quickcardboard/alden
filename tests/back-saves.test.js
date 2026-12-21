// Back (and tapping outside the overlay) saves; only Cancel discards.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

function app() {
  const a = loadApp();
  a.run("db.entries = [makeDemoEntry({ id: 'e1', type: 'log', text: 'Original text', timestamp: new Date(Date.now() - 3600e3).toISOString() }), makeDemoEntry({ id: 'n1', type: 'notes', text: 'A note', timestamp: new Date(Date.now() - 7200e3).toISOString() })];");
  a.getEl('photo-lightbox').classList.add('hidden'); // as in the real markup
  a.snapshot = () => a.run('JSON.stringify(db.entries)');
  return a;
}

test('Back on a new overlay entry with text saves it', () => {
  const a = app();
  a.run("openOverlay('log')");
  a.getEl('overlay-input').value = 'Walked the dog';
  a.run('handleNativeOverlayBack()');
  assert.ok(a.run("db.entries.some(e => e.text.includes('Walked the dog'))"));
});

test('Back on an empty new overlay just closes', () => {
  const a = app();
  const before = a.snapshot();
  a.run("openOverlay('log')");
  a.run('handleNativeOverlayBack()');
  assert.strictEqual(a.snapshot(), before);
  assert.ok(!a.getEl('capture-overlay').classList.contains('is-open'));
});

test('tapping outside the overlay saves too', () => {
  const a = app();
  a.run("openOverlay('log')");
  a.getEl('overlay-input').value = 'Tea with Sam';
  a.run('closeOverlayFromBackdrop()');
  assert.ok(a.run("db.entries.some(e => e.text.includes('Tea with Sam'))"));
});

test('Back on an unchanged edit leaves the entry exactly as it was', () => {
  const a = app();
  const before = a.snapshot();
  a.run("openOverlayForEdit('e1')");
  assert.strictEqual(a.run("leaveEditor('overlay')"), false);
  assert.strictEqual(a.snapshot(), before);
});

test('Back on a changed edit saves the change in place', () => {
  const a = app();
  a.run("openOverlayForEdit('e1')");
  a.getEl('overlay-input').value = 'Edited text';
  a.run('handleNativeOverlayBack()');
  assert.strictEqual(a.run("db.entries.find(e => e.id === 'e1').text"), 'Edited text');
  assert.strictEqual(a.run('db.entries.length'), 2, 'no duplicate');
});

test('Back in the notes editor saves a new note', () => {
  const a = app();
  a.run("openFullscreenNoteEditor(null)");
  a.getEl('notes-fs-textarea').value = 'Brand new note';
  a.run('handleNativeAppBack()');
  assert.ok(a.run("db.entries.some(e => e.type === 'notes' && e.text === 'Brand new note')"));
});

test('Back in the notes editor saves edits, and leaves untouched notes alone', () => {
  const a = app();
  const before = a.snapshot();
  a.run("openFullscreenNoteEditor('n1')");
  a.run('handleNativeAppBack()');
  assert.strictEqual(a.snapshot(), before);
  a.run("openFullscreenNoteEditor('n1')");
  a.getEl('notes-fs-textarea').value = 'A note, edited';
  a.run('handleNativeAppBack()');
  assert.strictEqual(a.run("db.entries.find(e => e.id === 'n1').text"), 'A note, edited');
});

test('Back on a new inline entry saves it', () => {
  const a = app();
  a.run('toggleInlineComposer()');
  a.getEl('inline-input').value = 'Inline thought';
  a.run('handleNativeAppBack()');
  assert.ok(a.run("db.entries.some(e => e.text.includes('Inline thought'))"));
});

test('Cancel still discards', () => {
  const a = app();
  const before = a.snapshot();
  a.run("openOverlay('log')");
  a.getEl('overlay-input').value = 'Throw me away';
  a.run('closeOverlay()');
  assert.strictEqual(a.snapshot(), before);
});

test('Back during an inline row edit saves changes and ignores no-ops', () => {
  const a = app();
  const before = a.snapshot();
  a.run("startInlineEdit('e1')");
  a.getEl('rowedit-input').value = 'Original text';
  assert.strictEqual(a.run("leaveEditor('rowedit')"), false);
  assert.strictEqual(a.snapshot(), before);

  a.run("startInlineEdit('e1')");
  a.getEl('rowedit-input').value = 'Changed in place';
  a.run('handleNativeAppBack()');
  assert.strictEqual(a.run("db.entries.find(e => e.id === 'e1').text"), 'Changed in place');
});
