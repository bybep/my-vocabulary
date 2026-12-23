/**
 * Import example sentences from the official JMdict_e_examp file.
 *
 *   node scripts/import-jmdict-examples.mjs
 *   node scripts/import-jmdict-examples.mjs --file path/to/JMdict_e_examp
 *
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 * Run supabase/jmdict-examples-migration.sql first.
 */
import { createGunzip } from 'node:zlib';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJmdictExamples } from './example-logic.mjs';

const SOURCE = 'http://ftp.edrdg.org/pub/Nihongo/JMdict_e_examp.gz';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = join(root, 'scripts', '.cache');
const cacheFile = join(cacheDir, 'JMdict_e_examp');

function argFile() {
  const i = process.argv.indexOf('--file');
  return i >= 0 ? process.argv[i + 1] : '';
}

async function readXml(file) {
  if (file.endsWith('.gz')) {
    const chunks = [];
    const stream = createReadStream(file).pipe(createGunzip());
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  }
  const { readFileSync } = await import('node:fs');
  return readFileSync(file, 'utf8');
}

async function download() {
  mkdirSync(cacheDir, { recursive: true });
  console.log('Downloading', SOURCE);
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const gz = Buffer.from(await res.arrayBuffer());
  const { gunzipSync } = await import('node:zlib');
  const xml = gunzipSync(gz).toString('utf8');
  writeFileSync(cacheFile, xml);
  return xml;
}

async function main() {
  const url = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY before importing.');
  }

  const file = argFile();
  let xml;
  if (file) xml = await readXml(file);
  else if (existsSync(cacheFile)) xml = await readXml(cacheFile);
  else xml = await download();

  const rows = parseJmdictExamples(xml);
  if (!rows.length) throw new Error('No example sentences found in the JMdict file.');
  console.log(`Parsed ${rows.length} example rows`);

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Prefer: 'return=minimal'
  };

  const del = await fetch(`${url}/rest/v1/jmdict_examples?id=gte.0`, { method: 'DELETE', headers });
  if (!del.ok) throw new Error(`clear failed: ${del.status} ${await del.text()}`);

  const payload = rows.map((r) => ({
    ent_seq: r.entSeq,
    forms: r.forms,
    readings: r.readings,
    surface: r.surface,
    sentence: r.sentence,
    sentence_en: r.sentenceEn,
    gloss: r.gloss,
    pos: r.pos,
    tatoeba_id: r.tatoebaId,
    char_len: r.charLen
  }));

  for (let i = 0; i < payload.length; i += 400) {
    const chunk = payload.slice(i, i + 400);
    const ins = await fetch(`${url}/rest/v1/jmdict_examples`, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk)
    });
    if (!ins.ok) throw new Error(`insert failed at ${i}: ${ins.status} ${await ins.text()}`);
    console.log(`Inserted ${Math.min(i + chunk.length, payload.length)} / ${payload.length}`);
  }

  const meta = await fetch(`${url}/rest/v1/jmdict_import_meta`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      id: 1,
      source_file: file || 'JMdict_e_examp',
      imported_at: new Date().toISOString(),
      row_count: payload.length
    })
  });
  if (!meta.ok) console.warn('meta upsert skipped:', meta.status, await meta.text());
  console.log('Import complete. Re-run at least monthly to stay within the EDRDG licence.');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
