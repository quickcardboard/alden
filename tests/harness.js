// Test harness: loads the built app (www/index.html) into a Node vm context
// with a fake DOM, window and localStorage. Each call to loadApp() gives a
// completely fresh app instance, so a test can choose what is in storage
// before the app boots.
//
//   const { run, store, mockWindow } = loadApp({ storage: { key: 'value' } });
//   run('db.entries.length')   // evaluate an expression inside the app
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = process.env.ALDEN_HTML || path.join(__dirname, '..', 'www', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const matches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const inline = matches.filter(m => !/src=/i.test(m[0].slice(0, m[0].indexOf('>')))).map(m => m[1]);
const code = inline.join('\n;\n');

// Options:
//   storage     initial localStorage contents
//   capacitor   a fake window.Capacitor (makes isNativeApp() true if it says so)
//   globals     extra globals for the app (e.g. a fake indexedDB)
//   beforeBoot  fn({ store, mockWindow, ctx }) called right before the app runs
function loadApp({ storage = {}, capacitor = null, globals = {}, beforeBoot = null } = {}) {
  function makeEl(id) {
    const classes = new Set();
    const styleMap = {};
    return {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      checked: false,
      disabled: false,
      dataset: {},
      style: Object.assign(styleMap, {
        setProperty(k, v) { styleMap[k] = v; },
        getPropertyValue(k) { return styleMap[k] || ''; },
        removeProperty(k) { delete styleMap[k]; },
      }),
      classList: {
        add(...cs) { cs.forEach(c => classes.add(c)); },
        remove(...cs) { cs.forEach(c => classes.delete(c)); },
        toggle(c, force) {
          if (force === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); return classes.has(c); }
          if (force) classes.add(c); else classes.delete(c); return !!force;
        },
        contains(c) { return classes.has(c); },
      },
      scrollHeight: 60,
      scrollTop: 0,
      scrollLeft: 0,
      clientHeight: 400,
      offsetTop: 100,
      offsetHeight: 40,
      focus() {},
      blur() {},
      select() {},
      click() {},
      setSelectionRange() {},
      appendChild() {},
      removeChild() {},
      remove() {},
      setAttribute(k, v) { this[k] = v; },
      getAttribute(k) { return this[k] || null; },
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      getBoundingClientRect() { return { top: 100, bottom: 140, left: 50, right: 200, width: 150, height: 40 }; },
      scrollIntoView() {},
      scrollTo() {},
    };
  }

  const els = new Map();
  function getEl(id) {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  }

  const store = {};
  const mockWindow = {
    innerWidth: 1024,
    innerHeight: 768,
    visualViewport: {
      height: 768,
      offsetTop: 0,
      listeners: {},
      addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
      fire(type) { (this.listeners[type] || []).forEach(fn => fn()); },
    },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(cb) { return 0; },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    open() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: {
      getItem: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
    },
    location: { href: 'http://localhost/' },
    navigator: { clipboard: { writeText: async () => {} } },
    Blob: class Blob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    crypto: { randomUUID: () => 'uuid-' + Math.random().toString(36).slice(2, 10) },
  };

  const document = {
    body: makeEl('body'),
    documentElement: makeEl('html'),
    getElementById: getEl,
    querySelector: sel => sel.startsWith('#') ? getEl(sel.slice(1)) : makeEl(sel),
    querySelectorAll: () => [],
    createElement: tag => makeEl(tag),
    addEventListener() {},
    removeEventListener() {},
    activeElement: null,
  };

  const ctx = vm.createContext({
    window: mockWindow,
    document,
    localStorage: mockWindow.localStorage,
    navigator: mockWindow.navigator,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: mockWindow.requestAnimationFrame,
    cancelAnimationFrame: mockWindow.cancelAnimationFrame,
    URL: mockWindow.URL,
    URLSearchParams,
    Blob: mockWindow.Blob,
    Date,
    Math,
    JSON,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Set,
    Map,
    Error,
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    btoa: str => Buffer.from(str, 'binary').toString('base64'),
    atob: str => Buffer.from(str, 'base64').toString('binary'),
    escape,
    unescape,
  });

  Object.assign(store, storage);
  if (capacitor) mockWindow.Capacitor = capacitor;
  Object.assign(ctx, globals);
  if (beforeBoot) beforeBoot({ store, mockWindow, ctx });
  vm.runInContext(code, ctx, { filename: 'www/index.html' });
  const run = expr => vm.runInContext(expr, ctx);
  return { run, store, mockWindow, document, ctx, getEl };
}

module.exports = { loadApp, html, htmlPath };
