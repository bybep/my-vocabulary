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

function loadStore() {
  const session = { user: { id: 'user-1', email: 'nhu@example.com' } };
  const cards = [{
    id: 'card-1', deck_id: 'deck-1', front: 'あどけない', back: 'ngây thơ',
    pronunciation: '', part_of_speech: '', example: '', example_translation: '', notes: '',
    image_path: '', created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
  }];
  const writes = [];
  function query(table) {
    const q = {
      _table: table,
      _op: 'select',
      _payload: null,
      select() { return q; },
      order() { return q; },
      eq() { return q; },
      in() { return q; },
      insert(rows) { q._op = 'insert'; q._payload = rows; return q; },
      update(row) { q._op = 'update'; q._payload = row; return q; },
      range() {
        const data = table === 'cards' ? cards : table === 'decks' ? [{
          id: 'deck-1', owner_id: 'user-1', title: 'Japanese', description: '',
          language: 'ja', language_label: '', visibility: 'private',
          created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
        }] : [];
        return Promise.resolve({ data, error: null });
      },
      single() { return q.then(result => ({ data: Array.isArray(result.data) ? result.data[0] : result.data, error: result.error })); },
      then(resolve, reject) {
        if (q._op === 'select') {
          const data = table === 'cards' ? cards : table === 'decks' ? [{
            id: 'deck-1', owner_id: 'user-1', title: 'Japanese', description: '',
            language: 'ja', language_label: '', visibility: 'private',
            created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
          }] : [];
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
        const payload = q._payload;
        writes.push(payload);
        if (payload && !Array.isArray(payload) && Object.prototype.hasOwnProperty.call(payload, 'example_vi')) {
          return Promise.resolve({
            data: null,
            error: { message: "Could not find the 'example_vi' column of 'cards' in the schema cache" }
          }).then(resolve, reject);
        }
        const row = Array.isArray(payload) ? payload[0] : payload;
        const saved = { ...cards[0], ...row, id: 'card-1', deck_id: 'deck-1' };
        if (q._op === 'update') cards[0] = saved;
        return Promise.resolve({ data: Array.isArray(payload) ? [saved] : saved, error: null }).then(resolve, reject);
      }
    };
    return q;
  }
  const sb = {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }
    },
    from(table) { return query(table); }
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
  return { Store: vm.runInContext('Store', context), writes, cards };
}

test('card image path is kept when schema cache rejects another column', async () => {
  const { Store, writes, cards } = loadStore();
  Store.initClient();
  await Store.getSession();
  await Store.load();
  assert.equal(Store.get().cards.length, 1);
  const saved = await Store.updateCard('card-1', {
    front: 'あどけない', back: 'ngây thơ', term: 'あどけない', meaningVi: 'ngây thơ',
    imagePath: 'user-1/pixabay-1.webp'
  });
  assert.equal(writes.length, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(writes[0], 'example_vi'), true);
  assert.equal(Object.prototype.hasOwnProperty.call(writes[1], 'example_vi'), false);
  assert.equal(writes[1].image_path, 'user-1/pixabay-1.webp');
  assert.equal(saved.imagePath, 'user-1/pixabay-1.webp');
  assert.equal(cards[0].image_path, 'user-1/pixabay-1.webp');
});
