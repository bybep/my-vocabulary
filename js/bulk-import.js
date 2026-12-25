/* Bulk import limits. One import accepts at most LIMIT valid words. */
const BulkImport = (() => {
  const LIMIT = 500;
  const POS = { a: 'adjective', adj: 'adjective', n: 'noun', v: 'verb', adv: 'adverb', prep: 'preposition', conj: 'conjunction', phr: 'phrase', phrase: 'phrase' };

  function check(count) {
    const n = Math.max(0, Number(count) || 0);
    return { ok: true, count: n, limit: LIMIT, batched: n > LIMIT };
  }

  function stripReading(value) {
    const s = String(value || '').trim();
    const inner = s.replace(/^\/+|\/+$/g, '').trim();
    if (inner !== s && /^[A-Za-züÜvV0-9āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ\s'’-]+$/.test(inner)) return inner;
    return s;
  }

  const SHEET_FIELDS = [
    { key: 'stt', labels: ['stt', 'no', 'num', '#', '序号'] },
    { key: 'term', labels: ['tu tieng trung', 'tu', 'hanzi', 'word', 'term', 'front', '单词', '汉字', '単語'] },
    { key: 'reading', labels: ['phien am', 'pinyin', 'reading', 'furigana', 'phat am', 'pronunciation', '読み', 'ふりがな'] },
    { key: 'pos', labels: ['loai tu', 'tu loai', 'pos', 'part of speech', '词性', '品詞'] },
    { key: 'meaning', labels: ['nghia tieng viet', 'nghia', 'meaning', 'definition', 'back', '意味'] },
    { key: 'example', labels: ['dat cau', 'vi du', 'example', 'sentence', '例句', '例文'] },
    { key: 'exampleReading', labels: ['phien am cau', 'example reading', 'sentence reading', '例句拼音'] },
    { key: 'exampleVi', labels: ['nghia cua cau', 'dich cau', 'example translation', 'translation', '訳', '译'] }
  ];

  function foldHeader(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff#]+/g, ' ')
      .trim();
  }

  function guessMap(headerCells) {
    const map = {};
    SHEET_FIELDS.forEach(f => { map[f.key] = -1; });
    const used = new Set();
    const candidates = [];
    (headerCells || []).forEach((cell, idx) => {
      const h = foldHeader(cell);
      if (!h) return;
      SHEET_FIELDS.forEach(f => {
        let score = 0;
        f.labels.forEach(lb => {
          if (h === lb) score = Math.max(score, 1000 + lb.length);
          else if (h.includes(lb)) score = Math.max(score, lb.length);
          else if (h.length >= 3 && lb.includes(h)) score = Math.max(score, h.length);
        });
        if (score) candidates.push({ idx, key: f.key, score });
      });
    });
    candidates.sort((a, b) => b.score - a.score || a.idx - b.idx);
    candidates.forEach(c => {
      if (map[c.key] >= 0 || used.has(c.idx)) return;
      map[c.key] = c.idx;
      used.add(c.idx);
    });
    return map;
  }

  function guessHeaderRow(grid) {
    let best = 0, score = -1;
    (grid || []).slice(0, 20).forEach((row, idx) => {
      const map = guessMap(row);
      const n = Object.values(map).filter(v => v >= 0).length;
      if (n > score) { score = n; best = idx; }
    });
    return best;
  }

  function applyMerges(grid, merges) {
    const out = (grid || []).map(row => [...(row || [])]);
    (merges || []).forEach(m => {
      const v = out[m.s.r]?.[m.s.c] ?? '';
      for (let r = m.s.r; r <= m.e.r; r++) {
        if (!out[r]) out[r] = [];
        for (let c = m.s.c; c <= m.e.c; c++) out[r][c] = v;
      }
    });
    return out;
  }

  function cellAt(row, idx) {
    if (idx == null || idx < 0) return '';
    return String(row?.[idx] ?? '').trim();
  }

  function splitLines(value) {
    return String(value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  }

  function isSectionRow(row) {
    const text = foldHeader((row || []).map(c => String(c || '').trim()).filter(Boolean).join(' '));
    return /^phan\s*\d+/.test(text) || /^part\s*\d+/.test(text);
  }

  function rowBlank(row) {
    return !(row || []).some(c => String(c || '').trim());
  }

  function sensesFromRow(row, map) {
    const pos = splitLines(cellAt(row, map.pos));
    const meaning = splitLines(cellAt(row, map.meaning));
    const example = splitLines(cellAt(row, map.example));
    const exampleReading = splitLines(cellAt(row, map.exampleReading)).map(stripReading);
    const exampleVi = splitLines(cellAt(row, map.exampleVi));
    const n = Math.max(pos.length, meaning.length, example.length, exampleReading.length, exampleVi.length, 0);
    if (!n) return [];
    const senses = [];
    for (let i = 0; i < n; i++) {
      const sense = {
        pos: pos[i] || pos[0] || '',
        meaning: meaning[i] || meaning[0] || '',
        example: example[i] || '',
        exampleReading: exampleReading[i] || '',
        exampleVi: exampleVi[i] || ''
      };
      if (sense.meaning || sense.example) senses.push(sense);
    }
    return senses;
  }

  function flattenCard(card) {
    const senses = card.senses || [];
    const meanings = [...new Set(senses.map(s => s.meaning).filter(Boolean))];
    const poses = [...new Set(senses.map(s => s.pos).filter(Boolean))];
    return {
      front: card.term,
      back: meanings.join('; '),
      pronunciation: card.reading,
      partOfSpeech: poses.join(' · '),
      example: senses.map(s => s.example).filter(Boolean).join('\n'),
      exampleReading: senses.map(s => s.exampleReading).filter(Boolean).join('\n'),
      exampleTranslation: senses.map(s => s.exampleVi).filter(Boolean).join('\n'),
      exampleSource: senses.some(s => s.example || s.exampleVi) ? 'manual' : '',
      notes: card.section || '',
      senses,
      line: card.line
    };
  }

  function parseSheet(grid, opts = {}) {
    const t = typeof opts.t === 'function' ? opts.t : (key, vars) => key;
    const rows = applyMerges(grid, opts.merges);
    const headerRow = Number.isInteger(opts.headerRow) ? opts.headerRow : guessHeaderRow(rows);
    const map = opts.map || guessMap(rows[headerRow] || []);
    const cards = [], errors = [];
    let section = '';
    let current = null;
    const flush = () => {
      if (!current) return;
      if (!current.term || !(current.senses || []).some(s => s.meaning)) {
        errors.push(t('lineEmpty', { n: current.line }));
      } else cards.push(flattenCard(current));
      current = null;
    };
    rows.forEach((row, idx) => {
      if (idx <= headerRow) return;
      if (rowBlank(row)) return;
      if (isSectionRow(row)) {
        flush();
        section = (row || []).map(c => String(c || '').trim()).filter(Boolean).join(' ');
        return;
      }
      const stt = cellAt(row, map.stt);
      const term = cellAt(row, map.term);
      const reading = stripReading(cellAt(row, map.reading));
      const senses = sensesFromRow(row, map);
      const same = current && (
        (stt && current.stt && stt === current.stt) ||
        (!stt && !term) ||
        (term && current.term && term === current.term && (!stt || stt === current.stt))
      );
      if (same) {
        if (reading && !current.reading) current.reading = reading;
        current.senses.push(...senses);
        return;
      }
      flush();
      if (!term) {
        errors.push(t('lineNeedWord', { n: idx + 1 }));
        return;
      }
      current = { stt, term, reading, senses, section, line: idx + 1 };
    });
    flush();
    return { cards, errors, headerRow, map };
  }

  function langKey(lang) {
    return String(lang || '').toLowerCase().split(/[-_]/)[0];
  }

  function threeColIsReading(lang) {
    const k = langKey(lang);
    return k === 'ja' || k === 'zh';
  }

  /* Deck-language import UI + parse rules. Add a new language here. */
  const UI = {
    ja: {
      sampleCopy: '勉強|べんきょう|học|例:毎日勉強します。|訳:Tôi học mỗi ngày.',
      sampleShow: '勉強|べんきょう|học|例:…|訳:…',
      formats: ['勉強|べんきょう|học', '勉強[Tab]べんきょう[Tab]học', '勉強|n|べんきょう|học'],
      hintKey: 'importHintJa',
      termKey: 'word',
      midKey: 'readingColJa'
    },
    zh: {
      sampleCopy: '学习|xuéxí|học|例:我喜欢学习中文。|訳:Tôi thích học tiếng Trung.',
      sampleShow: '学习|xuéxí|học|例:…|訳:…',
      formats: ['学习|học', '学习[Tab]xuéxí[Tab]học', '学习|v|xuéxí|học'],
      hintKey: 'importHintZh',
      termKey: 'hanzi',
      midKey: 'fieldReadingZh'
    },
    default: {
      sampleCopy: 'hello|xin chào|例:Hello, everyone.|訳:Xin chào mọi người.',
      sampleShow: 'hello|xin chào|例:…|訳:…',
      formats: ['hello|xin chào', 'hello[Tab]xin chào', 'serendipity|n|/ˌserənˈdɪpəti/|sự tình cờ may mắn'],
      hintKey: '',
      termKey: 'word',
      midKey: 'pronunciation'
    }
  };

  function ui(lang) {
    return UI[langKey(lang)] || UI.default;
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
      const marked = String(part || '').match(/^(例|訳|译)\s*[:：]\s*([\s\S]*)$/);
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
     Chinese 3-column: hanzi|pinyin|meaning
     Other 3-column: word|IPA|meaning or word|pos|meaning
     word|pos|reading|meaning
     Optional trailing fields: 例: sentence and 訳:/译: translation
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
        if (threeColIsReading(lang)) {
          pronunciation = stripReading(parts[1]);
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
      pronunciation = stripReading(pronunciation);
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

  return { LIMIT, check, parse, splitDuplicates, ui, stripReading, guessMap, guessHeaderRow, parseSheet, SHEET_FIELDS };
})();
