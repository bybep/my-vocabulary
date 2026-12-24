import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const storageSrc = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');
const appSrc = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');

function memoryStorage() {
  const data = {};
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

function query(result) {
  const q = {
    select() { return q; },
    order() { return q; },
    eq() { return q; },
    in() { return q; },
    range() { return Promise.resolve(result); },
    maybeSingle() { return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); }
  };
  return q;
}

function loadStore(storage = memoryStorage()) {
  const session = { user: { id: 'user-1', email: 'nhu@example.com' } };
  const tables = {
    decks: [{
      id: 'deck-1', owner_id: 'user-1', title: 'Japanese', description: '',
      language: 'ja', language_label: '', visibility: 'private',
      created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
    }],
    cards: [{
      id: 'card-1', deck_id: 'deck-1', front: '猫', back: 'mèo',
      created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
    }],
    card_progress: [],
    learning_history: [],
    study_log: []
  };
  const sb = {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      async signOut() { return { error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }
    },
    from(table) {
      return query({ data: tables[table] || [], error: null });
    }
  };
  const context = {
    console,
    crypto: globalThis.crypto,
    localStorage: storage,
    sessionStorage: memoryStorage(),
    window: {
      APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' },
      supabase: { createClient: () => sb }
    }
  };
  context.window.localStorage = context.localStorage;
  context.window.sessionStorage = context.sessionStorage;
  vm.createContext(context);
  vm.runInContext(storageSrc, context);
  return { Store: vm.runInContext('Store', context), localStorage: storage };
}

test('overview boot shows cached decks before the network reload finishes', () => {
  const start = appSrc.indexOf('async function bootApp()');
  const end = appSrc.indexOf('async function start()');
  const boot = appSrc.slice(start, end);
  const cacheAt = boot.indexOf('peekAppCache');
  const loadAt = boot.indexOf('await Store.load');
  assert.ok(cacheAt >= 0, 'boot should read the cached overview data');
  assert.ok(loadAt > cacheAt, 'cached overview should paint before waiting for Store.load');
  assert.match(boot, /route\(\)/);
});

test('overview does not wait for the profile request before the first dashboard paint', () => {
  const start = appSrc.indexOf('async function bootApp()');
  const end = appSrc.indexOf('async function start()');
  const boot = appSrc.slice(start, end);
  const loadAt = boot.indexOf('await Store.load');
  const routeAt = boot.indexOf('route()', loadAt);
  const profileWait = boot.indexOf('await profileTask');
  assert.ok(loadAt >= 0 && routeAt > loadAt);
  assert.ok(profileWait === -1 || routeAt < profileWait, 'dashboard should render before awaiting profile');
});

test('a later visit can restore the signed-in deck snapshot', async () => {
  const storage = memoryStorage();
  const first = loadStore(storage);
  first.Store.initClient();
  await first.Store.getSession();
  await first.Store.load();
  assert.equal(first.Store.get().decks.length, 1);

  const second = loadStore(storage);
  second.Store.initClient();
  await second.Store.getSession();
  const cached = second.Store.peekAppCache();
  assert.equal(cached?.decks?.[0]?.title, 'Japanese');
  assert.equal(cached?.cards?.[0]?.front, '猫');
});
