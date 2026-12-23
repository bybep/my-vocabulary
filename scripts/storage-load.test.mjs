import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');

function loadSource() {
  const start = src.indexOf('async function load()');
  const end = src.indexOf('function deckLangFields');
  assert.ok(start >= 0 && end > start, 'load() source not found');
  return src.slice(start, end);
}

test('791 card ids make the old card_progress URL longer than 16KB', () => {
  const ids = Array.from({ length: 791 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const url = 'https://tivtyjnxzbzrqqvhnnjo.supabase.co/rest/v1/card_progress?select=*&user_id=eq.6c83a85d-a5e3-44af-8670-4f9944c65906&card_id=in.(' + ids.join(',') + ')';
  assert.ok(url.length > 16 * 1024, `url length ${url.length}`);
});

test('load fetches card progress by user, not by a giant card_id list', () => {
  const loadFn = loadSource();
  assert.equal(loadFn.includes(".in('card_id'"), false);
  assert.match(loadFn, /from\('card_progress'\)/);
  assert.match(loadFn, /eq\('user_id'/);
  assert.match(loadFn, /selectAll/);
});
