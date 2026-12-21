// Everyday phrases the parser must read the way a person means them.
// Add a case here for every parser bug that gets fixed.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const { run } = loadApp();
const parse = (text, mode = 'auto') => run(`parseEntry(${JSON.stringify(text)}, makeComposerState(${JSON.stringify(mode)}))`);
const clock = r => { const d = new Date(r.timestamp); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

const cases = [
  // [input, expected HH:MM or null, expected title]
  ['pick up kids at 3:30 today', '15:30', 'Pick up kids'],
  ['call at 4:15', '16:15', 'Call'],
  ['standup at 08:45', '08:45', 'Standup'],
  ['gym at 7:30', '07:30', 'Gym'],
  ['train at 14:30', '14:30', 'Train'],
  ['dinner at 7:30 tonight', '19:30', 'Dinner'],
  ['buy milk today', null, 'Buy milk'],
];

for (const [input, time, title] of cases) {
  test(`"${input}"`, () => {
    const r = parse(input);
    if (time) assert.strictEqual(clock(r), time, 'time');
    assert.strictEqual(r.cleanText, title, 'title');
  });
}
