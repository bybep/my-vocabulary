import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const storageSrc = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');
const appSrc = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const profileSrc = readFileSync(new URL('../js/profile.js', import.meta.url), 'utf8');

function memoryStorage() {
  const data = {};
  return {
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); },
    removeItem(key) { delete data[key]; }
  };
}

function query(result, delayMs = 0) {
  const q = {
    select() { return q; },
    order() { return q; },
    eq() { return q; },
    in() { return q; },
    range() {
      return new Promise(resolve => setTimeout(() => resolve(result), delayMs));
    },
    maybeSingle() {
      return new Promise(resolve => setTimeout(() => resolve(result), delayMs));
    },
    then(resolve, reject) {
      return new Promise(r => setTimeout(() => r(result), delayMs)).then(resolve, reject);
    }
  };
  return q;
}

function loadStore({ delayMs = 0 } = {}) {
  const session = { user: { id: 'user-1', email: 'nhu@example.com' } };
  const calls = [];
  const tables = {
    decks: [{
      id: 'deck-1', owner_id: 'user-1', title: 'Japanese', description: '',
      language: 'ja', language_label: '', visibility: 'private',
      created_at: '2026-12-23T00:00:00.000Z', updated_at: '2026-12-23T00:00:00.000Z'
    }],
    cards: [],
    card_progress: [],
    learning_history: [],
    study_log: [],
    profiles: {
      id: 'user-1',
      full_name: 'Nhu',
      username: 'nhu',
      email: 'nhu@example.com',
      theme: 'light',
      accent_color: 'purple',
      ui_language: 'vi'
    }
  };
  const sb = {
    auth: {
      async getSession() { return { data: { session }, error: null }; },
      async signOut() { return { error: null }; },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }
    },
    from(table) {
      calls.push(table);
      const data = tables[table];
      const result = table === 'profiles'
        ? { data, error: null }
        : { data: data || [], error: null };
      return query(result, delayMs);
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
  vm.runInContext(storageSrc, context);
  const Store = vm.runInContext('Store', context);
  return { Store, calls, localStorage: context.localStorage };
}

test('signed-in load starts cards, progress, history, and study log together', () => {
  const start = storageSrc.indexOf('async function load()');
  const end = storageSrc.indexOf('function deckLangFields');
  const loadFn = storageSrc.slice(start, end);
  assert.match(loadFn, /Promise\.all/);
  assert.match(loadFn, /from\('cards'\)/);
  assert.match(loadFn, /from\('card_progress'\)/);
  assert.match(loadFn, /from\('learning_history'\)/);
  assert.match(loadFn, /from\('study_log'\)/);
});

test('boot fetches the profile while decks are still loading', () => {
  const start = appSrc.indexOf('async function bootApp()');
  const end = appSrc.indexOf('async function start()');
  const boot = appSrc.slice(start, end);
  const profileAt = boot.indexOf('Store.getProfile');
  const loadAt = boot.indexOf('Store.load');
  assert.ok(profileAt >= 0 && loadAt >= 0);
  assert.ok(profileAt < boot.indexOf('await Store.load') || /Promise\.all\(\[[\s\S]*Store\.load[\s\S]*Store\.getProfile/.test(boot));
});

test('profile page paints a cached profile before waiting on the network', () => {
  assert.match(profileSrc, /peekProfile/);
  assert.match(storageSrc, /function peekProfile/);
});

test('a second profile read reuses the first response', async () => {
  const { Store, calls } = loadStore();
  Store.initClient();
  await Store.getSession();
  const first = await Store.getProfile();
  const second = await Store.getProfile();
  assert.equal(first.username, 'nhu');
  assert.equal(second.username, 'nhu');
  assert.equal(calls.filter(name => name === 'profiles').length, 1);
});

test('reload can show the last profile without another profiles query', async () => {
  const first = loadStore();
  first.Store.initClient();
  await first.Store.getSession();
  await first.Store.getProfile();

  const second = loadStore();
  second.localStorage.setItem('myVocabulary.profile', first.localStorage.getItem('myVocabulary.profile'));
  second.Store.initClient();
  await second.Store.getSession();
  const peeked = second.Store.peekProfile();
  assert.equal(peeked?.username, 'nhu');
  assert.equal(second.calls.filter(name => name === 'profiles').length, 0);
});

test('parallel table reads finish sooner than the old sequential load', async () => {
  const { Store } = loadStore({ delayMs: 40 });
  Store.initClient();
  await Store.getSession();
  const started = Date.now();
  await Store.load();
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 160, `load took ${elapsed}ms`);
});
