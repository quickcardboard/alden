// Small fakes shared by the behaviour tests.

// Native-app Capacitor stub: isNativePlatform() true, plugins optional.
function nativeCapacitor(plugins = {}) {
  return { isNativePlatform: () => true, Plugins: plugins };
}

// Minimal asynchronous IndexedDB. `fail: true` makes every write abort.
function fakeIndexedDB({ fail = false } = {}) {
  const data = new Map();
  const stats = { puts: 0 };
  const later = fn => setTimeout(fn, 0);
  const database = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    transaction() {
      const tx = {};
      tx.objectStore = () => ({
        put(value, key) {
          stats.puts++;
          later(() => {
            if (fail) { tx.onabort && tx.onabort(); return; }
            data.set(key, value);
            tx.oncomplete && tx.oncomplete();
          });
        },
        get(key) {
          const rq = {};
          later(() => { rq.result = data.get(key); rq.onsuccess && rq.onsuccess(); });
          return rq;
        },
      });
      return tx;
    },
  };
  return {
    data,
    stats,
    open() {
      const req = {};
      later(() => { req.result = database; req.onsuccess && req.onsuccess(); });
      return req;
    },
  };
}

const tick = (ms = 20) => new Promise(r => setTimeout(r, ms));

module.exports = { nativeCapacitor, fakeIndexedDB, tick };
