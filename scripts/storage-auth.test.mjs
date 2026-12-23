import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const src = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');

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
    insert(rows) {
      const list = Array.isArray(rows) ? rows : [rows];
      q._result = {
        data: list.map((row, i) => ({
          ...row,
          id: row.id || `card-${i + 1}`,
          created_at: row.created_at || '2026-12-23T00:00:00.000Z',
          updated_at: row.updated_at || '2026-12-23T00:00:00.000Z'
        })),
        error: null
      };
      return q;
    },
    range() { return Promise.resolve(q._result || result); },
    then(resolve, reject) { return Promise.resolve(q._result || result).then(resolve, reject); }
  };
  q._result = result;
  return q;
}

function loadStore() {
  const session = { user: { id: 'user-1', email: 'nhu@example.com' } };
  let authCb = null;
  const tables = {
    decks: [{
      id: 'deck-1', owner_id: 'user-1', title: 'Japanese', description: '',
      language: 'ja', language_label: '', visibility: 'private',
      created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
    }],
    cards: [],
    card_progress: [],
    learning_history: [],
    study_log: []
  };
  const sb = {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      onAuthStateChange(cb) {
        authCb = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      }
    },
    from(table) {
      return query({ data: tables[table] || [], error: null });
    }
  };
  const context = {
    console,
    crypto: globalThis.crypto,
    localStorage: memoryStorage(),
    sessionStorage: memoryStorage(),
    window: {
      APP_CONFIG: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'anon' },
      supabase: { createClient: () => sb }
    }
  };
  context.window.localStorage = context.localStorage;
  context.window.sessionStorage = context.sessionStorage;
  vm.createContext(context);
  vm.runInContext(src, context);
  const Store = vm.runInContext('Store', context);
  return { Store, session, fireAuth: (event, next = session) => authCb(event, next) };
}

test('auth refresh keeps signed-in decks so bulk import can reopen the deck', async () => {
  const { Store, fireAuth } = loadStore();
  Store.initClient();
  await Store.getSession();
  Store.onAuthChange(() => {});
  await Store.load();
  assert.equal(Store.get().decks.length, 1);

  fireAuth('TOKEN_REFRESHED');
  assert.equal(Store.get().decks.length, 1, 'token refresh must not wipe loaded decks');

  const created = await Store.createCardsBulk('deck-1', [{ front: '電車', back: 'tàu điện', pronunciation: 'でんしゃ' }]);
  assert.equal(created.length, 1);
  assert.equal(Store.get().decks.some(d => d.id === 'deck-1'), true);
  assert.equal(Store.get().cards.length, 1);
});

test('leaving guest mode still clears guest decks', async () => {
  const { Store } = loadStore();
  Store.enterGuest();
  Store.get().decks.push({ id: 'guest-deck', title: 'Guest' });
  Store.exitGuest();
  assert.equal(Store.get().decks.length, 0);
  assert.equal(Store.isGuest(), false);
});
