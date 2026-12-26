// On this day, good days, saved pile, finally done, and the two monthly cards.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const NOW = new Date(2027, 0, 5, 12).getTime(); // Tuesday 5 January 2027
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(NOW); }
  static now() { return NOW; }
}
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const day = (y, m, d, h = 10) => new Date(y, m - 1, d, h).toISOString();
const ago = (n, h = 10) => { const x = new Date(NOW); x.setDate(x.getDate() - n); x.setHours(h, 0, 0, 0); return x.toISOString(); };
let n = 0;
const log = (text, timestamp, more = {}) => ({ id: 'e' + (++n), type: 'log', text, timestamp, hasTime: true, isDated: true, ...more });
function app(entries, story = {}) {
  const a = loadApp({ globals: { Date: FixedDate }, capacitor: nativeCapacitor() });
  a.ctx.__e = JSON.parse(JSON.stringify(entries)); a.ctx.__s = story;
  a.run('db = defaultData(); db.entries = __e; db.settings.story = __s;');
  a.json = code => JSON.parse(a.run(`JSON.stringify(${code})`));
  a.facts = fn => a.json(`${fn}(storyMoments(new Date()), Date.now())`);
  return a;
}
const key = iso => { const d = new Date(iso), p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

test('on this day: a year or a month ago, in your words', () => {
  const f = app([log('Finally made it up the Chief with Maya #hike', day(2026, 1, 5)), log('Tried the new ramen place downtown', day(2026, 12, 5)), log('Quiet day at home with a book', day(2026, 12, 6))]).facts('factThisDay').sort((x, y) => y.score - x.score);
  assert.deepStrictEqual(f.map(x => [x.data.text, x.data.years]), [['Finally made it up the Chief with Maya', 1], ['Tried the new ramen place downtown', 0]]);
  assert.deepStrictEqual(f[0].data.names, ['Maya']);
});

test('on this day: nothing heavy, no rough days, no chores, nobody else’s words', () => {
  const at = day(2026, 1, 5), rough = day(2025, 1, 5);
  const a = app([log('Sat with mom at the hospital all day', at), log('Completed: Clean out the whole garage', at), log('Ten easy ramen broths to make\n#saved', at), log('Argued about money the whole evening', rough)], { days: { [key(rough)]: 0 } });
  assert.deepStrictEqual(a.facts('factThisDay'), []);
});

function moods(good, other) { // days with Maya on them are good, the rest are not
  const days = {}, entries = [];
  for (let i = 1; i <= good + other; i++) {
    const at = ago(i), isGood = i <= good;
    days[key(at)] = isGood ? 4 : 2;
    entries.push(log(isGood && i % 5 ? 'Long walk with Maya' : 'Answered some email', at));
  }
  return app(entries, { days });
}
test('good days: names who is there on good days and rarely on others', () => {
  const [f] = moods(10, 10).facts('factGoodDays');
  assert.deepStrictEqual([f.data.who, f.data.isName, f.data.count, f.data.good], ['Maya', true, 8, 10]);
  assert.deepStrictEqual(f.data.rest, [{ t: 'walk', name: false }]);
});
test('good days: not from a few moods, and not when it is there every day', () => {
  assert.deepStrictEqual(moods(6, 5).facts('factGoodDays'), []);
  const days = {}, entries = [];
  for (let i = 1; i <= 24; i++) { days[key(ago(i))] = i % 2 ? 4 : 1; entries.push(log('Lunch with Maya', ago(i))); }
  assert.deepStrictEqual(app(entries, { days }).facts('factGoodDays'), []);
});

const saved = (text, days) => log(`${text}\nhttps://www.example.com/a?id=2\n#saved`, ago(days), { type: 'notes' });
test('saved pile: a few weeks old, with its site', () => {
  const f = app([saved('Ramen broths at home', 21), saved('Fresh', 3), saved('Ancient', 300)]).facts('factSaved');
  assert.deepStrictEqual(f.map(x => [x.data.text, x.data.site, x.data.weeks]), [['Ramen broths at home', 'example.com', 3]]);
});
test('saved pile: Open opens it; Let it go removes entry and card, Undo brings both back', () => {
  const e = saved('Ramen broths at home', 21);
  const a = app([e], { cards: [{ id: 'c', type: 'saved', subject: e.id, at: ago(0), seen: true, data: { entryId: e.id, text: 'Ramen', site: 'example.com', weeks: 3 } }] });
  a.run('globalThis.opened = ""; window.open = u => { opened = u; }; storyUI.cardId = "c"; openSavedLink()');
  assert.strictEqual(a.run('opened'), 'https://www.example.com/a?id=2');
  a.run('letSavedGo()');
  assert.deepStrictEqual([a.run('db.entries.length'), a.run('storyCards().length')], [0, 0]);
  a.run('triggerToastUndo()');
  assert.deepStrictEqual([a.run('db.entries.length'), a.run('storyCards().length')], [1, 1]);
});

const todo = (madeDaysAgo, more) => ({ ...log('Fix the leaky tap', ago(2)), type: 'todo', id: `id_${new Date(ago(madeDaysAgo)).getTime()}_1`, archived: true, completedAt: ago(1), isDated: false, ...more });
test('finally done: how long it really waited', () => {
  assert.strictEqual(app([todo(48)]).facts('factDone')[0].data.days, 47);
  assert.strictEqual(app([todo(90, { isDated: true, doneFrom: { timestamp: ago(41) } })]).facts('factDone')[0].data.days, 40, 'a dated one counts from its date');
  assert.deepStrictEqual(app([todo(90, { isDated: true, doneFrom: { timestamp: ago(1) } })]).facts('factDone'), [], 'planned ahead and done on time is not late');
  assert.deepStrictEqual(app([todo(10), { ...todo(60), repeat: 'weekly' }, { ...todo(60), id: 'res_1' }, { ...todo(60), completedAt: null }]).facts('factDone'), []);
});
test('finally done: put back on the list, its card goes', () => {
  const e = todo(48), a = app([e], { cards: [{ id: 'c', type: 'done', subject: e.id, at: ago(0), data: { entryId: e.id, text: 'x', days: 47 } }] });
  assert.strictEqual(a.run('storyCards().length'), 1);
  a.run('undoCompletion(db.entries[0])');
  assert.strictEqual(a.run('storyCards().length'), 0);
});

const december = (count, photos) => Array.from({ length: count }, (_, i) => log(i < photos ? `Photo number ${i} ${'of the sea '.repeat(i)}` : 'Wrote a bit', day(2026, 12, 1 + i), i < photos ? { photo: PNG } : {}));
test('month in numbers: last month, without the zeros', () => {
  const [f] = app([...december(20, 2), log('Older', day(2026, 11, 3)), log('Older', day(2026, 10, 3))], { days: { '2026-12-09': 4 } }).facts('factMonth');
  assert.deepStrictEqual(f.data.numbers, [{ n: 20, t: 'entries' }, { n: 2, t: 'photos' }, { n: 1, t: 'good day' }]);
  assert.deepStrictEqual([f.data.fullest, f.data.days, f.data.of], ['yet', 20, 31]);
  assert.deepStrictEqual(app(december(20, 0)).facts('factMonth'), [], 'one number is not a card');
});
test('photo of the month: a good day first; Pick another goes round', () => {
  const list = december(5, 4), a = app(list, { days: { '2026-12-02': 4, '2026-12-04': 0 } });
  const [f] = a.facts('factPhoto');
  assert.strictEqual(f.data.entryId, list[1].id);
  a.ctx.__c = { id: 'c', type: 'photo', subject: f.subject, at: ago(0), data: f.data };
  a.run("db.settings.story.cards = [__c]; storyUI.cardId = 'c'");
  const seen = [1, 2, 3].map(() => { a.run('pickAnotherPhoto()'); return a.run('currentStory().data.entryId'); });
  assert.strictEqual(seen[2], list[1].id, 'back to the first after all of them');
  assert.ok(!seen.includes(list[3].id), 'never the rough day');
  assert.match(a.run('storyCardSVG(currentStory())'), /<image href="data:image\/png;base64,/);
  a.run("db.entries.find(e => e.id === currentStory().data.entryId).photo = 'https://evil.example/x.png'");
  assert.doesNotMatch(a.run('storyCardSVG(currentStory())'), /<image/, 'nothing is loaded from elsewhere');
});
test('a month gets one of the two monthly cards, and they take turns', () => {
  const list = december(20, 4);
  const pick = cards => app(list, { cards }).json('pickStory()');
  const first = pick([]);
  assert.strictEqual(first.type, 'month');
  const card = (type, month, days) => ({ id: type + days, type, subject: month, at: ago(days), data: { month, entryId: list[0].id } });
  assert.ok(!['month', 'photo'].includes((pick([card('month', '2026-12', 5)]) || {}).type));
  const filler = [1, 2, 3].map(i => ({ id: 'f' + i, type: 'busiest', subject: 'x' + i, at: ago(7 * i), data: {} }));
  assert.strictEqual(pick([...filler, card('month', '2026-11', 30)]).type, 'photo');
});
test('hidden names are gone from every new card', () => {
  const a = app([]);
  const d = { entryId: 'x', text: 'Tea with Zoë', names: ['Zoë'], at: ago(9), years: 1, who: 'Zoë', isName: true, count: 5, good: 7, rest: [{ t: 'Zoë', name: true }], days: 40, month: '2026-12' };
  for (const type of ['thisday', 'gooddays', 'done', 'photo']) {
    a.ctx.__c = { id: 'c', type, at: ago(0), data: d };
    assert.ok(a.run('storyHasNames(__c)'), type);
    assert.match(a.run('storyCardSVG(__c)'), /Zoë/, type);
    assert.doesNotMatch(a.run('storyCardSVG(__c, { hide: true })'), /Zoë/, type);
  }
});
