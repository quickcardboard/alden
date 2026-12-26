const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

// Dates are set from this year, so the tests hold in any month.
const a = loadApp();
a.run(`db = defaultData();
  const NOW = new Date(), D = (back, h = 12) => new Date(NOW.getFullYear(), NOW.getMonth() - back, 5, h).toISOString();
  const E = (id, text, timestamp, more = {}) => makeDemoEntry({ id, type: 'log', text, timestamp, ...more });
  db.entries = [E('m1', 'Seawall with Maya', D(1), { photo: 'idb:1' }), E('m2', 'Lunch with Maya', D(1)), E('m3', 'Party with Maya', D(3), { photo: 'idb:2' }),
    E('s1', 'Miso ramen recipe https://x.co #saved', D(2)), E('s2', 'Ramen for lunch', D(2)), E('n', 'Notes from the talk <b>', D(2), { type: 'notes' }), E('t', 'Send photos to Leo', D(0), { type: 'todo', isDated: false })];
  storyState().days = { [toLocalDateKey(D(1))]: 4, [toLocalDateKey(D(3))]: 0 };
  const month = back => MONTH_FULL[new Date(D(back)).getMonth()];
  const find = q => { const s = readSearch(q, db.entries); const ids = db.entries.filter(s.test).map(e => e.id); return [ids.join(), s.say ? s.say(ids.length).join('') : null]; };`);
const find = q => JSON.parse(a.run(`JSON.stringify(find(${JSON.stringify(q)}))`));
const month = n => a.run(`month(${n})`), year = n => a.run(`new Date(D(${n})).getFullYear()`);

test('people, photos, moods, months and saved things', () => {
  assert.deepStrictEqual(find(`maya photos ${month(1).toLowerCase()}`), ['m1', `1 entry with Maya and a photo, in ${month(1)} ${year(1)}`]);
  assert.deepStrictEqual(find('photos with maya'), ['m1,m3', '2 entries with Maya and a photo']);
  assert.deepStrictEqual(find(`good days in ${month(1)}`), ['m1,m2', `2 entries on good days, in ${month(1)} ${year(1)}`]);
  assert.deepStrictEqual(find('rough days')[0], 'm3');
  assert.deepStrictEqual(find('saved ramen'), ['s1', '1 saved entry with “ramen”']);
  assert.deepStrictEqual(find(`notes ${month(2)} ${year(2)}`)[0], 'n');
});

test('what it does not understand is the plain search, and so is what would find nothing', () => {
  assert.deepStrictEqual(find('ramen'), ['s1,s2', null]);
  assert.deepStrictEqual(find('with maya'), ['m1,m2,m3', null]);
  assert.deepStrictEqual(find('notes from the talk'), ['n', '1 note with “talk”']);
  assert.deepStrictEqual(find('send photos'), ['t', null], 'words of an entry');
  assert.strictEqual(find('it may rain')[1], null);
  assert.strictEqual(find('they march on')[1], null);
  a.run("state.searchExact = 'photos'");
  assert.deepStrictEqual(find('photos'), ['t', null], 'Exact words');
  a.run('state.searchExact = null');
  assert.strictEqual(a.run("readSearch('  ', db.entries)"), null);
});

test('a month without a year is the latest one that has something', () => {
  a.run(`db.entries.push(E('old', 'Old canoe trip', new Date(NOW.getFullYear() - 3, 5, 9).toISOString()))`);
  assert.deepStrictEqual(find('canoe june'), ['old', `1 entry with “canoe”, in June ${a.run('NOW.getFullYear() - 3')}`]);
});

test('the list, the tints and the line follow the search; Go to stays', () => {
  const field = a.getEl('timeline-search');
  a.run("state.appTab = 'timeline'");
  field.value = 'Maya photos';
  a.run('renderRailFeed()');
  assert.match(a.getEl('timeline-search-marks').innerHTML, /<mark class="is-word">Maya<\/mark> <mark class="is-photo">photos<\/mark>/);
  assert.match(a.getEl('timeline-search-dates').innerHTML, /<b>2 entries<\/b> with Maya and a photo/);
  assert.match(a.getEl('timeline-list').innerHTML, /Seawall/);
  assert.doesNotMatch(a.getEl('timeline-list').innerHTML, /Lunch with/);
  field.value = 'photos <img>';
  a.run('renderRailFeed()');
  assert.doesNotMatch(a.getEl('timeline-search-marks').innerHTML + a.getEl('timeline-search-dates').innerHTML, /<img/);
  field.value = 'yesterday';
  a.run('renderRailFeed()');
  assert.match(a.getEl('timeline-search-dates').innerHTML, /Go to/);
  field.value = '';
  a.run('renderRailFeed()');
  assert.strictEqual(a.getEl('timeline-search-marks').innerHTML, '');
});
