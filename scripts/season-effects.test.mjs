import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const season = readFileSync(new URL('../js/season.js', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../js/profile.js', import.meta.url), 'utf8');
const storage = readFileSync(new URL('../js/storage.js', import.meta.url), 'utf8');
const i18n = readFileSync(new URL('../js/i18n.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../supabase/season-effects-migration.sql', import.meta.url), 'utf8');

test('background effects stay on unless localStorage stores an explicit off value', () => {
  assert.match(season, /myVocabulary\.seasonEffects/);
  assert.match(season, /!== '0'/);
  assert.match(season, /function applySeasonEffects/);
  assert.match(season, /stopCurrent\(\)|stopSeasonEffects/);
  assert.match(season, /startSeason\(/);
  assert.match(season, /season-canvas/);
  assert.match(season, /prefers-reduced-motion/);
});

test('profile appearance has an immediate background-effects switch', () => {
  assert.match(profile, /id="seasonEffects"/);
  assert.match(profile, /role="switch"/);
  assert.match(profile, /seasonEffectsHint/);
  assert.match(profile, /seasonEffectsReduced/);
  assert.match(profile, /setSeasonEffects|chooseSeasonEffects/);
  assert.doesNotMatch(profile, /seasonEffects[\s\S]{0,80}profile-save/);
});

test('signed-in season preference syncs to profiles and guests stay local', () => {
  assert.match(storage, /season_effects/);
  assert.match(storage, /seasonEffects/);
  assert.match(storage, /isGuest\(\)/);
  assert.match(sql, /season_effects boolean not null default true/);
  assert.match(sql, /enable row level security|profiles_update_own/);
});

test('switch copy and styles cover Vietnamese, English, Japanese, and both themes', () => {
  assert.match(i18n, /seasonEffects: 'Hiệu ứng nền'/);
  assert.match(i18n, /seasonEffectsHint: 'Tuyết rơi và biểu tượng theo mùa'/);
  assert.match(i18n, /seasonEffects: 'Background effects'/);
  assert.match(i18n, /seasonEffects: '背景エフェクト'/);
  assert.match(css, /\.season-switch/);
  assert.match(css, /html\[data-theme="dark"\][\s\S]*--primary/);
});
