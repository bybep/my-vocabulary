import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const theme = readFileSync(new URL('../js/theme.js', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../js/profile.js', import.meta.url), 'utf8');
const storage = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');
const i18n = readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
const season = readFileSync(new URL('../js/season.js', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../supabase/background-color-migration.sql', import.meta.url), 'utf8');

test('new accent palettes and citrus colors follow the theme tables', () => {
  for (const name of ['momiji', 'indigo', 'sakura', 'kurumi', 'sumi', 'beni']) {
    assert.match(theme, new RegExp(`${name}:\\s*\\{ primary:`));
    assert.match(profile, new RegExp(`value="${name}"`));
  }
  assert.match(theme, /citrus: \{ primary: '#4F7A28'/);
  assert.match(theme, /soft: '#E7F0DA'/);
  assert.match(theme, /brand: '#F08C2E'/);
  assert.match(theme, /bg: '#F1F5EC'/);
  assert.match(theme, /momiji: \{ primary: '#B8452F'/);
  assert.match(theme, /indigo: \{ primary: '#2F4B7C'/);
  assert.match(theme, /bg: '#FBF4F0'/);
});

test('background choice applies immediately and dark mode keeps its own ground', () => {
  assert.match(theme, /myVocabulary\.background/);
  assert.match(theme, /function chooseBackground/);
  assert.match(theme, /white: '#FFFFFF'/);
  assert.match(theme, /cream: '#FAF6EC'/);
  assert.match(theme, /mode === 'dark'\) return '#17181C'/);
  assert.match(profile, /name="backgroundColor"/);
  assert.match(profile, /data-bg-opt="white"/);
  assert.match(i18n, /backgroundColor: 'Màu nền'/);
  assert.match(i18n, /bgAccent: 'Theo màu nhấn'/);
  assert.match(storage, /background_color/);
  assert.match(sql, /background_color text not null default 'accent'/);
  assert.match(sql, /enable row level security/);
});

test('text, cards, december accents, and snow stay readable', () => {
  assert.match(theme, /contrast\(cur, bg\) >= 4\.5/);
  assert.match(css, /--text-muted: #5C5468/);
  assert.match(css, /--border: #D5D0DA/);
  assert.match(css, /html\[data-theme="dark"\][\s\S]*--background: #17181C/);
  assert.match(css, /--text-primary: #ECEEF2/);
  assert.match(css, /html\[data-festive="december"\] \.bar i/);
  assert.match(css, /#C8413B/);
  assert.match(season, /winter: \{ colors: \['#ffffff'\]/);
  assert.match(season, /ctx\.strokeStyle = p\.color/);
});
