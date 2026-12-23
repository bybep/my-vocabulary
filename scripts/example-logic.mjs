/** Pure helpers for JMdict example import, ranking, and credits. */

const POS_MAP = [
  [/^(n|n-adv|n-pref|n-suf|n-t|pn)$/i, 'noun'],
  [/^v/i, 'verb'],
  [/^adj/i, 'adjective'],
  [/^adv/i, 'adverb'],
  [/^(exp|int)$/i, 'phrase']
];

export function normalizePos(raw) {
  const k = String(raw || '').replace(/&|;/g, '').trim().toLowerCase();
  for (const [re, pos] of POS_MAP) {
    if (re.test(k)) return pos;
  }
  return k ? 'other' : '';
}

function decodeXml(text) {
  return String(text || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function tags(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(block))) out.push(decodeXml(m[1]));
  return out;
}

function firstTag(block, name) {
  return tags(block, name)[0] || '';
}

export function parseJmdictExamples(xml) {
  const rows = [];
  const entries = String(xml || '').split('<entry>').slice(1);
  for (const raw of entries) {
    const entry = raw.split('</entry>')[0] || '';
    const entSeq = firstTag(entry, 'ent_seq');
    const kebs = tags(entry, 'keb');
    const rebs = tags(entry, 'reb');
    const forms = [...new Set([...kebs, ...rebs].filter(Boolean))];
    const senses = entry.split('<sense>').slice(1);
    for (const senseRaw of senses) {
      const sense = senseRaw.split('</sense>')[0] || '';
      if (!sense.includes('<example>')) continue;
      const gloss = tags(sense, 'gloss').filter(Boolean).slice(0, 3).join('; ');
      const pos = normalizePos(firstTag(sense, 'pos'));
      const examples = sense.split('<example>').slice(1);
      for (const exRaw of examples) {
        const ex = exRaw.split('</example>')[0] || '';
        const jpn = (ex.match(/<ex_sent xml:lang="jpn">([\s\S]*?)<\/ex_sent>/) || [])[1];
        const eng = (ex.match(/<ex_sent xml:lang="eng">([\s\S]*?)<\/ex_sent>/) || [])[1];
        const sentence = decodeXml(jpn || '');
        if (!sentence) continue;
        const src = ex.match(/<ex_srce[^>]*>([\s\S]*?)<\/ex_srce>/);
        rows.push({
          entSeq,
          forms,
          readings: rebs,
          surface: firstTag(ex, 'ex_text'),
          sentence,
          sentenceEn: decodeXml(eng || ''),
          gloss,
          pos,
          tatoebaId: decodeXml(src ? src[1] : ''),
          charLen: [...sentence].length
        });
      }
    }
  }
  return rows;
}

function meaningScore(gloss, meaningEn) {
  const g = String(gloss || '').toLowerCase();
  const m = String(meaningEn || '').toLowerCase().trim();
  if (!m || !g) return 0;
  if (g.includes(m) || m.includes(g)) return 3;
  const words = m.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return words.some((w) => g.includes(w)) ? 2 : 0;
}

export function rankJmdictExamples(rows, query) {
  const term = String(query?.term || '').trim();
  const reading = String(query?.reading || '').trim();
  const pos = String(query?.pos || '').trim().toLowerCase();
  const meaningEn = String(query?.meaningEn || '').trim();
  const matched = (rows || []).filter((row) => {
    const forms = row.forms || [];
    const readings = row.readings || [];
    if (term && !forms.includes(term) && !readings.includes(term)) return false;
    if (reading && !readings.includes(reading) && !forms.includes(reading)) return false;
    return true;
  });
  matched.sort((a, b) => {
    const score = (row) =>
      meaningScore(row.gloss, meaningEn) * 10
      + (pos && row.pos === pos ? 3 : 0)
      - Math.min(row.charLen || [...String(row.sentence || '')].length, 80) / 100;
    return score(b) - score(a);
  });
  const seen = new Set();
  const hits = [];
  for (const row of matched) {
    const key = row.tatoebaId || row.sentence;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push(row);
    if (hits.length >= 5) break;
  }
  return hits;
}

export function tatoebaJapaneseQuery(term, reading) {
  const t = String(term || '').trim();
  const r = String(reading || '').trim();
  if (!t) return '';
  if (r) return `@text "${t}" @transcription ${r}`;
  return `"${t}"`;
}

export function sentenceMatchesTerm(sentence, term, reading) {
  const s = String(sentence || '');
  const t = String(term || '').trim();
  const r = String(reading || '').trim();
  if (t && s.includes(t)) return true;
  if (r && s.includes(r)) return true;
  return false;
}

export function aiDailyLimit(signedIn) {
  return signedIn ? 20 : 5;
}

export function exampleCreditText(hit, lang) {
  const source = String(hit?.source || '');
  const vi = lang === 'vi';
  const ja = lang === 'ja';
  const ai = vi ? 'AI tạo, cần kiểm tra' : ja ? 'AI作成、要確認' : 'AI-generated, needs review';
  const parts = [];
  if (source === 'ai' || hit?.aiGenerated) parts.push(ai);
  else if (source === 'jmdict' || source.startsWith('jmdict')) {
    parts.push(vi ? 'JMdict / EDRDG (CC BY-SA 4.0)' : 'JMdict / EDRDG (CC BY-SA 4.0)');
    if (hit?.tatoebaId) parts.push(`Tatoeba #${hit.tatoebaId}`);
  } else if (source === 'tatoeba' || source.startsWith('tatoeba')) {
    const owner = hit?.owner || 'Tatoeba';
    const license = hit?.license || 'CC BY 2.0 FR';
    parts.push(`Tatoeba · ${owner} · ${license}`);
  }
  if (hit?.translationAi && source !== 'ai' && !hit?.aiGenerated) parts.push(ai);
  return parts.join(' · ');
}
