/* profiles.js — named library snapshots in IndexedDB.
   Snapshots can be several MB (thousands of channels), so they do not live in
   localStorage. Nothing leaves the device. */

(function (global) {
  'use strict';

  var DB_NAME = 'opentv-profiles';
  var STORE = 'profiles';
  var VERSION = 1;
  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB is not available'));
        return;
      }
      var req = global.indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbPromise;
  }

  function store(mode) {
    return open().then(function (db) {
      return db.transaction(STORE, mode).objectStore(STORE);
    });
  }

  function request(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function all() {
    return store('readonly').then(function (s) { return request(s.getAll()); }).then(function (rows) {
      return Array.isArray(rows) ? rows : [];
    });
  }

  function get(id) {
    return store('readonly').then(function (s) { return request(s.get(id)); });
  }

  function put(profile) {
    return store('readwrite').then(function (s) { return request(s.put(profile)); });
  }

  function del(id) {
    return store('readwrite').then(function (s) { return request(s.delete(id)); });
  }

  global.Profiles = { all: all, get: get, put: put, del: del };
})(window);
