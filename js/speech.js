/* Speech: text rules + engine. Swap createEngine() later for another TTS. */
const Speech = (() => {
  const KEY = 'myVocabulary.speech';
  const RATES = [0.75, 1];

  function stripParens(s) {
    return String(s || '').replace(/[()（）]/g, '').replace(/\s+/g, ' ').trim();
  }

  function splitReadings(reading) {
    const raw = stripParens(reading);
    if (!raw) return [];
    const parts = raw.split(/[／/・、,，|｜]+/).map(x => x.trim()).filter(Boolean);
    return parts.length ? parts : [raw];
  }

  function wordText({ term, reading, multi } = {}) {
    const kanji = stripParens(term);
    const furigana = stripParens(reading);
    const alts = splitReadings(reading);
    if ((multi || alts.length > 1) && furigana) return alts.length > 1 ? alts.join('、') : furigana;
    return kanji || furigana;
  }

  function exampleText({ example, exampleReading, multi } = {}) {
    const kanji = stripParens(example);
    const furigana = stripParens(exampleReading);
    const alts = splitReadings(exampleReading);
    if ((multi || alts.length > 1) && furigana) return alts.length > 1 ? alts.join('、') : furigana;
    return kanji || furigana;
  }

  function normRate(v) {
    return Number(v) === 0.75 ? 0.75 : 1;
  }

  function normAccent(v) {
    return v === 'en-GB' ? 'en-GB' : 'en-US';
  }

  function readPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (p && typeof p === 'object') {
        return {
          voice: String(p.voice || ''),
          enAccent: normAccent(p.enAccent),
          rate: normRate(p.rate),
          autoRead: p.autoRead === true
        };
      }
    } catch (_) {}
    return { voice: '', enAccent: 'en-US', rate: 1, autoRead: false };
  }

  function writePrefs(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (_) {}
    return next;
  }

  function prefs() { return readPrefs(); }
  function autoRead() { return readPrefs().autoRead; }

  function setPrefs(partial = {}) {
    const cur = readPrefs();
    return writePrefs({
      voice: partial.voice != null ? String(partial.voice || '') : cur.voice,
      enAccent: partial.enAccent != null ? normAccent(partial.enAccent) : cur.enAccent,
      rate: partial.rate != null ? normRate(partial.rate) : cur.rate,
      autoRead: typeof partial.autoRead === 'boolean' ? partial.autoRead : cur.autoRead
    });
  }

  function reconcile(profile = {}) {
    if (!profile || profile.isGuest) return prefs();
    const next = readPrefs();
    if (typeof profile.speechVoice === 'string') next.voice = profile.speechVoice;
    if (profile.speechEnAccent === 'en-GB' || profile.speechEnAccent === 'en-US') next.enAccent = profile.speechEnAccent;
    if (profile.speechRate != null) next.rate = normRate(profile.speechRate);
    if (typeof profile.speechAutoRead === 'boolean') next.autoRead = profile.speechAutoRead;
    return writePrefs(next);
  }

  function langCode(hint) {
    if (hint && typeof hint === 'object') {
      const raw = hint.languageCode || hint.language || hint;
      return typeof Lang !== 'undefined' ? Lang.normalizeCode(raw) : String(raw || 'en');
    }
    return typeof Lang !== 'undefined' ? Lang.normalizeCode(hint || 'en') : String(hint || 'en');
  }

  function synth() {
    return typeof window !== 'undefined' ? window.speechSynthesis : null;
  }

  function voiceLang(v) {
    return String(v?.lang || '').toLowerCase().replace(/_/g, '-');
  }

  function isJaVoice(v) {
    return voiceLang(v).startsWith('ja');
  }

  function isMandarinVoice(v) {
    const lang = voiceLang(v);
    const name = String(v?.name || '').toLowerCase();
    if (!lang.startsWith('zh') && !lang.startsWith('cmn')) return false;
    if (lang.startsWith('yue') || /(^|-)(hk|tw|mo)(-|$)/.test(lang) || lang.includes('hant')) return false;
    if (/cantonese|hong\s*kong|taiwan|粤|粵|广东|廣東/.test(name)) return false;
    return lang === 'zh' || lang === 'cmn' || lang === 'zh-cn' || lang.startsWith('zh-cn-')
      || lang.startsWith('zh-hans') || lang.startsWith('cmn-hans') || lang === 'cmn-cn' || lang.startsWith('cmn-cn-');
  }

  function mandarinRank(v) {
    const lang = voiceLang(v);
    if (lang === 'zh-cn' || lang.startsWith('zh-cn-')) return 0;
    if (lang.startsWith('zh-hans') || lang.startsWith('cmn-hans') || lang === 'cmn-cn' || lang.startsWith('cmn-cn-')) return 1;
    return 2;
  }

  function pickMandarinVoice(voices) {
    return (voices || []).filter(isMandarinVoice).sort((a, b) => mandarinRank(a) - mandarinRank(b))[0] || null;
  }

  function englishAccentOf(v) {
    const lang = voiceLang(v);
    if (lang === 'en-gb' || lang.startsWith('en-gb-') || lang === 'en-uk' || lang.startsWith('en-uk-')) return 'en-GB';
    if (lang === 'en-us' || lang.startsWith('en-us-') || lang === 'en') return 'en-US';
    return '';
  }

  function pickEnglishVoice(voices, accent) {
    const want = normAccent(accent);
    return (voices || []).find(v => englishAccentOf(v) === want) || null;
  }

  function spokenWord(card, code) {
    const v = card || {};
    return String(v.term || v.front || '').trim();
  }

  function spokenExample(card) {
    return String((card || {}).example || '').trim();
  }

  function waitVoices(ms = 1200) {
    const s = synth();
    if (!s) return Promise.resolve([]);
    const now = s.getVoices() || [];
    if (now.length) return Promise.resolve(now);
    return new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve(s.getVoices() || []);
      };
      const t = setTimeout(finish, ms);
      const on = () => { clearTimeout(t); finish(); };
      if (s.addEventListener) s.addEventListener('voiceschanged', on, { once: true });
      else s.onvoiceschanged = on;
    });
  }

  async function jaVoices() {
    return (await waitVoices()).filter(isJaVoice);
  }

  function canShow(hint) {
    if (!synth()) return false;
    const code = langCode(hint);
    if (code === 'ja' || code === 'zh' || code === 'en') return true;
    return typeof Lang !== 'undefined' ? Lang.hasSpeechVoice(code) : true;
  }

  function notifyMissing(key, fallback) {
    const msg = typeof I18n !== 'undefined' ? I18n.t(key) : fallback;
    if (typeof UI !== 'undefined' && UI.toast) UI.toast(msg, 'err');
  }

  function notifyMissingJa() {
    notifyMissing('noJaVoice', 'No Japanese voice is installed on this device.');
  }

  async function multiReading(term, reading) {
    if (splitReadings(reading).length > 1) return true;
    if (typeof Pitch === 'undefined' || typeof Pitch.readingCount !== 'function') return false;
    try { return (await Pitch.readingCount(term, reading)) > 1; } catch (_) { return false; }
  }

  function createEngine() {
    let ticket = 0;
    return {
      stop() {
        ticket += 1;
        try { synth()?.cancel(); } catch (_) {}
      },
      async speak(text, opts = {}) {
        const said = String(text || '').trim();
        if (!said) return false;
        const s = synth();
        if (!s || typeof SpeechSynthesisUtterance === 'undefined') {
          const missing = langCode(opts.lang);
          if (missing === 'ja') notifyMissingJa();
          else if (missing === 'zh') notifyMissing('noZhVoice', 'No Mandarin (zh-CN) voice is installed on this device.');
          else if (missing === 'en') notifyMissing(normAccent(readPrefs().enAccent) === 'en-GB' ? 'noEnGbVoice' : 'noEnUsVoice', 'No matching English voice is installed on this device.');
          return false;
        }
        const my = ++ticket;
        try { s.cancel(); } catch (_) {}
        const code = langCode(opts.lang);
        const rate = normRate(opts.rate ?? readPrefs().rate);
        const u = new SpeechSynthesisUtterance(said);
        u.rate = rate;
        if (code === 'ja') {
          const voices = await jaVoices();
          if (my !== ticket) return false;
          if (!voices.length) { notifyMissingJa(); return false; }
          const want = String(opts.voice ?? readPrefs().voice);
          u.voice = voices.find(v => v.voiceURI === want || v.name === want) || voices[0];
          u.lang = 'ja-JP';
        } else if (code === 'zh' || code === 'en') {
          const voices = await waitVoices();
          if (my !== ticket) return false;
          if (code === 'zh') {
            const voice = pickMandarinVoice(voices);
            if (!voice) {
              notifyMissing('noZhVoice', 'No Mandarin (zh-CN) voice is installed on this device.');
              return false;
            }
            u.voice = voice;
            u.lang = 'zh-CN';
          } else {
            const accent = normAccent(opts.accent ?? readPrefs().enAccent);
            const voice = pickEnglishVoice(voices, accent);
            if (!voice) {
              notifyMissing(accent === 'en-GB' ? 'noEnGbVoice' : 'noEnUsVoice', 'No matching English voice is installed on this device.');
              return false;
            }
            u.voice = voice;
            u.lang = accent;
          }
        } else {
          const bcp = typeof Lang !== 'undefined' ? Lang.speechLang(code) : '';
          if (!bcp) return false;
          u.lang = bcp;
          const voices = await waitVoices();
          if (my !== ticket) return false;
          const primary = bcp.slice(0, 2).toLowerCase();
          const match = voices.find(v => String(v.lang || '').toLowerCase().startsWith(primary));
          if (match) u.voice = match;
        }
        lastSpoken = { text: said, lang: u.lang, voiceLang: u.voice?.lang || '', rate };
        await new Promise(r => setTimeout(r, 0));
        if (my !== ticket) return false;
        s.speak(u);
        return true;
      }
    };
  }

  let lastSpoken = null;
  let engine = createEngine();
  function setEngine(next) {
    if (next && typeof next.speak === 'function' && typeof next.stop === 'function') engine = next;
  }
  function stop() { engine.stop(); }
  function speak(text, opts) { return engine.speak(text, opts); }

  async function speakWord(card, langHint) {
    const v = card || {};
    const code = langCode(langHint);
    return speak(spokenWord(v, code), { lang: code });
  }

  async function speakExample(card, langHint) {
    const v = card || {};
    const code = langCode(langHint);
    return speak(spokenExample(v), { lang: code });
  }

  function maybeAutoRead(card, langHint) {
    if (!autoRead()) return Promise.resolve(false);
    return speakWord(card, langHint);
  }

  if (typeof window !== 'undefined' && window.speechSynthesis?.addEventListener) {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      window.dispatchEvent(new CustomEvent('speech-voices'));
    });
  }

  return {
    RATES, stripParens, splitReadings, wordText, exampleText,
    prefs, setPrefs, reconcile, autoRead, canShow, jaVoices, waitVoices,
    pickMandarinVoice, pickEnglishVoice, spokenWord, spokenExample,
    speak, stop, speakWord, speakExample, maybeAutoRead, setEngine, createEngine,
    get last() { return lastSpoken; }
  };
})();
