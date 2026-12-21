// Notes stay as written, tapped words are not parsed, dates in search, spoken formatting, Done section.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const app = loadApp();
const { run, getEl } = app;
const j = v => JSON.stringify(v);

test('notes are never parsed, picked by hand or decided by Auto', () => {
  const n = run(`parseEntry('Meet Sam tomorrow at 3pm every monday', makeComposerState('notes'))`);
  assert.strictEqual(n.type, 'notes');
  assert.strictEqual(n.dateDetected, false);
  assert.strictEqual(n.repeat, 'none');
  assert.strictEqual(n.matchedRanges.length, 0);
  assert.strictEqual(n.cleanText, 'Meet Sam tomorrow at 3pm every monday');
  const long = 'Ideas from the workshop:\n- the venue was too small\n- people liked the talk last tuesday\n- next year try a hall';
  const a = run(`parseEntry(${j(long)}, makeComposerState('auto'))`);
  assert.strictEqual(a.type, 'notes');
  assert.strictEqual(a.matchedRanges.length, 0);
  assert.ok(Math.abs(new Date(a.timestamp) - Date.now()) < 5000, 'dated now');
});

test('a tapped word is kept as text and the rest is still parsed; tapping again restores it', () => {
  run(`state.composers.inline = makeComposerState('todo')`);
  getEl('inline-input').value = 'Watch Tomorrow Never Dies at 8pm';
  const on = run(`parseEntry(getEl0(), state.composers.inline)`.replace('getEl0()', j('Watch Tomorrow Never Dies at 8pm')));
  assert.ok(!/tomorrow/i.test(on.cleanText), 'parsed at first');
  run(`setParsedWord('inline', 'Tomorrow', false)`);
  const off = run(`parseEntry('Watch Tomorrow Never Dies at 8pm', state.composers.inline)`);
  assert.strictEqual(off.cleanText, 'Watch Tomorrow Never Dies');
  assert.deepStrictEqual([...off.reminderTimes], ['20:00']);
  assert.strictEqual(off.dismissedRanges.length, 1);
  assert.strictEqual(off.dismissedRanges[0].start, 6);
  run(`setParsedWord('inline', 'Tomorrow', true)`);
  assert.strictEqual(run(`state.composers.inline.dismissedParse.length`), 0);
});

test('dismissed words are saved with the entry, so editing it later does not parse them again', () => {
  run(`db.settings.stripTitle = true; state.composers.inline = makeComposerState('todo'); setParsedWord('inline', 'friday', false)`);
  getEl('inline-input').value = 'Buy Friday magazine';
  run(`saveComposerEntry('inline')`);
  const e = run('db.entries[0]');
  assert.strictEqual(e.text, 'Buy Friday magazine');
  assert.strictEqual(e.isDated, false);
  run(`startInlineEdit(${j(e.id)})`);
  getEl('rowedit-input').value = 'Buy Friday magazine now';
  run(`saveInlineEdit(${j(e.id)})`);
  assert.strictEqual(run(`db.entries.find(x => x.id === ${j(e.id)})`).isDated, false);
});

test('search: only a query that is nothing but a date offers to jump', () => {
  const keys = (q, past = true) => [...run(`searchDateKeys(${j(q)}, ${past})`)];
  const today = new Date();
  const key = d => run(`toLocalDateKey(new Date(${d.getTime()}))`);
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  assert.deepStrictEqual(keys('yesterday'), [key(yest)]);
  assert.deepStrictEqual(keys('march 2028'), ['2028-03-01']);
  assert.deepStrictEqual(keys('jan 15 2028'), ['2028-01-15']);
  assert.deepStrictEqual(keys('2024-02-03'), ['2024-02-03']);
  const tue = keys('tuesday');
  assert.strictEqual(tue.length, 2);
  assert.ok(tue[0] < key(today) && tue[1] > key(today), 'timeline: last one first');
  assert.deepStrictEqual(keys('tuesday', false), tue.slice().reverse(), 'to-do: next one first');
  for (const q of ['dinner tuesday', 'milk', '#friday', '3pm', 'every monday', 'ma']) assert.deepStrictEqual(keys(q), [], q);
});

test('Enter in the search bar goes there and clears the search', () => {
  run(`setAppTab('timeline')`);
  const inp = getEl('timeline-search');
  inp.value = 'jan 15 2028';
  app.ctx.__e = { key: 'Enter', target: inp, preventDefault() {} };
  run(`onSearchKeydown(__e, 'timeline')`);
  assert.strictEqual(run('state.jumpedDateKey'), '2028-01-15');
  assert.strictEqual(inp.value, '');
});

test('spoken formatting', () => {
  const f = (before, said) => run(`applySpokenFormatting(${j(before)}, ${j(said)})`);
  assert.strictEqual(f('', 'groceries next line milk new line eggs'), 'Groceries\nMilk\nEggs');
  assert.strictEqual(f('', 'packing bullet point socks bullet point charger'), 'Packing\n- Socks\n- Charger');
  assert.strictEqual(f('', 'steps next number mix next number bake'), 'Steps\n1. Mix\n2. Bake');
  assert.strictEqual(f('Steps\n1. Mix', 'next number bake'), 'Steps\n1. Mix\n2. Bake');
  assert.strictEqual(f('', 'it went well full stop we should repeat it new paragraph next steps'), 'It went well. We should repeat it\n\nNext steps');
  assert.strictEqual(f('', 'bread comma milk comma and eggs'), 'Bread, milk, and eggs');
  assert.strictEqual(f('First part', 'continues here'), 'First part continues here');
  assert.strictEqual(f('', 'the trial period of the app starts a new line of work'), 'The trial period of the app starts a new line of work');
});

test('dictating a log or to-do keeps the words as said', () => {
  run(`state.composers.inline = makeComposerState('todo')`);
  assert.strictEqual(run(`withDictation('inline', '', 'buy next line cables')`), 'buy next line cables');
  assert.strictEqual(run(`withDictation('notesfs', 'A', 'next line b')`), 'A\nB');
});

test('To-Do: upcoming is limited like the timeline; done is below; archiving keeps the entry', () => {
  run(`db = defaultData(); db.settings.timelineFutureCount = 3; state.appTab = 'todos'; state.activeDateFilter = null; state.jumpedDateKey = null;
    db.entries = [];
    for (let i = 1; i <= 8; i++) db.entries.push(makeDemoEntry({ id: 'f' + i, type: 'todo', text: 'Future ' + i, timestamp: new Date(Date.now() + i * 864e5).toISOString(), isFuture: true }));
    for (let i = 1; i <= 3; i++) db.entries.push(makeDemoEntry({ id: 'd' + i, type: 'todo', text: 'Finished ' + i, archived: true, completedAt: new Date().toISOString() }));
    renderTodos();`);
  let fut = getEl('app-todo-future').innerHTML;
  assert.ok(fut.includes('Future 3') && !fut.includes('Future 4'), 'the nearest three');
  assert.ok(fut.includes('Show all 8 upcoming'));
  run('toggleTodoFuture()');
  assert.ok(getEl('app-todo-future').innerHTML.includes('Future 8'));
  const html = app.html || require('fs').readFileSync(require('path').join(__dirname, '..', 'www', 'index.html'), 'utf8');
  assert.ok(html.indexOf('id="app-todo-active"') < html.indexOf('id="todo-done-section"'), 'done sits below the open to-dos');
  assert.strictEqual(String(getEl('archive-count').textContent), '3');
  run(`archiveDoneTodo('d1')`);
  assert.strictEqual(String(getEl('archive-count').textContent), '2');
  assert.ok(run(`db.entries.some(e => e.id === 'd1')`));
  run('clearArchivedTodos()');
  assert.ok(getEl('todo-archive-toggle').textContent.startsWith('Archived · 3'));
  run('toggleTodoArchive()');
  assert.ok(getEl('todo-archive-list').innerHTML.includes('Finished 1'));
});
