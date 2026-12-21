// Values from backups or calendars end up inside inline onclick="fn('...')"
// handlers. They must arrive as exactly the same string and never run as code.
const test = require('node:test');
const assert = require('node:assert');
const { loadApp } = require('./harness');

const decodeAttr = s => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const nasty = ["x');globalThis.__pwned=1;('", 'a"b', 'back\\slash', 'line\nbreak', '<img src=x onerror=1>', 'it\u2028s'];

test('jsArg round-trips any string through an inline handler', () => {
  const { run, ctx } = loadApp();
  for (const v of nasty) {
    ctx.__v = v;
    const attr = run('`f(\'${jsArg(__v)}\')`');
    let got;
    new Function('f', decodeAttr(attr))(x => { got = x; });
    assert.strictEqual(got, v);
    assert.ok(!/"/.test(attr), 'no raw double quote can end the attribute');
  }
});

test('a hostile id from a backup cannot break out of a rendered row', () => {
  const { run, ctx } = loadApp();
  ctx.__id = nasty[0];
  const html = run("renderRailRow(makeDemoEntry({ id: __id, type: 'todo', text: 'hi', timestamp: new Date().toISOString() }), 0, 1)");
  const handlers = [...html.matchAll(/\bon[a-z]+="([^"]*)"/g)].map(m => decodeAttr(m[1])).filter(h => h.includes('pwned'));
  assert.ok(handlers.length > 0, 'the id does appear in handlers');
  for (const h of handlers) {
    // Every name resolves to a harmless callable, so only injected code could set __pwned.
    const stub = new Proxy(function () {}, {
      has: (_, k) => k !== 'globalThis',
      get: (_, k) => (k === Symbol.unscopables ? undefined : stub),
      apply: () => stub,
    });
    globalThis.__pwned = 0;
    new Function('scope', `with (scope) { ${h} }`)(stub);
    assert.strictEqual(globalThis.__pwned, 0, `handler ran injected code: ${h}`);
  }
});
