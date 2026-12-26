// Alden's cards: what gets said, when, and what is kept (28-30 story files).
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const NOW = '2026-12-22T12:00:00'; // a Tuesday
const at = (days, h = 10, m = 0) => { const d = new Date(NOW); d.setDate(d.getDate() - days); d.setHours(h, m, 0, 0); return d.toISOString(); };
let n = 0;
const log = (text, days, extra = {}) => ({ id: 'e' + (++n), type: 'log', text, timestamp: at(days, extra.h, extra.m), hasTime: true, isDated: true, ...extra });
function app(entries, settings = {}) {
  return loadApp({ capacitor: nativeCapacitor(), storage: { alden_mvp_v15: JSON.stringify({ settings, entries }) } });
}
const facts = (a, fn, ms = false) => JSON.parse(a.run(`JSON.stringify((() => { const now = new Date('${NOW}'); return ${fn}(storyMoments(now), ${ms ? 'now.getTime()' : 'now'}); })())`));
const maya = () => [log('Ramen with Maya #food', 1), log('Long call with Maya', 4), log('Lunch and Maya paid #food', 9), log('Hike, then Maya cooked #food', 15), log('Coffee', 16)];

test('mentions: counts a name once per entry and knows it is a name', () => {
  const [f] = facts(app(maya()), 'factMentions', true);
  assert.strictEqual(f.data.who, 'Maya');
  assert.strictEqual(f.data.count, 4);
  assert.strictEqual(f.data.isName, true);
  assert.strictEqual(f.data.around, 'food');
});

test('mentions: a name in a three-word entry counts, a title does not', () => {
  const [f] = facts(app([1, 2, 3, 4].map(d => log('Dinner with Maya', d))), 'factMentions', true);
  assert.strictEqual(f.data.who, 'Maya');
  assert.deepStrictEqual(facts(app([1, 2, 3, 4].map(d => log('Team Architecture Review', d))), 'factMentions', true), []);
});

test('mentions: ordinary words and sentence starts are not names', () => {
  const list = [1, 2, 3, 4, 5].map(d => log('Coffee before standup. Email sent on Monday', d));
  assert.deepStrictEqual(facts(app(list), 'factMentions', true), []);
});

test('hiding names removes them from the title and the balloons', () => {
  const a = app(maya());
  a.run(`globalThis.C = { id: 'a', type: 'mentions', at: '${at(0)}', data: { who: 'Maya', isName: true, count: 4, words: [{ t: 'Alex', name: true }, { t: 'ramen' }], around: '' } }`);
  assert.match(a.run('storyCardSVG(C)'), /Maya[\s\S]*Alex|Alex[\s\S]*Maya/);
  assert.doesNotMatch(a.run('storyCardSVG(C, { hide: true })'), /Maya|Alex/);
});

test('hiding names also covers names with accents inside a quoted idea', () => {
  const a = app([log('Tea with Zoë', 3), log('What if Zoë and I open a tea bar #idea', 2, { h: 23, m: 40 })]);
  const [f] = facts(a, 'factIdea', true);
  assert.deepStrictEqual(f.data.names, ['Zoë']);
  assert.strictEqual(f.data.late, true);
  a.run(`globalThis.C = { id: 'a', type: 'idea', at: '${at(0)}', data: ${JSON.stringify(f.data)} }`);
  assert.doesNotMatch(a.run('storyCardSVG(C, { hide: true })'), /Zoë/);
});

test('busiest day: only when one day stands out', () => {
  const tower = [...Array.from({ length: 9 }, () => log('Busy', 5)), log('a', 1), log('b', 2), log('c', 3)];
  const [f] = facts(app(tower), 'factBusiest');
  assert.strictEqual(f.data.day, 'Thursday');
  assert.deepStrictEqual([f.data.count, f.data.total, f.data.big], [9, 12, 2]);
  assert.deepStrictEqual(facts(app([1, 2, 3, 4, 5, 6].flatMap(d => [log('x', d), log('y', d)])), 'factBusiest'), []);
});

test('streak: weeks in a row, and a missed week ends it', () => {
  const runs = [2, 9, 16, 23].map(d => log('Run along the seawall', d));
  const [f] = facts(app([...runs, log('Run', 60)]), 'factStreak');
  assert.deepStrictEqual([f.subject, f.data.count, f.data.unit], ['run', 4, 'week']);
  assert.deepStrictEqual(facts(app([log('Run', 2), log('Run', 9), log('Run', 30)]), 'factStreak'), []);
  assert.deepStrictEqual(facts(app([2, 9, 16, 23].map(d => log('Ran errands', d))), 'factStreak'), []);
});

test('comeback: needs a real gap and an earlier habit', () => {
  const [f] = facts(app([log('Swim at the pool', 2), log('Swam', 120), log('Swam', 130)]), 'factComeback', true);
  assert.deepStrictEqual([f.data.noun, f.data.swim], ['swim', true]);
  assert.deepStrictEqual(facts(app([log('Swim', 2), log('Swam', 20), log('Swam', 130)]), 'factComeback', true), []);
});

test('open to-dos, calendar events and the future never count', () => {
  const a = app([
    log('Run', 1, { type: 'todo' }), log('Run', -2), log('Run', 1, { fromCalendar: true }),
    log('Run', 9, { type: 'todo', completedAt: at(3) }), log('Run', 9, { type: 'todo', completedAt: at(3), completedLogId: 'z' })
  ]);
  assert.strictEqual(a.run(`storyMoments(new Date('${NOW}')).length`), 1);
});

// The days a card came, over the last 201 days of steady logging about these things.
function cardDays(topics) {
  const a = app(Array.from({ length: 400 }, (_, d) => log(topics[d % topics.length], d)));
  return JSON.parse(a.run(`JSON.stringify((() => {
    db.settings.story = { cards: [] }; const out = [];
    for (let i = 200; i >= 0; i--) { const t = new Date('${NOW}'); t.setDate(t.getDate() - i); const c = checkStory(t); if (c) out.push(c.at); }
    return out; })())`)).map(x => new Date(x));
}

test('at most one card a week, at least four days apart, on varying days', () => {
  const days = cardDays(['Ran 5k', 'Dinner with Maya', 'Yoga class', 'Long call with Sam #family', 'Baked bread']);
  assert.ok(days.length >= 24 && days.length <= 30, `got ${days.length} cards in 201 days`);
  const week = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x.getTime(); };
  assert.strictEqual(new Set(days.map(week)).size, days.length);
  days.slice(1).forEach((d, i) => assert.ok(d - days[i] >= 3.9 * 864e5));
  assert.ok(new Set(days.map(d => d.getDay())).size >= 4, 'not always the same weekday');
});

test('with only two things to talk about, cards are fewer but do not dry up', () => {
  const days = cardDays(['Dinner with Maya', 'Coffee']);
  assert.ok(days.length >= 8, `got ${days.length} cards in 201 days`);
  assert.ok(new Date(NOW) - days[days.length - 1] < 45 * 864e5);
});

test('no card without enough to go on', () => {
  assert.strictEqual(app([log('Hi', 1)]).run(`checkStory(new Date('${NOW}'))`), null);
});

test('a new card shows the dot until it is opened', () => {
  const a = app(Array.from({ length: 9 }, (_, i) => ({ ...log('Tea with Maya', 0), timestamp: new Date(Date.now() - (i + 1) * 36e5).toISOString() })));
  a.run('bootFullApp()');
  assert.strictEqual(a.run('storyCards().length'), 1);
  assert.match(a.getEl('app-story-btn').innerHTML, /ql-story-dot/);
  a.run('openStory()');
  assert.doesNotMatch(a.getEl('app-story-btn').innerHTML, /ql-story-dot/);
  assert.strictEqual(JSON.parse(a.store.alden_mvp_v15).settings.story.cards[0].seen, true);
});

test('Back goes from the share preview to the card, then closes', () => {
  const a = app(maya());
  a.getEl('photo-lightbox').classList.add('hidden'); // as in the real page
  a.run(`checkStory(new Date('${NOW}')); openStory(); openStoryShare(); handleNativeAppBack()`);
  assert.strictEqual(a.run('storyUI.view + isStoryOpen()'), 'reporttrue');
  a.run('handleNativeAppBack()');
  assert.strictEqual(a.run('isStoryOpen()'), false);
});

test('a card quoting a deleted entry goes away; clearing data clears the cards', () => {
  const a = app([log('What if the shelf is also a bench #idea', 1)]);
  a.run(`db.settings.story = { cards: [{ id: 'c', type: 'idea', at: '${at(0)}', data: { entryId: db.entries[0].id, text: 'x', at: '${at(1)}', names: [] } }] }`);
  assert.strictEqual(a.run('storyCards().length'), 1);
  a.run('clearAllLocalData()');
  assert.strictEqual(a.run('storyState().cards.length'), 0);
  a.run('triggerToastUndo()');
  assert.strictEqual(a.run('storyCards().length'), 1);
});

test('restoring merges cards and moods instead of replacing them', () => {
  const a = app(maya());
  const card = (id, days, seen) => ({ id, type: 'mood', at: at(days), seen, data: {} });
  const m = JSON.parse(a.run(`JSON.stringify(mergeStories(${JSON.stringify({ cards: [card('b', 1, true), card('a', 9, false)], moods: { b: 4 } })}, ${JSON.stringify({ cards: [card('a', 9, true)], moods: { a: 0 } })}))`));
  assert.deepStrictEqual(m.cards.map(c => [c.id, c.seen]), [['b', true], ['a', true]]);
  assert.deepStrictEqual(m.moods, { a: 0, b: 4 });
});

test('text from entries and backups is escaped on every kind of card', () => {
  const a = app(maya());
  const bad = '<img src=x onerror=1>';
  const data = { who: bad, count: 4, isName: true, words: [{ t: bad }], around: bad, day: bad, total: bad, days: [{ d: bad, n: bad }], big: bad, noun: bad, ing: bad, since: at(9), last: at(90), text: bad, at: at(1), names: [bad], unit: 'week' };
  Object.assign(data, { rest: [{ t: bad }], site: bad, weeks: bad, month: bad, numbers: [{ n: bad, t: bad }], fullest: bad, years: bad, good: bad, entryId: bad });
  for (const type of JSON.parse(a.run('JSON.stringify(STORY_TYPES)'))) {
    a.run(`globalThis.C = { id: 'a', type: '${type}', at: '${at(0)}', data: ${JSON.stringify(data)} }`);
    for (const h of [true, false]) assert.doesNotMatch(a.run(`storyCardSVG(C, { hide: ${h} }) + storyThumbSVG(C)`), /<img/, type);
  }
});

test('a word after "the" is a place or a thing, not a person; a family still is', () => {
  const a = app(maya());
  a.ctx.__m = [{ text: 'Hiked up the Chief with Maya' }, { text: 'Dinner with the Smiths' }];
  assert.deepStrictEqual(JSON.parse(a.run('JSON.stringify([...storyNames(__m).values()])')), ['Maya', 'Smiths']);
});

test('Alden is a cat unless the puppy is chosen, and unknown values fall back', () => {
  const a = app(maya());
  assert.strictEqual(a.run('aldenKind()'), 'cat');
  a.run("setAldenCharacter('puppy')");
  assert.strictEqual(JSON.parse(a.store.alden_mvp_v15).settings.aldenCharacter, 'puppy');
  a.run("setAldenCharacter('constructor')");
  assert.strictEqual(a.run('aldenKind()'), 'cat');
});

test('holding + speaks; lifting the finger does not also toggle the composer', async () => {
  const a = app(maya());
  a.run('globalThis.calls = []; quickVoice = () => calls.push("voice"); toggleInlineComposer = () => calls.push("write");');
  a.run('fabDown({ button: 0 })');
  await new Promise(r => setTimeout(r, 480));
  a.run('fabUp(); fabClick()');
  assert.strictEqual(a.run('calls.join()'), 'voice');
  a.run('fabDown({ button: 0 }); fabUp(); fabClick()');
  assert.strictEqual(a.run('calls.join()'), 'voice,write');
});
