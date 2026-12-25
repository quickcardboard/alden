// The daily mood: always there, never asked for (30-story.js, 28-story-facts.js).
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');
const { nativeCapacitor } = require('./fakes');

const now = new Date(2026, 11, 25, 14).getTime(); // a Friday
class FixedDate extends Date {
  constructor(...a) { if (a.length) super(...a); else super(now); }
  static now() { return now; }
}
const KEY = loadApp().run('STORAGE_KEY');
const open = (days = {}, entries = []) => loadApp({ globals: { Date: FixedDate }, capacitor: nativeCapacitor(), storage: { [KEY]: JSON.stringify({ entries, settings: { story: { days } } }) } });
const json = (a, code) => JSON.parse(a.run(`JSON.stringify(${code})`));
const week = { '2026-12-19': 3, '2026-12-21': 2, '2026-12-22': 3, '2026-12-24': 4 };

test('a tap saves today, another face replaces it, the same face clears it', () => {
  const a = open();
  a.run('openStory(); setDayMood(3)');
  assert.deepStrictEqual(json(a, 'JSON.parse(localStorage.getItem(STORAGE_KEY)).settings.story.days'), { '2026-12-25': 3 });
  a.run('setDayMood(1)');
  assert.strictEqual(a.run("dayMood('2026-12-25')"), 1);
  a.run('setDayMood(1)');
  assert.deepStrictEqual(json(a, 'storyState().days'), {});
});

test('an earlier day of the week can be filled in; reopening is back on today', () => {
  const a = open();
  a.run("openStory(); pickMoodDay('2026-12-23'); setDayMood(0); openStory(); setDayMood(4)");
  assert.deepStrictEqual(json(a, 'storyState().days'), { '2026-12-23': 0, '2026-12-25': 4 });
});

test('it is there before the first card, and never asks', () => {
  const a = open();
  a.run('openStory()');
  assert.match(a.getEl('story-modal').innerHTML, /ql-mood[\s\S]*Nothing to show yet/);
  a.run('renderAldenButton()');
  assert.doesNotMatch(a.getEl('app-story-btn').innerHTML, /ql-story-dot/, 'no dot for a day without a mood');
  assert.deepStrictEqual(json(a, 'factMood([], Date.now())'), [], 'no card asking how the week was');
});

test('four logged days make a card that sums them up', () => {
  const [f] = json(open(week), 'factMood([], Date.now())');
  assert.deepStrictEqual([f.data.average, f.data.best, f.data.week.map(x => x.m)], [3, 'Thursday', [3, null, 2, 3, null, 4, null]]);
  const a = open(week);
  a.ctx.__c = { id: 'c', type: 'mood', at: new Date(now).toISOString(), data: f.data };
  const svg = a.run('storyCardSVG(__c) + storyThumbSVG(__c)');
  assert.match(svg, /A mostly good week\.[\s\S]*Thursday was the best of it/);
  assert.doesNotMatch(svg, /undefined|NaN/);
  assert.strictEqual(json(open({ '2026-12-24': 4, '2026-12-23': 2, '2026-12-22': 1 }), 'factMood([], Date.now())').length, 0);
});

test('damaged moods are ignored, and a restore keeps both sides', () => {
  assert.strictEqual(open({ '2026-12-25': 'x' }).run("dayMood('2026-12-25')"), undefined);
  assert.deepStrictEqual(json(open(), "mergeStories({ days: { a: 1, b: 2 } }, { days: { b: 0, c: 4 } }).days"), { a: 1, b: 2, c: 4 });
});
