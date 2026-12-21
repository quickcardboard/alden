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

// The AldenStorage plugin over an in-memory backup folder.
// folder: { files: {name: text}, photos: {name: base64} }, shared between apps
// to simulate "uninstall, reinstall, restore from the same folder".
function fakeBackupFolder({ chosen = true } = {}) {
  const folder = { chosen, files: {}, photos: {}, calls: { pick: 0, photoWrites: 0 } };
  folder.plugin = {
    async getBackupFolder() { return folder.chosen ? { uri: 'content://tree/backup', name: 'AldenBackup' } : { uri: '', name: '' }; },
    async pickBackupFolder() { folder.calls.pick++; folder.chosen = true; return { uri: 'content://tree/backup', name: 'AldenBackup' }; },
    async writeBackupFiles({ filesJson, silent }) {
      if (!folder.chosen) { if (silent) return { needsFolder: true, written: 0 }; folder.calls.pick++; folder.chosen = true; }
      const files = JSON.parse(filesJson);
      Object.assign(folder.files, files);
      return { written: Object.keys(files).length, folderName: 'AldenBackup' };
    },
    async writeBackupPhotos({ photosJson }) {
      if (!folder.chosen) return { needsFolder: true, written: 0 };
      const photos = JSON.parse(photosJson);
      folder.calls.photoWrites += Object.keys(photos).length;
      Object.assign(folder.photos, photos);
      return { written: Object.keys(photos).length };
    },
    async readBackupFolder() {
      if (!folder.chosen) { folder.calls.pick++; folder.chosen = true; }
      const md = {};
      Object.keys(folder.files).filter(n => n.endsWith('.md')).forEach(n => { md[n] = folder.files[n]; });
      return { jsonText: folder.files['_alden_backup.json'] || '', mdFilesJson: JSON.stringify(md), folderName: 'AldenBackup', uri: 'content://tree/backup' };
    },
    async readBackupPhoto({ name }) {
      const b = folder.photos[name];
      return b ? { found: true, mime: 'image/jpeg', base64: b } : { found: false };
    },
  };
  return folder;
}

module.exports = { nativeCapacitor, fakeIndexedDB, fakeBackupFolder, tick };
