/* Bulk import limits. One import accepts at most LIMIT valid words. */
const BulkImport = (() => {
  const LIMIT = 500;
  const POS = { a: 'adjective', adj: 'adjective', n: 'noun', v: 'verb', adv: 'adverb', prep: 'preposition', conj: 'conjunction', phr: 'phrase', phrase: 'phrase' };

  function check(count) {
    const n = Math.max(0, Number(count) || 0);
    return { ok: n <= LIMIT, count: n, limit: LIMIT };
  }

  function isJapanese(lang) {
    return String(lang || '').toLowerCase().startsWith('ja');
  }

  function splitFields(line, delim) {
    const parts = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else quoted = false;
        } else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) { parts.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    parts.push(cur.trim());
    return parts;
  }

  function splitLine(line) {
    if (line.includes('|')) return splitFields(line, '|');
    if (line.includes('\t')) return splitFields(line, '\t');
    if (line.includes(';')) return splitFields(line, ';');
    if (line.includes(',')) return splitFields(line, ',');
    return [line];
  }

  function takeMarkedFields(parts) {
    const kept = [];
    let example = '';
    let exampleTranslation = '';
    parts.forEach(part => {
      const marked = String(part || '').match(/^(例|訳)\s*[:：]\s*([\s\S]*)$/);
      if (!marked) { kept.push(part); return; }
      if (marked[1] === '例') example = marked[2].trim();
      else exampleTranslation = marked[2].trim();
    });
    return { parts: kept, example, exampleTranslation };
  }

  /* Parse paste/file text into card fields. Supports:
     word|meaning
     word<TAB>meaning
     word,meaning
     Japanese 3-column: word|furigana|meaning
     Other 3-column: word|IPA|meaning or word|pos|meaning
     word|pos|reading|meaning
     Optional trailing fields: 例: sentence and 訳: translation
  */
  function parse(text, opts = {}) {
    const lang = opts.lang || '';
    const t = typeof opts.t === 'function' ? opts.t : (key, vars) => key;
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const out = [], errors = [];
    lines.forEach((raw, idx) => {
      const line = raw.trim();
      if (!line) return;
      if (/^(word|front|term)\b/i.test(line) && /meaning|back|definition/i.test(line)) return;
      const marked = takeMarkedFields(splitLine(line));
      const parts = marked.parts;

      let front = '', back = '', pronunciation = '', partOfSpeech = '';
      if (parts.length >= 4) {
        front = parts[0];
        partOfSpeech = POS[parts[1].toLowerCase()] || parts[1];
        pronunciation = parts[2];
        back = parts.slice(3).join(' | ');
      } else if (parts.length === 3) {
        front = parts[0];
        if (isJapanese(lang)) {
          pronunciation = parts[1];
          back = parts[2];
        } else if (/^\/.+\/$/.test(parts[1]) || parts[1].startsWith('/')) {
          pronunciation = parts[1];
          back = parts[2];
        } else {
          partOfSpeech = POS[parts[1].toLowerCase()] || parts[1];
          back = parts[2];
        }
      } else if (parts.length === 2) {
        front = parts[0];
        back = parts[1];
      } else {
        errors.push(t('lineNeedWord', { n: idx + 1 }));
        return;
      }
      if (!front || !back) { errors.push(t('lineEmpty', { n: idx + 1 })); return; }
      const hasExample = !!(marked.example || marked.exampleTranslation);
      out.push({
        front, back, pronunciation, partOfSpeech,
        example: marked.example,
        exampleTranslation: marked.exampleTranslation,
        exampleSource: hasExample ? 'manual' : '',
        notes: '',
        line: idx + 1
      });
    });
    return { cards: out, errors };
  }

  function normTerm(value) {
    return String(value || '').trim().toLowerCase();
  }

  function splitDuplicates(cards, existingTerms) {
    const seen = new Set((existingTerms || []).map(normTerm).filter(Boolean));
    const ready = [];
    const duplicates = [];
    (cards || []).forEach(card => {
      const key = normTerm(card.front);
      if (!key || seen.has(key)) duplicates.push(card);
      else {
        seen.add(key);
        ready.push(card);
      }
    });
    return { ready, duplicates };
  }

  return { LIMIT, check, parse, splitDuplicates };
})();
