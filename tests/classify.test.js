const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

// Auto mode: log vs to-do vs notes. Each case is (text, expected type).
const cases = [
 ['Buy milk', 'todo'], ['Call mom', 'todo'], ['Need to renew passport', 'todo'], ['Passport renewal due friday', 'todo'],
 ['dentist tomorrow 3pm', 'todo'], ['[ ] email Sam', 'todo'], ['Remember to water plants', 'todo'],
 ['Walked the dog', 'log'], ['Ran 5k this morning', 'log'], ['Coffee with Sam', 'log'], ['Feeling tired today', 'log'],
 ['Slept 7 hours', 'log'], ['Lunch at the new ramen place was great', 'log'], ['Reading Dune', 'log'],
 ['Had a long call with the bank about the mortgage', 'log'], ['Finally fixed the leaky tap', 'log'],
 ['Idea: a widget that shows the weather', 'notes'], ['Meeting notes: budget is tight, hire in Q2, revisit pricing', 'notes'],
 ['Packing list\n- passport\n- charger\n- socks', 'notes'],
 ['Thinking about how we plan the garden next year. The south bed gets the most sun. Tomatoes there. Herbs by the door.', 'notes'],
 ['https://example.com/article on sleep', 'notes'], ['What if the app grouped entries by place?', 'notes'],
 ['Read chapter 4 before the book club', 'todo'], ['We went hiking with the kids', 'log'], ['Got the car serviced', 'log'],
];

test('auto-categorisation picks log, to-do or notes', () => {
  const { run } = loadApp();
  const wrong = [];
  for (const [t, want] of cases) {
    const got = run(`parseEntry(${JSON.stringify(t)}, makeComposerState('auto')).type`);
    if (got !== want) wrong.push(`${JSON.stringify(t)}: want ${want}, got ${got}`);
  }
  assert.deepStrictEqual(wrong, []);
});

test('same-form verbs: "Read ..." is a task, "I read ..." is a log', () => {
  const { run } = loadApp();
  assert.strictEqual(run(`classifyEntryType('Read the lease')`), 'todo');
  assert.strictEqual(run(`classifyEntryType('I read the lease last night')`), 'log');
});
