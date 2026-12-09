/* Deck vocabulary language helpers — BCP-47 codes + display names. */
const Lang = (() => {
  // ISO 639-1 subset commonly used for learning apps
  const CODES = [
    'en', 'ja', 'vi', 'zh', 'ko', 'fr', 'de', 'es', 'pt', 'it', 'ru', 'ar', 'th', 'id', 'ms',
    'hi', 'tr', 'nl', 'pl', 'sv', 'no', 'da', 'fi', 'el', 'he', 'cs', 'ro', 'hu', 'uk', 'tl',
    'my', 'km', 'lo', 'bn', 'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'si', 'ne', 'ur', 'fa', 'sw'
  ];

  const LEGACY = {
    english: 'en', en: 'en',
    japanese: 'ja', ja: 'ja', jp: 'jp', japonais: 'ja',
    vietnamese: 'vi', vi: 'vi',
    chinese: 'zh', mandarin: 'zh', zh: 'zh',
    korean: 'ko', ko: 'ko',
    french: 'fr', fr: 'fr',
    german: 'de', de: 'de',
    spanish: 'es', es: 'es',
    portuguese: 'pt', pt: 'pt',
    italian: 'it', it: 'it',
    russian: 'ru', ru: 'ru'
  };

  const PREFS_KEY = 'myVocabulary.deckDefaults';

  function uiLocale() {
    try {
      const u = (typeof I18n !== 'undefined' && I18n.get) ? I18n.get() : 'en';
      return u === 'ja' ? 'ja' : u === 'vi' ? 'vi' : 'en';
    } catch (_) { return 'en'; }
  }

  function displayNames(locale) {
    try { return new Intl.DisplayNames([locale], { type: 'language' }); }
    catch (_) {
      try { return new Intl.DisplayNames(['en'], { type: 'language' }); }
      catch (__) { return null; }
    }
  }

  function nativeName(code) {
    try {
      const dn = new Intl.DisplayNames([code], { type: 'language' });
      return dn.of(code) || code;
    } catch (_) { return code; }
  }

  function displayName(code, label = '') {
    const c = normalizeCode(code);
    if (c === 'und') return String(label || code || 'und').trim() || 'und';
    const dn = displayNames(uiLocale());
    if (dn) {
      try {
        const name = dn.of(c);
        if (name) return name;
      } catch (_) {}
    }
    return c;
  }

  function normalizeCode(raw) {
    const s = String(raw || '').trim();
    if (!s) return 'en';
    const lower = s.toLowerCase();
    if (LEGACY[lower]) return LEGACY[lower] === 'jp' ? 'ja' : LEGACY[lower];
    // BCP-47 primary subtag
    const primary = lower.split(/[-_]/)[0];
    if (primary === 'und') return 'und';
    if (/^[a-z]{2,3}$/.test(primary)) return primary === 'jp' ? 'ja' : primary;
    // Full English/Japanese names already handled; unknown words → und handled by caller
    if (LEGACY[lower.replace(/\s+/g, '')]) return LEGACY[lower.replace(/\s+/g, '')];
    return primary.length <= 3 && /^[a-z]+$/.test(primary) ? primary : 'und';
  }

  /** Map DB / form payload into { languageCode, languageLabel }. */
  function fromStored(language, languageLabel = '') {
    const raw = String(language || '').trim();
    const label = String(languageLabel || '').trim();
    if (!raw) return { languageCode: 'en', languageLabel: '' };
    const lower = raw.toLowerCase();
    if (LEGACY[lower]) {
      const code = LEGACY[lower] === 'jp' ? 'ja' : LEGACY[lower];
      return { languageCode: code, languageLabel: '' };
    }
    if (lower === 'und' || raw === 'und') return { languageCode: 'und', languageLabel: label || 'Other' };
    if (/^[A-Za-z]{2,3}([-_][A-Za-z0-9]+)*$/.test(raw)) {
      return { languageCode: normalizeCode(raw), languageLabel: '' };
    }
    // Legacy free-text language name
    return { languageCode: 'und', languageLabel: label || raw };
  }

  function catalog() {
    const locale = uiLocale();
    const dn = displayNames(locale);
    return CODES.map(code => {
      let name = code;
      try { name = dn?.of(code) || code; } catch (_) {}
      const native = nativeName(code);
      return { code, name, native, search: `${code} ${name} ${native}`.toLowerCase() };
    }).sort((a, b) => a.name.localeCompare(b.name, locale));
  }

  function search(query, limit = 12) {
    const q = String(query || '').trim().toLowerCase();
    const all = catalog();
    if (!q) return all.slice(0, limit);
    const scored = [];
    for (const item of all) {
      let score = 0;
      if (item.code === q) score = 100;
      else if (item.code.startsWith(q)) score = 80;
      else if (item.name.toLowerCase().startsWith(q)) score = 70;
      else if (item.native.toLowerCase().startsWith(q)) score = 65;
      else if (item.search.includes(q)) score = 40;
      if (score) scored.push({ ...item, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit);
  }

  function speechLang(code) {
    const c = normalizeCode(code);
    const map = {
      en: 'en-US', ja: 'ja-JP', vi: 'vi-VN', zh: 'zh-CN', ko: 'ko-KR',
      fr: 'fr-FR', de: 'de-DE', es: 'es-ES', pt: 'pt-BR', it: 'it-IT',
      ru: 'ru-RU', ar: 'ar-SA', th: 'th-TH', id: 'id-ID', hi: 'hi-IN',
      tr: 'tr-TR', nl: 'nl-NL', pl: 'pl-PL', sv: 'sv-SE', uk: 'uk-UA'
    };
    return map[c] || (c !== 'und' ? `${c}-${c.toUpperCase()}` : '');
  }

  function hasSpeechVoice(code) {
    if (!window.speechSynthesis) return false;
    const want = speechLang(code);
    if (!want) return false;
    const primary = want.slice(0, 2).toLowerCase();
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      if (!voices.length) return true; // voices may load later — allow button, speak may still work
      return voices.some(v => String(v.lang || '').toLowerCase().startsWith(primary));
    } catch (_) { return true; }
  }

  function readingLabelKey(code) {
    const c = normalizeCode(code);
    if (c === 'ja') return 'fieldReadingJa';
    if (c === 'zh') return 'fieldReadingZh';
    if (c === 'en') return 'fieldReadingEn';
    return 'fieldReadingGeneric';
  }

  function dictMode(code) {
    const c = normalizeCode(code);
    if (c === 'en') return 'en';
    if (c === 'ja') return 'ja';
    return 'ai_only';
  }

  function tagClass(code) {
    const c = normalizeCode(code);
    return ({ ja: 'p', en: 'c', vi: 'g' })[c] || 'b';
  }

  function htmlLang(code) {
    const c = normalizeCode(code);
    if (c === 'und' || !c) return '';
    if (c === 'zh') return 'zh-Hans';
    return c;
  }

  function getDefaults() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            languageCode: normalizeCode(p.languageCode || p.language || 'en'),
            languageLabel: String(p.languageLabel || ''),
            visibility: p.visibility === 'public' ? 'public' : 'private'
          };
        }
      }
    } catch (_) {}
    return { languageCode: 'en', languageLabel: '', visibility: 'private' };
  }

  function setDefaults(partial) {
    const cur = getDefaults();
    const next = {
      languageCode: normalizeCode(partial.languageCode ?? cur.languageCode),
      languageLabel: String((partial.languageLabel ?? cur.languageLabel) || ''),
      visibility: (partial.visibility ?? cur.visibility) === 'public' ? 'public' : 'private'
    };
    if (next.languageCode !== 'und') next.languageLabel = '';
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  return {
    CODES, catalog, search, normalizeCode, fromStored, displayName, nativeName,
    speechLang, hasSpeechVoice, readingLabelKey, dictMode, tagClass, htmlLang,
    getDefaults, setDefaults, uiLocale
  };
})();
