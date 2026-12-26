const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

function save(text, mode = 'auto') {
  const a = loadApp();
  a.run(`db = defaultData(); db.settings.stripTitle = true; db.entries = []; globalThis.said = []; { const t = showToast; showToast = (m, ...r) => { said.push(m); t(m, ...r); }; } state.composers.inline = makeComposerState('${mode}')`);
  a.getEl('inline-input').value = text;
  a.run("saveComposerEntry('inline')");
  a.entry = () => JSON.parse(a.run('JSON.stringify(db.entries[0] || null)'));
  a.card = a.getEl('saved-card');
  a.shown = () => a.card.classList.contains('is-shown');
  return a;
}

test('after a guess the card says where it went; one tap makes it something else', () => {
  const a = save('Dentist tomorrow 2pm');
  assert.ok(a.shown());
  assert.match(a.card.innerHTML, /<b>Dentist<\/b><span>Saved for tomorrow at 2:00/);
  assert.match(a.card.innerHTML, /aria-pressed="true" class="is-active"><i class="is-log is-ahead"/);
  const { id, timestamp } = a.entry();
  a.run("setSavedType('todo')");
  assert.deepStrictEqual([a.entry().id, a.entry().type, a.entry().isFuture, a.entry().timestamp], [id, 'todo', true, timestamp]);
  a.run("setSavedType('notes')");
  assert.deepStrictEqual([a.entry().type, a.entry().isFuture, a.entry().text], ['notes', false, 'Dentist tomorrow 2pm #health'], 'a note keeps every word');
  a.run("setSavedType('log')");
  assert.deepStrictEqual([a.entry().type, a.entry().isFuture, a.entry().text], ['log', true, 'Dentist #health'], 'read again, with its auto-tag');
  assert.strictEqual(a.run('db.entries.length'), 1);
  assert.deepStrictEqual(a.run('said.length'), 0, 'no toast besides the card');
});

test('a type picked by hand keeps the small message', () => {
  const a = save('Buy milk', 'todo');
  assert.ok(!a.shown());
  assert.strictEqual(a.run('said[0]'), 'Saved to To-Do');
});

test('what repeats can only be a to-do or a note', () => {
  const a = save('Take vitamins every day');
  assert.match(a.card.innerHTML, /setSavedType\('log'\)"[^>]* disabled/);
  a.run("setSavedType('log')");
  assert.strictEqual(a.entry().type, 'todo');
});

test('Undo removes it, and that can be undone; a tap elsewhere puts the card away', () => {
  const a = save('Walked <b>home</b>');
  assert.doesNotMatch(a.card.innerHTML, /<b>home/);
  a.run('undoSavedCard()');
  assert.strictEqual(a.entry(), null);
  assert.ok(!a.shown());
  a.run('triggerToastUndo()');
  assert.strictEqual(a.entry().text, 'Walked <b>home</b>');
  const b = save('Walked home');
  b.run('onTapWithSavedCard({ target: { closest: () => ({}) } })');
  assert.ok(b.shown());
  b.run('onTapWithSavedCard({ target: { closest: () => null } })');
  assert.ok(!b.shown());
});
