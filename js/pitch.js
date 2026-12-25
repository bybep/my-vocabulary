/* Japanese pitch accent from Kanjium accents.txt. No generated accents. */
const Pitch = (() => {
  const SOURCE = 'https://cdn.jsdelivr.net/gh/mifunetoshiro/kanjium@master/data/source_files/raw/accents.txt';
  const KEY = 'myVocabulary.pitchAccent';
  const SMALL = new Set([...'ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ']);
  let indexPromise = null;
  let chosen = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  function toHira(s) {
    return String(s || '').normalize('NFKC').replace(/[\u30a1-\u30f6]/g, ch =>
      String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }
  function norm(s) {
    return toHira(s).replace(/\s+/g, '');
  }
  function isKana(s) {
    return /^[\u3040-\u309f\u30a0-\u30ffー]+$/.test(String(s || '').normalize('NFKC').replace(/\s+/g, ''));
  }

  function parseAccentField(raw) {
    const nums = String(raw || '').match(/\d+/g);
    if (!nums) return null;
    const out = [...new Set(nums.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 30))];
    return out.length ? out : null;
  }

  function parseInput(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    if (!/^\[?\d+\]?(?:\s*[,、]\s*\[?\d+\]?)*$/.test(s)) return undefined;
    return parseAccentField(s);
  }

  function format(accents) {
    return Array.isArray(accents) && accents.length ? accents.join(', ') : '';
  }

  function stripSuruNa(term, reading) {
    const rawTerm = String(term || '').trim();
    const m = rawTerm.match(/^(.*?)[（(]\s*(する|な)\s*[）)]\s*$/);
    if (!m || !m[1].trim()) return { term: rawTerm, reading: String(reading || '').trim() };
    const suf = m[2] === 'する' ? 'する' : 'な';
    let rd = String(reading || '').trim().replace(/[（(]\s*(する|な)\s*[）)]\s*$/, '');
    if (toHira(rd).endsWith(suf) && norm(rd) !== norm(m[1])) rd = rd.slice(0, Math.max(0, rd.length - suf.length));
    return { term: m[1].trim(), reading: rd.trim() };
  }

  function buildIndex(text) {
    const byPair = new Map();
    const byReading = new Map();
    const byWord = new Map();
    for (const line of String(text || '').split(/\n/)) {
      const [word, reading, accent] = line.split('\t');
      const nums = parseAccentField(accent);
      if (!word || !reading || !nums) continue;
      const key = norm(word) + '\t' + norm(reading);
      const prev = byPair.get(key);
      byPair.set(key, prev ? [...new Set(prev.concat(nums))] : nums);
      const rd = norm(reading);
      const list = byReading.get(rd) || [];
      list.push(nums);
      byReading.set(rd, list);
      const w = norm(word);
      const set = byWord.get(w) || new Set();
      set.add(rd);
      byWord.set(w, set);
    }
    return { byPair, byReading, byWord };
  }

  function readingCountIn(index, term, reading) {
    if (!index?.byWord) return 0;
    const raw = String(term || '').trim();
    const root = stripSuruNa(raw, reading || raw);
    const keys = [...new Set([norm(raw), norm(root.term)].filter(Boolean))];
    const found = new Set();
    for (const k of keys) {
      const set = index.byWord.get(k);
      if (set) set.forEach(r => found.add(r));
    }
    return found.size;
  }

  function lookupIn(index, term, reading) {
    if (!index) return null;
    const tries = [[String(term || '').trim(), String(reading || term || '').trim()]];
    const root = stripSuruNa(term, reading || term);
    if (root.term !== String(term || '').trim()) tries.push([root.term, root.reading || root.term]);
    for (const [word, rd] of tries) {
      const hit = index.byPair.get(norm(word) + '\t' + norm(rd));
      if (hit) return hit.slice();
    }
    const word = norm(tries[tries.length - 1][0]);
    const rd = norm(tries[tries.length - 1][1] || word);
    if (!isKana(word) || word !== rd) return null;
    const list = index.byReading.get(rd) || [];
    if (!list.length) return null;
    const sig = JSON.stringify(list[0]);
    if (list.every(item => JSON.stringify(item) === sig)) return list[0].slice();
    return null;
  }

  function morae(reading) {
    const chars = [...String(reading || '').normalize('NFKC').replace(/\s+/g, '')];
    const out = [];
    for (const ch of chars) {
      if (SMALL.has(ch) && out.length) out[out.length - 1] += ch;
      else out.push(ch);
    }
    return out;
  }

  function pitchHighs(count, accent) {
    if (!Number.isInteger(accent) || accent < 0 || accent > count || count < 1) return null;
    return Array.from({ length: count }, (_, i) => {
      const n = i + 1;
      if (accent === 0) return n > 1;
      if (accent === 1) return n === 1;
      return n > 1 && n <= accent;
    });
  }

  function render(reading, accents) {
    const parts = morae(reading);
    const list = Array.isArray(accents) ? accents : [];
    if (!parts.length || !list.length) return '';
    const rows = [];
    for (const accent of list) {
      const highs = pitchHighs(parts.length, accent);
      if (!highs) continue;
      const moras = parts.map((mora, i) => {
        const drop = accent !== 0 && highs[i] && (i === parts.length - 1 || !highs[i + 1]);
        return `<span class="pitch-mora ${highs[i] ? 'hi' : 'lo'}${drop ? ' drop' : ''}">${esc(mora)}</span>`;
      }).join('');
      rows.push(`<span class="pitch-line">${moras}<span class="pitch-num">[${accent}]</span></span>`);
    }
    if (!rows.length) return '';
    return `<div class="pitch-reading" lang="ja">${rows.join('')}</div>`;
  }

  function visible() {
    if (chosen != null) return chosen;
    try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; }
  }

  function setVisible(on) {
    chosen = !!on;
    try { localStorage.setItem(KEY, chosen ? '1' : '0'); } catch (_) {}
  }

  function reconcile(profile = {}) {
    if (typeof profile.showPitchAccent === 'boolean') setVisible(profile.showPitchAccent);
    chosen = null;
  }

  function ensureIndex() {
    if (!indexPromise) {
      indexPromise = fetch(SOURCE).then(res => {
        if (!res.ok) throw new Error('accents');
        return res.text();
      }).then(buildIndex).catch(err => {
        indexPromise = null;
        throw err;
      });
    }
    return indexPromise;
  }

  async function lookup(term, reading) {
    try {
      return lookupIn(await ensureIndex(), term, reading);
    } catch (_) {
      return null;
    }
  }

  async function readingCount(term, reading) {
    try {
      return readingCountIn(await ensureIndex(), term, reading);
    } catch (_) {
      return 0;
    }
  }

  async function fillCards(cards) {
    const missing = (cards || []).filter(c => c && c.pitchAccent == null && (c.reading || c.pronunciation || c.term || c.front));
    if (!missing.length || typeof Store === 'undefined' || typeof Store.savePitch !== 'function') return false;
    let index;
    try { index = await ensureIndex(); } catch (_) { return false; }
    let changed = false;
    for (const card of missing) {
      const found = lookupIn(index, card.term || card.front, card.reading || card.pronunciation || card.term || card.front);
      if (!found) continue;
      try {
        await Store.savePitch(card.id, found);
        card.pitchAccent = found;
        changed = true;
      } catch (_) {}
    }
    return changed;
  }

  return {
    SOURCE, parseAccentField, parseInput, format, stripSuruNa, buildIndex, lookupIn, readingCountIn,
    morae, pitchHighs, render, visible, setVisible, reconcile, lookup, readingCount, fillCards
  };
})();
