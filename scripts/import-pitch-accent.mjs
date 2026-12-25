/**
 * Fill pitch_accent for Japanese cards already in the app.
 * Does not insert the full Kanjium dictionary.
 *
 *   node scripts/import-pitch-accent.mjs
 *
 * Reads scripts/.cache/accents.txt when present, otherwise downloads Kanjium accents.txt.
 * Card updates use SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY when both are set.
 * Without those, the script prints the matched card ids and accents.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'scripts', '.cache');
const cacheFile = join(cacheDir, 'accents.txt');
const SOURCE = 'https://raw.githubusercontent.com/mifunetoshiro/kanjium/master/data/source_files/raw/accents.txt';

function loadPitch() {
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(root, 'js', 'pitch.js'), 'utf8') + '\nthis.Pitch = Pitch;', sandbox);
  return sandbox.Pitch;
}

async function accentsText() {
  if (existsSync(cacheFile)) return readFileSync(cacheFile, 'utf8');
  mkdirSync(cacheDir, { recursive: true });
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error('Could not download Kanjium accents.txt');
  const text = await res.text();
  writeFileSync(cacheFile, text);
  return text;
}

const Pitch = loadPitch();
const index = Pitch.buildIndex(await accentsText());
const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!url || !key) {
  console.log('No service role in the environment. Matching stays local.');
  console.log(JSON.stringify({ source: 'Kanjium accents.txt', entries: index.byPair.size }));
  process.exit(0);
}

const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const decks = await fetch(`${url}/rest/v1/decks?select=id,language`, { headers }).then(r => r.json());
const ja = new Set((decks || []).filter(d => String(d.language || '').toLowerCase().startsWith('ja')).map(d => d.id));
const cards = await fetch(`${url}/rest/v1/cards?select=id,deck_id,front,term,reading,pronunciation,pitch_accent`, { headers }).then(r => r.json());
let updated = 0;
let skipped = 0;
for (const card of cards || []) {
  if (!ja.has(card.deck_id) || card.pitch_accent != null) { skipped++; continue; }
  const found = Pitch.lookupIn(index, card.term || card.front, card.reading || card.pronunciation || card.term || card.front);
  if (!found) { skipped++; continue; }
  const res = await fetch(`${url}/rest/v1/cards?id=eq.${card.id}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ pitch_accent: found })
  });
  if (!res.ok) throw new Error(`Update failed for ${card.id}`);
  updated++;
}
console.log(JSON.stringify({ updated, skipped }));
