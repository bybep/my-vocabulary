/* Storage layer: Supabase Auth + DB. Maps DB snake_case ↔ app camelCase.
   Guest mode: in-memory only — never calls Supabase write APIs. */
const Store = (() => {
  let sb = null;
  let user = null;
  let guestMode = false;
  let data = { decks: [], cards: [], history: [], studyLog: [] };
  let profileCache = null;
  let profileFresh = false;
  let profileInflight = null;
  const PERSIST_KEY = 'myVocabulary.persistAuth';
  const RECOVERY_KEY = 'myVocabulary.passwordRecovery';
  const PROFILE_CACHE_KEY = 'myVocabulary.profile';
  const APP_CACHE_KEY = 'myVocabulary.appCache';
  const GUEST_KEY = 'myVocabulary.guest';
  const GUEST_DATA_KEY = 'myVocabulary.guestData';
  const GUEST_PENDING_KEY = 'myVocabulary.guestPending';
  const GUEST_ID = '00000000-0000-4000-8000-000000000001';

  const now = () => new Date().toISOString();
  const uid = () => crypto.randomUUID();

  const errMsg = e => (e && (e.message || e.error_description || String(e))) || 'Unknown error';
  const isGuest = () => guestMode && !!user?.isGuest;
  const guestBlocked = (fallback = 'Not available in guest mode') => {
    throw new Error(typeof I18n !== 'undefined' ? I18n.t('guestBlocked') : fallback);
  };

  function readGuestData() {
    try {
      const raw = sessionStorage.getItem(GUEST_DATA_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.decks) || !Array.isArray(parsed.cards)) return null;
      return {
        decks: parsed.decks.map(deck => ({ ...deck, lastStudiedAt: null })),
        cards: parsed.cards.map(card => ({ ...card, lastStudiedAt: null })),
        history: [],
        studyLog: []
      };
    } catch (_) { return null; }
  }

  function persistGuestData() {
    if (!isGuest()) return;
    try {
      sessionStorage.setItem(GUEST_DATA_KEY, JSON.stringify({
        decks: data.decks.map(deck => ({ ...deck, lastStudiedAt: null })),
        cards: data.cards.map(card => ({ ...card, lastStudiedAt: null }))
      }));
    } catch (_) {}
    try { localStorage.removeItem('myVocabulary.guestStreak'); } catch (_) {}
  }

  function hasPersistedGuestData() {
    try { return !!sessionStorage.getItem(GUEST_DATA_KEY); } catch (_) { return false; }
  }

  function enterGuest() {
    guestMode = true;
    user = { id: GUEST_ID, email: 'guest@local', isGuest: true };
    data = readGuestData() || { decks: [], cards: [], history: [], studyLog: [] };
    data.history = [];
    data.studyLog = [];
    try { sessionStorage.setItem(GUEST_KEY, '1'); } catch (_) {}
    try { localStorage.removeItem('myVocabulary.guestStreak'); } catch (_) {}
    return user;
  }

  function exitGuest() {
    const leavingGuest = guestMode || !!user?.isGuest;
    guestMode = false;
    if (user?.isGuest) user = null;
    try { sessionStorage.removeItem(GUEST_KEY); } catch (_) {}
    try { localStorage.removeItem('myVocabulary.guestStreak'); } catch (_) {}
    // A signed-in token refresh also reports a session. Only a real guest exit
    // may clear decks; otherwise bulk import reopens a deck that is no longer in memory.
    if (!leavingGuest) return;
    data = { decks: [], cards: [], history: [], studyLog: [] };
    try { sessionStorage.removeItem(GUEST_DATA_KEY); } catch (_) {}
    let keepImages = false;
    try { keepImages = !!sessionStorage.getItem(GUEST_PENDING_KEY); } catch (_) {}
    if (!keepImages && typeof CardImages !== 'undefined') CardImages.idbClear();
  }

  function hasGuestData() {
    return isGuest() && (data.decks.length > 0 || data.cards.length > 0 || data.history.length > 0);
  }

  function isKanaReading(value) {
    const s = String(value || '').trim();
    if (!s || !/[\u3040-\u309F\u30A0-\u30FF]/.test(s)) return false;
    return /^[\u3040-\u309F\u30A0-\u30FFー\s()（）]+$/.test(s);
  }

  function guestJaReadingMoves() {
    if (!isGuest()) return [];
    const decksById = Object.fromEntries(data.decks.map(d => [d.id, d]));
    return data.cards.filter(card => {
      const deck = decksById[card.deckId];
      const lang = String(deck?.languageCode || deck?.language || '').toLowerCase();
      if (!lang.startsWith('ja')) return false;
      const reading = String(card.reading || card.pronunciation || '').trim();
      const pos = String(card.pos || card.partOfSpeech || '').trim();
      return !reading && isKanaReading(pos);
    }).map(card => ({
      id: card.id,
      deckId: card.deckId,
      front: card.front,
      fromPos: String(card.pos || card.partOfSpeech || '').trim()
    }));
  }

  const SAMPLE_JA_ROMAJI = {
    arigatou: 'ありがとう',
    mizu: 'みず',
    taberu: 'たべる',
    ookii: 'おおきい',
    gakkou: 'がっこう'
  };

  function fixGuestSampleJaReadings() {
    if (!isGuest()) return 0;
    const jaDecks = new Set(data.decks.filter(d => String(d.languageCode || d.language || '').toLowerCase().startsWith('ja')).map(d => d.id));
    let n = 0;
    data.cards.forEach(card => {
      if (!jaDecks.has(card.deckId)) return;
      const current = String(card.reading || card.pronunciation || '').trim().toLowerCase();
      const kana = SAMPLE_JA_ROMAJI[current];
      if (!kana) return;
      card.reading = kana;
      card.pronunciation = kana;
      n += 1;
    });
    return n;
  }

  function applyGuestJaReadingMoves() {
    const moves = guestJaReadingMoves();
    const byId = Object.fromEntries(moves.map(m => [m.id, m]));
    data.cards.forEach(card => {
      const move = byId[card.id];
      if (!move) return;
      card.reading = move.fromPos;
      card.pronunciation = move.fromPos;
      card.pos = '';
      card.partOfSpeech = '';
    });
    return moves.length;
  }

  /** Keep guest decks in session so signup/login can import them to the real account. */
  function snapshotGuestForMigrate() {
    if (!isGuest() || !data.decks.length) return false;
    try {
      sessionStorage.setItem(GUEST_PENDING_KEY, exportJSON());
      return true;
    } catch (_) { return false; }
  }

  async function migratePendingGuestData() {
    if (isGuest() || !user) return { migrated: 0 };
    let raw;
    try { raw = sessionStorage.getItem(GUEST_PENDING_KEY); } catch (_) { return { migrated: 0 }; }
    if (!raw) return { migrated: 0 };
    try { sessionStorage.removeItem(GUEST_PENDING_KEY); } catch (_) {}
    let pending;
    try { pending = JSON.parse(raw); } catch (_) { return { migrated: 0 }; }
    const decks = pending.decks || [];
    const cards = pending.cards || [];
    let migrated = 0;
    for (const d of decks) {
      const created = await createDeck({
        title: d.title,
        description: d.description || '',
        language: d.language || d.languageCode || 'en',
        languageCode: d.languageCode || d.language || 'en',
        languageLabel: d.languageLabel || '',
        visibility: 'private'
      });
      const deckCards = cards.filter(c => c.deckId === d.id);
      if (deckCards.length) {
        for (const c of deckCards) {
          const neu = await createCard(created.id, {
            front: c.front, back: c.back,
            pronunciation: c.pronunciation || '', partOfSpeech: c.partOfSpeech || '',
            example: c.example || '', exampleTranslation: c.exampleTranslation || '',
            notes: c.notes || '',
            term: c.term, reading: c.reading, meaningVi: c.meaningVi, termEn: c.termEn, pos: c.pos,
            exampleVi: c.exampleVi, note: c.note,
            exampleReading: c.exampleReading || '',
            senses: Array.isArray(c.senses) ? c.senses : [],
            exampleSource: c.exampleSource || '',
            exampleSourceId: c.exampleSourceId || '',
            exampleSourceUrl: c.exampleSourceUrl || '',
            exampleLicense: c.exampleLicense || '',
            exampleOwner: c.exampleOwner || '',
            exampleTranslationAi: !!c.exampleTranslationAi,
            pitchAccent: c.pitchAccent
          });
          if (typeof CardImages !== 'undefined') {
            try {
              const rec = await CardImages.guestRecord(c.id);
              if (rec?.blob) await CardImages.saveForCard(neu, rec);
            } catch (_) {}
          }
        }
      }
      migrated++;
    }
    if (typeof CardImages !== 'undefined') {
      try { await CardImages.idbClear(); } catch (_) {}
    }
    return { migrated };
  }

  function configured() {
    const { SUPABASE_URL: u, SUPABASE_ANON_KEY: k } = window.APP_CONFIG || {};
    return u && k && !u.startsWith('YOUR_') && !k.startsWith('YOUR_');
  }

  function wantPersist() {
    // Default true for existing users who already have a localStorage session
    return localStorage.getItem(PERSIST_KEY) !== '0';
  }

  function clearAuthKeys(storage) {
    try {
      Object.keys(storage).filter(k => k.startsWith('sb-') && k.includes('auth')).forEach(k => storage.removeItem(k));
    } catch (_) {}
  }

  // Remember me ON  → localStorage (survives closing browser)
  // Remember me OFF → sessionStorage (gone when tab/window closes; Incognito always empty)
  // PKCE code-verifier always stays in localStorage so an email link opened in a new tab can finish.
  function isVerifierKey(key) {
    return String(key || '').includes('code-verifier');
  }

  function authStorage() {
    const store = wantPersist() ? localStorage : sessionStorage;
    return {
      getItem: key => {
        if (isVerifierKey(key)) return localStorage.getItem(key) ?? store.getItem(key);
        return store.getItem(key);
      },
      setItem: (key, value) => {
        store.setItem(key, value);
        if (isVerifierKey(key)) localStorage.setItem(key, value);
      },
      removeItem: key => {
        store.removeItem(key);
        if (isVerifierKey(key)) localStorage.removeItem(key);
      }
    };
  }

  let recoveryListenerBound = false;

  function markPasswordRecovery() {
    try { localStorage.setItem(RECOVERY_KEY, '1'); } catch (_) {}
  }

  function isPasswordRecovery() {
    try { return localStorage.getItem(RECOVERY_KEY) === '1'; } catch (_) { return false; }
  }

  function clearPasswordRecovery() {
    try { localStorage.removeItem(RECOVERY_KEY); } catch (_) {}
  }

  function bindRecoveryListener() {
    if (!sb || recoveryListenerBound) return;
    recoveryListenerBound = true;
    sb.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') markPasswordRecovery();
    });
  }

  function initClient(force = false) {
    if (sb && !force) return sb;
    if (!configured()) throw new Error('Missing Supabase config. Edit js/config.js with your project URL and anon key.');
    if (!window.supabase?.createClient) throw new Error('Supabase SDK failed to load. Check your network.');
    sb = window.supabase.createClient(window.APP_CONFIG.SUPABASE_URL, window.APP_CONFIG.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        storage: authStorage(),
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce'
      }
    });
    bindRecoveryListener();
    return sb;
  }

  function setPersistPreference(remember) {
    localStorage.setItem(PERSIST_KEY, remember ? '1' : '0');
    // Rebuild client so next sign-in writes to the correct storage
    if (!remember) clearAuthKeys(localStorage);
    else clearAuthKeys(sessionStorage);
    sb = null;
    recoveryListenerBound = false;
    initClient(true);
  }

  function authRedirectParams() {
    const search = new URLSearchParams(location.search || '');
    const rawHash = String(location.hash || '').replace(/^#/, '');
    const hashParams = rawHash.includes('=') ? new URLSearchParams(rawHash) : new URLSearchParams();
    const get = key => search.get(key) || hashParams.get(key) || '';
    const error = get('error');
    const errorCode = get('error_code');
    const recovery = search.get('recovery') === '1' || get('type') === 'recovery';
    const code = search.get('code') || '';
    return {
      recovery,
      code,
      error,
      errorCode,
      attempted: recovery || !!code || !!error || !!errorCode
    };
  }

  function clearAuthRedirectParams() {
    try {
      const url = new URL(location.href);
      ['code', 'recovery', 'type', 'error', 'error_code', 'error_description', 'state'].forEach(key => url.searchParams.delete(key));
      const hash = String(url.hash || '');
      if (/error=|error_code=|type=recovery|access_token=|refresh_token=/.test(hash)) url.hash = '';
      history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
    } catch (_) {}
  }

  function recoveryRedirectTo() {
    return `${location.origin}/?recovery=1`;
  }

  const mapDeck = (r, mine) => {
    const parsed = (typeof Lang !== 'undefined' && Lang.fromStored)
      ? Lang.fromStored(r.language, r.language_label || r.languageLabel || '')
      : { languageCode: r.language || 'en', languageLabel: r.language_label || '' };
    return {
      id: r.id,
      ownerId: r.owner_id,
      isOwner: mine,
      title: r.title,
      description: r.description || '',
      language: parsed.languageCode, // BCP-47 code (legacy names normalized)
      languageCode: parsed.languageCode,
      languageLabel: parsed.languageLabel || '',
      visibility: r.visibility || 'private',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastStudiedAt: null
    };
  };

  function splitBack(back) {
    const s = String(back || '').trim();
    const m = s.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
    if (m) return { meaningVi: m[1].trim(), termEn: m[2].trim() };
    return { meaningVi: s, termEn: '' };
  }

  const mapCard = (r, prog) => {
    const parsed = splitBack(r.back);
    return {
      id: r.id,
      deckId: r.deck_id,
      front: r.front,
      back: r.back,
      pronunciation: r.pronunciation || '',
      partOfSpeech: r.part_of_speech || '',
      example: r.example || '',
      exampleTranslation: r.example_translation || '',
      notes: r.notes || '',
      term: r.term || r.front || '',
      reading: r.reading || r.pronunciation || '',
      meaningVi: r.meaning_vi || parsed.meaningVi || '',
      termEn: r.term_en || parsed.termEn || '',
      pos: r.pos || r.part_of_speech || '',
      exampleVi: r.example_vi || r.example_translation || '',
      note: r.note || r.notes || '',
      imagePath: r.image_path || r.imagePath || '',
      imageLocal: !!(r.imageLocal),
      exampleReading: r.example_reading || r.exampleReading || '',
      senses: Array.isArray(r.senses) ? r.senses : [],
      exampleSource: r.example_source || r.exampleSource || '',
      exampleSourceId: r.example_source_id || r.exampleSourceId || '',
      exampleSourceUrl: r.example_source_url || r.exampleSourceUrl || '',
      exampleLicense: r.example_license || r.exampleLicense || '',
      exampleOwner: r.example_owner || r.exampleOwner || '',
      exampleTranslationAi: !!(r.example_translation_ai || r.exampleTranslationAi),
      pitchAccent: Array.isArray(r.pitch_accent) ? r.pitch_accent : (Array.isArray(r.pitchAccent) ? r.pitchAccent : null),
      isMastered: !!(prog && prog.is_mastered),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      lastStudiedAt: prog?.last_studied_at || null
    };
  };

  const mapHist = r => ({
    id: r.id,
    deckId: r.deck_id,
    type: r.type,
    totalQuestions: r.total_questions,
    correctAnswers: r.correct_answers,
    incorrectAnswers: r.incorrect_answers,
    studiedAt: r.studied_at
  });

  // PostgREST puts filters in the URL. Hundreds of UUIDs overflow the gateway
  // ("Request headers too large") and the API answers 500.
  const PAGE = 500;
  async function selectAll(build) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data: chunk, error } = await build().range(from, from + PAGE - 1);
      if (error) throw error;
      const list = chunk || [];
      rows.push(...list);
      if (list.length < PAGE) break;
    }
    return rows;
  }

  async function load() {
    if (isGuest()) return data;
    if (!sb) initClient();
    const uid_ = user.id;

    const decksRaw = await selectAll(() => sb.from('decks').select('*').order('created_at', { ascending: false }).order('id'));

    const deckIds = decksRaw.map(d => d.id);
    const cardsTask = deckIds.length
      ? selectAll(() => sb.from('cards').select('*').in('deck_id', deckIds).order('id'))
      : Promise.resolve([]);
    // Own progress only (RLS). Do not filter by every card id — that URL grows with the deck.
    const progTask = selectAll(() => sb.from('card_progress').select('*').eq('user_id', uid_).order('card_id'));
    const histTask = selectAll(() => sb.from('learning_history').select('*').eq('user_id', uid_).order('studied_at', { ascending: false }).order('id'));
    const studyTask = selectAll(() => sb.from('study_log').select('id, card_id, studied_at').eq('user_id', uid_).order('studied_at').order('id'))
      .catch(e => {
        if (!/study_log|schema cache|does not exist|PGRST/i.test(errMsg(e))) throw e;
        return [];
      });
    const [cardsRaw, progRaw, histRaw, studyRaw] = await Promise.all([cardsTask, progTask, histTask, studyTask]);
    const progByCard = Object.fromEntries(progRaw.map(p => [p.card_id, p]));

    const decks = (decksRaw || []).map(d => mapDeck(d, d.owner_id === uid_));
    const cards = cardsRaw.map(c => mapCard(c, progByCard[c.id]));
    const history = (histRaw || []).map(mapHist);
    const studyLog = (studyRaw || []).map(r => ({ id: r.id, cardId: r.card_id, studiedAt: r.studied_at }));

    // lastStudiedAt on deck = max of my card progress / history for that deck
    const lastByDeck = {};
    history.forEach(h => {
      if (!lastByDeck[h.deckId] || h.studiedAt > lastByDeck[h.deckId]) lastByDeck[h.deckId] = h.studiedAt;
    });
    cards.forEach(c => {
      if (c.lastStudiedAt && (!lastByDeck[c.deckId] || c.lastStudiedAt > lastByDeck[c.deckId]))
        lastByDeck[c.deckId] = c.lastStudiedAt;
    });
    decks.forEach(d => { d.lastStudiedAt = lastByDeck[d.id] || null; });

    data = { decks, cards, history, studyLog };
    writeAppCache();
    return data;
  }

  function readAppCache() {
    if (!user || isGuest()) return null;
    try {
      const parsed = JSON.parse(localStorage.getItem(APP_CACHE_KEY) || 'null');
      if (!parsed || parsed.userId !== user.id) return null;
      if (!Array.isArray(parsed.decks) || !Array.isArray(parsed.cards)) return null;
      return {
        decks: parsed.decks,
        cards: parsed.cards,
        history: Array.isArray(parsed.history) ? parsed.history : [],
        studyLog: Array.isArray(parsed.studyLog) ? parsed.studyLog : []
      };
    } catch (_) { return null; }
  }

  function writeAppCache() {
    if (!user || isGuest()) return;
    try {
      localStorage.setItem(APP_CACHE_KEY, JSON.stringify({
        userId: user.id,
        decks: data.decks,
        cards: data.cards,
        history: data.history,
        studyLog: data.studyLog
      }));
    } catch (_) {}
  }

  function peekAppCache() {
    const cached = readAppCache();
    if (!cached) return null;
    data = cached;
    return data;
  }

  function clearAppCache() {
    try { localStorage.removeItem(APP_CACHE_KEY); } catch (_) {}
  }

  function deckLangFields(fields) {
    const code = (typeof Lang !== 'undefined' && Lang.normalizeCode)
      ? Lang.normalizeCode(fields.languageCode || fields.language || 'en')
      : String(fields.languageCode || fields.language || 'en');
    const label = code === 'und'
      ? String(fields.languageLabel || fields.language_label || '').trim()
      : '';
    return { language: code, language_label: label, languageCode: code, languageLabel: label };
  }

  async function createDeck(fields) {
    const lang = deckLangFields(fields);
    // Guest: always private + local only (never touches DB / public feed)
    if (isGuest()) {
      const t = now();
      const deck = {
        id: uid(), ownerId: GUEST_ID, isOwner: true,
        title: fields.title, description: fields.description || '',
        language: lang.languageCode, languageCode: lang.languageCode, languageLabel: lang.languageLabel,
        visibility: 'private',
        createdAt: t, updatedAt: t, lastStudiedAt: null
      };
      data.decks.unshift(deck);
      persistGuestData();
      return deck;
    }
    const row = {
      owner_id: user.id,
      title: fields.title,
      description: fields.description || '',
      language: lang.languageCode,
      language_label: lang.languageLabel,
      visibility: fields.visibility === 'public' ? 'public' : 'private'
    };
    let res = await sb.from('decks').insert(row).select().single();
    if (res.error && /language_label|schema cache|column/i.test(String(res.error.message || ''))) {
      delete row.language_label;
      res = await sb.from('decks').insert(row).select().single();
    }
    if (res.error) throw res.error;
    const deck = mapDeck(res.data, true);
    data.decks.unshift(deck);
    return deck;
  }

  async function updateDeck(id, fields) {
    const lang = deckLangFields(fields);
    if (isGuest()) {
      const deck = data.decks.find(d => d.id === id);
      if (!deck?.isOwner) throw new Error('Only the owner can edit this deck.');
      Object.assign(deck, {
        title: fields.title,
        description: fields.description || '',
        language: lang.languageCode,
        languageCode: lang.languageCode,
        languageLabel: lang.languageLabel,
        visibility: 'private',
        updatedAt: now()
      });
      persistGuestData();
      return deck;
    }
    const patch = {
      title: fields.title,
      description: fields.description || '',
      language: lang.languageCode,
      language_label: lang.languageLabel,
      visibility: fields.visibility === 'public' ? 'public' : 'private',
      updated_at: now()
    };
    let res = await sb.from('decks').update(patch).eq('id', id).select().single();
    if (res.error && /language_label|schema cache|column/i.test(String(res.error.message || ''))) {
      delete patch.language_label;
      res = await sb.from('decks').update(patch).eq('id', id).select().single();
    }
    if (res.error) throw res.error;
    const deck = data.decks.find(d => d.id === id);
    if (deck) Object.assign(deck, mapDeck(res.data, true), { lastStudiedAt: deck.lastStudiedAt });
    return deck;
  }

  async function removeDeck(id) {
    const gone = data.cards.filter(c => c.deckId === id);
    const paths = [...new Set(gone.map(c => c.imagePath).filter(Boolean))];
    if (isGuest()) {
      if (typeof CardImages !== 'undefined') {
        for (const c of gone) { try { await CardImages.idbDel(c.id); } catch (_) {} }
      }
      data.decks = data.decks.filter(d => d.id !== id);
      data.cards = data.cards.filter(c => c.deckId !== id);
      data.history = data.history.filter(h => h.deckId !== id);
      persistGuestData();
      return;
    }
    const { error } = await sb.from('decks').delete().eq('id', id);
    if (error) throw error;
    data.decks = data.decks.filter(d => d.id !== id);
    data.cards = data.cards.filter(c => c.deckId !== id);
    data.history = data.history.filter(h => h.deckId !== id);
    for (const p of paths) { try { await deleteImageIfUnused(p); } catch (_) {} }
  }

  function cardRow(deckId, fields) {
    const term = String(fields.term || fields.front || '').trim();
    const meaningVi = String(fields.meaningVi || '').trim();
    const termEn = String(fields.termEn || '').trim();
    const reading = String(fields.reading || fields.pronunciation || '').trim();
    const pos = String(fields.pos || fields.partOfSpeech || '').trim();
    const example = String(fields.example || '').trim();
    const exampleVi = String(fields.exampleVi || fields.exampleTranslation || '').trim();
    const note = String(fields.note || fields.notes || '').trim();
    let back = String(fields.back || '').trim();
    if (meaningVi || termEn) back = meaningVi && termEn ? `${meaningVi} (${termEn})` : (meaningVi || termEn);
    const out = {
      deck_id: deckId,
      front: term || fields.front,
      back: back || fields.back,
      pronunciation: reading,
      part_of_speech: pos,
      example,
      example_translation: exampleVi,
      notes: note,
      term: term || fields.front || '',
      reading,
      meaning_vi: meaningVi || splitBack(back).meaningVi,
      term_en: termEn || splitBack(back).termEn,
      pos,
      example_vi: exampleVi,
      note,
      example_reading: String(fields.exampleReading || '').trim(),
      senses: Array.isArray(fields.senses) ? fields.senses : [],
      example_source: String(fields.exampleSource || '').trim(),
      example_source_id: String(fields.exampleSourceId || '').trim(),
      example_source_url: String(fields.exampleSourceUrl || '').trim(),
      example_license: String(fields.exampleLicense || '').trim(),
      example_owner: String(fields.exampleOwner || '').trim(),
      example_translation_ai: !!fields.exampleTranslationAi
    };
    if (fields.imagePath != null) out.image_path = String(fields.imagePath || '');
    if (fields.pitchAccent !== undefined) {
      const nums = Array.isArray(fields.pitchAccent)
        ? [...new Set(fields.pitchAccent.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 30))]
        : [];
      out.pitch_accent = nums.length ? nums : null;
    }
    return out;
  }

  function classicOnly(row) {
    const {
      deck_id, front, back, pronunciation, part_of_speech, example, example_translation, notes, updated_at
    } = row;
    const out = { front, back, pronunciation, part_of_speech, example, example_translation, notes };
    if (deck_id != null) out.deck_id = deck_id;
    if (updated_at) out.updated_at = updated_at;
    return out;
  }
  const missingCol = e => /column|schema cache|meaning_vi|term_en|example_vi|image_path|example_source|example_reading|example_translation_ai|pitch_accent|senses/i.test(String(e?.message || e || ''));
  function missingColumnName(error) {
    const msg = String(error?.message || error || '');
    const found = msg.match(/Could not find the '([^']+)' column/i);
    if (found) return found[1];
    const absent = msg.match(/column\s+(?:[\w]+\.)?([a-z0-9_]+)\s+does not exist/i);
    return absent ? absent[1] : '';
  }
  function dropMissingColumn(row, col) {
    if (Array.isArray(row)) return row.map(item => dropMissingColumn(item, col));
    if (!row || !(col in row)) return row;
    const next = { ...row };
    delete next[col];
    return next;
  }
  function rowHasColumn(row, col) {
    if (Array.isArray(row)) return row.some(item => item && Object.prototype.hasOwnProperty.call(item, col));
    return !!(row && Object.prototype.hasOwnProperty.call(row, col));
  }
  function classicWithImage(row) {
    if (Array.isArray(row)) return row.map(classicWithImage);
    const out = classicOnly(row);
    if (row && row.image_path != null) out.image_path = row.image_path;
    return out;
  }
  async function writeWithMissingColumns(row, run) {
    let current = row;
    for (let i = 0; i < 20; i++) {
      const res = await run(current);
      if (!res.error) return res;
      const col = missingColumnName(res.error);
      if (col && rowHasColumn(current, col)) {
        current = dropMissingColumn(current, col);
        continue;
      }
      if (missingCol(res.error)) return run(classicWithImage(current));
      return res;
    }
    return { data: null, error: new Error('card_write_failed') };
  }

  async function createCard(deckId, fields) {
    if (isGuest()) {
      const t = now();
      const row = cardRow(deckId, fields);
      const card = mapCard({ ...row, id: uid(), deck_id: deckId, created_at: t, updated_at: t, imageLocal: !!fields.imageLocal }, null);
      data.cards.push(card);
      persistGuestData();
      return card;
    }
    const full = cardRow(deckId, fields);
    const res = await writeWithMissingColumns(full, row => sb.from('cards').insert(row).select().single());
    if (res.error) throw res.error;
    const card = mapCard(res.data, null);
    data.cards.push(card);
    return card;
  }

  // Bulk insert in chunks (Supabase-friendly). fieldsList: [{front,back,...}]
  async function createCardsBulk(deckId, fieldsList, opts = {}) {
    if (!fieldsList.length) return [];
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    const chunkSize = 80;
    const created = [];
    if (isGuest()) {
      for (let i = 0; i < fieldsList.length; i++) {
        created.push(await createCard(deckId, fieldsList[i]));
        if (onProgress) onProgress(created.length, fieldsList.length);
      }
      return created;
    }
    for (let i = 0; i < fieldsList.length; i += chunkSize) {
      const chunk = fieldsList.slice(i, i + chunkSize).map(f => cardRow(deckId, f));
      const res = await writeWithMissingColumns(chunk, rows => sb.from('cards').insert(rows).select());
      if (res.error) throw res.error;
      (res.data || []).forEach(r => {
        const card = mapCard(r, null);
        data.cards.push(card);
        created.push(card);
      });
      if (onProgress) onProgress(created.length, fieldsList.length);
    }
    return created;
  }

  async function savePitch(id, accents) {
    const card = data.cards.find(c => c.id === id);
    if (!card) return null;
    const nums = Array.isArray(accents)
      ? [...new Set(accents.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 30))]
      : [];
    card.pitchAccent = nums.length ? nums : null;
    if (isGuest()) {
      persistGuestData();
      return card;
    }
    const { error } = await sb.from('cards').update({ pitch_accent: card.pitchAccent, updated_at: now() }).eq('id', id);
    if (error) throw error;
    return card;
  }

  async function updateCard(id, fields) {
    if (isGuest()) {
      const card = data.cards.find(c => c.id === id);
      if (!card) throw new Error('Card not found');
      const row = cardRow(card.deckId, fields);
      if (fields.senses === undefined) row.senses = Array.isArray(card.senses) ? card.senses : [];
      const keepLocal = card.imageLocal;
      const keepPath = card.imagePath;
      Object.assign(card, mapCard({ ...row, id: card.id, deck_id: card.deckId, created_at: card.createdAt, updated_at: now() }, {
        is_mastered: card.isMastered, last_studied_at: card.lastStudiedAt
      }), {
        imageLocal: fields.imageLocal != null ? !!fields.imageLocal : keepLocal,
        imagePath: fields.imagePath != null ? String(fields.imagePath || '') : keepPath
      });
      persistGuestData();
      return card;
    }
    const row = cardRow(null, fields);
    const patch = {
      front: row.front,
      back: row.back,
      pronunciation: row.pronunciation,
      part_of_speech: row.part_of_speech,
      example: row.example,
      example_translation: row.example_translation,
      notes: row.notes,
      term: row.term,
      reading: row.reading,
      meaning_vi: row.meaning_vi,
      term_en: row.term_en,
      pos: row.pos,
      example_vi: row.example_vi,
      note: row.note,
      image_path: fields.imagePath != null ? String(fields.imagePath || '') : undefined,
      example_reading: row.example_reading,
      senses: fields.senses !== undefined ? row.senses : undefined,
      example_source: row.example_source,
      example_source_id: row.example_source_id,
      example_source_url: row.example_source_url,
      example_license: row.example_license,
      example_owner: row.example_owner,
      example_translation_ai: !!row.example_translation_ai,
      pitch_accent: row.pitch_accent,
      updated_at: now()
    };
    Object.keys(patch).forEach(k => { if (patch[k] === undefined) delete patch[k]; });
    const res = await writeWithMissingColumns(patch, row => sb.from('cards').update(row).eq('id', id).select().single());
    if (res.error) throw res.error;
    const card = data.cards.find(c => c.id === id);
    if (card) Object.assign(card, mapCard(res.data, { is_mastered: card.isMastered, last_studied_at: card.lastStudiedAt }));
    return card;
  }

  async function removeCard(id) {
    const card = data.cards.find(c => c.id === id);
    const path = card?.imagePath || '';
    if (isGuest()) {
      if (typeof CardImages !== 'undefined') { try { await CardImages.idbDel(id); } catch (_) {} }
      data.cards = data.cards.filter(c => c.id !== id);
      persistGuestData();
      return;
    }
    const { error } = await sb.from('cards').delete().eq('id', id);
    if (error) throw error;
    data.cards = data.cards.filter(c => c.id !== id);
    if (path) { try { await deleteImageIfUnused(path); } catch (_) {} }
  }

  async function uploadCardImage(path, blob, mime) {
    if (isGuest()) guestBlocked();
    if (!sb) initClient();
    const uid_ = user?.id || '';
    if (!uid_ || !String(path || '').startsWith(uid_ + '/')) {
      const err = new Error('bad_path');
      err.code = 'bad_path';
      throw err;
    }
    if (!blob || blob.size > 102400) {
      const err = new Error('image_too_large');
      err.code = 'image_too_large';
      throw err;
    }
    const contentType = mime === 'image/jpeg' || blob?.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const { error } = await sb.storage.from('card-images').upload(path, blob, {
      upsert: true,
      contentType,
      cacheControl: '31536000'
    });
    if (error) throw error;
    return path;
  }

  async function signedCardImageUrl(path) {
    if (!path || isGuest()) return '';
    if (!sb) initClient();
    const { data: signed, error } = await sb.storage.from('card-images').createSignedUrl(path, 3600);
    if (error) return '';
    return signed?.signedUrl || '';
  }

  async function deleteImageIfUnused(path) {
    if (!path || isGuest()) return;
    if (!sb) initClient();
    const still = data.cards.some(c => c.imagePath === path);
    if (still) return;
    const { count, error } = await sb.from('cards').select('id', { count: 'exact', head: true }).eq('image_path', path);
    if (error) return;
    if ((count || 0) > 0) return;
    await sb.storage.from('card-images').remove([path]);
  }

  async function upsertProgress(cardId, { isMastered, lastStudiedAt }) {
    if (isGuest()) {
      const card = data.cards.find(c => c.id === cardId);
      if (card) {
        card.isMastered = !!isMastered;
        if (lastStudiedAt) card.lastStudiedAt = lastStudiedAt;
        const deck = data.decks.find(d => d.id === card.deckId);
        if (deck && lastStudiedAt) deck.lastStudiedAt = lastStudiedAt;
      }
      persistGuestData();
      return;
    }
    const row = {
      user_id: user.id,
      card_id: cardId,
      is_mastered: !!isMastered,
      last_studied_at: lastStudiedAt || null
    };
    const { error } = await sb.from('card_progress').upsert(row, { onConflict: 'user_id,card_id' });
    if (error) throw error;
    const card = data.cards.find(c => c.id === cardId);
    if (card) {
      card.isMastered = !!isMastered;
      if (lastStudiedAt) card.lastStudiedAt = lastStudiedAt;
      const deck = data.decks.find(d => d.id === card.deckId);
      if (deck && lastStudiedAt) deck.lastStudiedAt = lastStudiedAt;
    }
  }

  async function recordStudy(cardId) {
    if (!cardId) return null;
    if (!Array.isArray(data.studyLog)) data.studyLog = [];
    const row = { id: uid(), cardId, studiedAt: now() };
    data.studyLog.push(row);
    if (isGuest()) {
      persistGuestData();
      return row;
    }
    try {
      const { data: saved, error } = await sb.from('study_log').insert({
        user_id: user.id,
        card_id: cardId,
        studied_at: row.studiedAt
      }).select('id, card_id, studied_at').single();
      if (error) throw error;
      row.id = saved.id;
      row.cardId = saved.card_id;
      row.studiedAt = saved.studied_at;
    } catch (e) {
      if (!/study_log|schema cache|does not exist|PGRST/i.test(errMsg(e))) throw e;
    }
    return row;
  }

  async function addHistory(entry) {
    if (isGuest()) {
      const h = {
        id: uid(),
        deckId: entry.deckId,
        type: entry.type,
        totalQuestions: entry.totalQuestions || 0,
        correctAnswers: entry.correctAnswers || 0,
        incorrectAnswers: entry.incorrectAnswers || 0,
        studiedAt: entry.studiedAt || now()
      };
      data.history.unshift(h);
      const deck = data.decks.find(d => d.id === h.deckId);
      if (deck) deck.lastStudiedAt = h.studiedAt;
      persistGuestData();
      return h;
    }
    const row = {
      user_id: user.id,
      deck_id: entry.deckId,
      type: entry.type,
      total_questions: entry.totalQuestions || 0,
      correct_answers: entry.correctAnswers || 0,
      incorrect_answers: entry.incorrectAnswers || 0,
      studied_at: entry.studiedAt || now()
    };
    const { data: r, error } = await sb.from('learning_history').insert(row).select().single();
    if (error) throw error;
    const h = mapHist(r);
    data.history.unshift(h);
    const deck = data.decks.find(d => d.id === h.deckId);
    if (deck) deck.lastStudiedAt = h.studiedAt;
    return h;
  }

  async function updateHistory(id, patch) {
    if (isGuest()) {
      const h = data.history.find(x => x.id === id);
      if (!h) return null;
      if (patch.totalQuestions != null) h.totalQuestions = patch.totalQuestions;
      if (patch.correctAnswers != null) h.correctAnswers = patch.correctAnswers;
      if (patch.incorrectAnswers != null) h.incorrectAnswers = patch.incorrectAnswers;
      if (patch.studiedAt) h.studiedAt = patch.studiedAt;
      persistGuestData();
      return h;
    }
    const row = {};
    if (patch.totalQuestions != null) row.total_questions = patch.totalQuestions;
    if (patch.correctAnswers != null) row.correct_answers = patch.correctAnswers;
    if (patch.incorrectAnswers != null) row.incorrect_answers = patch.incorrectAnswers;
    if (patch.studiedAt) row.studied_at = patch.studiedAt;
    const { data: r, error } = await sb.from('learning_history').update(row).eq('id', id).select().single();
    if (error) throw error;
    const h = data.history.find(x => x.id === id);
    if (h) Object.assign(h, mapHist(r));
    return h;
  }

  async function seedSamples() {
    const samples = [
      ['Japanese Basics', 'Everyday Japanese words', 'ja', [
        ['ありがとう', 'Thank you', 'ありがとう', 'phrase', 'ありがとうございます。', 'Thank you very much.'],
        ['水', 'Water', 'みず', 'noun', '', ''],
        ['食べる', 'To eat', 'たべる', 'verb', '', ''],
        ['大きい', 'Big', 'おおきい', 'adjective', '', ''],
        ['学校', 'School', 'がっこう', 'noun', '', '']
      ]],
      ['English Essentials', 'Useful advanced English words', 'en', [
        ['serendipity', 'Finding something good by chance', '/ˌserənˈdɪpɪti/', 'noun', '', ''],
        ['ephemeral', 'Lasting a very short time', '/əˈfem(ə)rəl/', 'adjective', '', ''],
        ['resilient', 'Able to recover quickly', '/rɪˈzɪliənt/', 'adjective', '', ''],
        ['meticulous', 'Very careful and precise', '/məˈtɪkjələs/', 'adjective', '', ''],
        ['ubiquitous', 'Found everywhere', '/juːˈbɪkwɪtəs/', 'adjective', '', '']
      ]]
    ];
    for (const [title, description, language, rows] of samples) {
      const deck = await createDeck({ title, description, language, visibility: 'private' });
      for (const [front, back, pronunciation, partOfSpeech, example, exampleTranslation] of rows) {
        await createCard(deck.id, { front, back, pronunciation, partOfSpeech, example, exampleTranslation, notes: '' });
      }
    }
    persistGuestData();
  }

  // ---------- Auth ----------
  async function getSession() {
    try {
      if (sessionStorage.getItem(GUEST_KEY) === '1') {
        enterGuest();
        return { user, access_token: null };
      }
    } catch (_) {}
    if (!sb) initClient();
    const { data: { session }, error } = await sb.auth.getSession();
    if (error) throw error;
    user = session?.user || null;
    guestMode = false;
    if (!user || profileCache?.id !== user.id) clearProfileCache(false);
    return session;
  }

  async function signUp(email, password) {
    exitGuest();
    if (!sb) initClient();
    const { data: res, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;
    user = res.user;
    return res;
  }

  async function signIn(email, password, remember = true) {
    exitGuest();
    setPersistPreference(!!remember);
    const { data: res, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    user = res.user;
    return res;
  }

  function functionsConfig() {
    const c = window.APP_CONFIG || {};
    return { url: String(c.SUPABASE_URL || '').replace(/\/$/, ''), key: c.SUPABASE_ANON_KEY || '' };
  }

  async function callPasswordReset(body, accessToken) {
    const { url, key } = functionsConfig();
    if (!url || !key) throw new Error('Missing Supabase config. Edit js/config.js with your project URL and anon key.');
    let token = accessToken || key;
    if (!accessToken && sb) {
      const { data } = await sb.auth.getSession();
      if (data?.session?.access_token && body?.action !== 'request') token = data.session.access_token;
    }
    const res = await fetch(`${url}/functions/v1/password-reset`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (res.status === 404) {
      const err = new Error(typeof I18n !== 'undefined' ? I18n.t('resetNotDeployed') : 'Password reset is not deployed yet.');
      err.code = 'not_deployed';
      throw err;
    }
    if (!res.ok) {
      const code = data?.error || 'reset_failed';
      const fallback = code === 'mail_not_configured' && typeof I18n !== 'undefined'
        ? I18n.t('resetMailMissing')
        : (typeof I18n !== 'undefined' ? I18n.t('resetFailed') : 'Could not reset the password.');
      const err = new Error(fallback);
      err.code = code;
      throw err;
    }
    return data;
  }

  async function resetPassword(email) {
    if (!sb) initClient();
    const { error } = await sb.auth.resetPasswordForEmail(String(email || '').trim(), {
      redirectTo: recoveryRedirectTo()
    });
    if (error) throw error;
  }

  async function getPasswordResetState() {
    if (isGuest() || !user) return null;
    if (!sb) initClient();
    const { data, error } = await sb.from('password_reset_tickets').select('expires_at').eq('user_id', user.id).maybeSingle();
    if (error) {
      if (/password_reset_tickets|schema cache|does not exist/i.test(error.message || '')) return null;
      throw error;
    }
    if (!data?.expires_at) return null;
    const expired = new Date(data.expires_at).getTime() <= Date.now();
    return { mustChange: !expired, expired, expiresAt: data.expires_at };
  }

  async function completePasswordReset() {
    if (isGuest() || !user) return null;
    if (!sb) initClient();
    return callPasswordReset({ action: 'complete' });
  }

  async function invalidateExpiredPasswordReset() {
    if (isGuest() || !user) return null;
    if (!sb) initClient();
    return callPasswordReset({ action: 'invalidate' });
  }

  async function signOut() {
    if (isGuest()) {
      exitGuest();
      return;
    }
    if (!sb) initClient();
    const { error } = await sb.auth.signOut({ scope: 'local' });
    if (error) throw error;
    clearPasswordRecovery();
    clearAuthKeys(localStorage);
    clearAuthKeys(sessionStorage);
    user = null;
    guestMode = false;
    data = { decks: [], cards: [], history: [], studyLog: [] };
    clearProfileCache();
    clearAppCache();
  }

  function onAuthChange(cb) {
    if (!sb) initClient();
    return sb.auth.onAuthStateChange((_event, session) => {
      if (session?.user && (guestMode || user?.isGuest)) exitGuest();
      user = session?.user || (isGuest() ? user : null);
      if (!session?.user && !isGuest()) {
        clearProfileCache();
        clearAppCache();
      }
      cb(session);
    });
  }

  // Keep export/import as local JSON helpers (owner decks only)
  const exportJSON = () => JSON.stringify({
    app: 'my-vocabulary', version: 2, exportedAt: now(),
    decks: data.decks.filter(d => d.isOwner),
    cards: data.cards.filter(c => data.decks.find(d => d.id === c.deckId)?.isOwner).map(c => ({
      ...c,
      reading: c.reading || c.pronunciation || '',
      pronunciation: c.reading || c.pronunciation || '',
      pos: c.pos || c.partOfSpeech || '',
      partOfSpeech: c.pos || c.partOfSpeech || ''
    })),
    history: data.history
  }, null, 2);

  // ---------- Profile ----------
  function mapProfile(r) {
    if (!r) return null;
    return {
      id: r.id,
      fullName: r.full_name || '',
      username: r.username || '',
      email: r.email || '',
      bio: r.bio || '',
      country: r.country || '',
      avatarUrl: r.avatar_url || '',
      nativeLanguage: r.native_language || 'Vietnamese',
      learningLanguages: Array.isArray(r.learning_languages) ? r.learning_languages : [],
      preferredMode: r.preferred_mode || 'flashcards',
      theme: r.theme || 'system',
      accentColor: r.accent_color || 'purple',
      backgroundColor: r.background_color || 'accent',
      uiLanguage: r.ui_language || 'en',
      seasonEffects: Object.prototype.hasOwnProperty.call(r, 'season_effects') ? r.season_effects !== false : undefined,
      showPitchAccent: Object.prototype.hasOwnProperty.call(r, 'show_pitch_accent') ? r.show_pitch_accent !== false : undefined,
      speechVoice: Object.prototype.hasOwnProperty.call(r, 'speech_voice') ? String(r.speech_voice || '') : undefined,
      speechEnAccent: r.speech_en_accent === 'en-GB' ? 'en-GB' : (Object.prototype.hasOwnProperty.call(r, 'speech_en_accent') ? 'en-US' : undefined),
      speechRate: Object.prototype.hasOwnProperty.call(r, 'speech_rate') ? (Number(r.speech_rate) === 0.75 ? 0.75 : 1) : undefined,
      speechAutoRead: Object.prototype.hasOwnProperty.call(r, 'speech_auto_read') ? r.speech_auto_read === true : undefined,
      updatedAt: r.updated_at
    };
  }

  function readStoredProfile(uid) {
    if (!uid) return null;
    try {
      const parsed = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || 'null');
      if (!parsed || parsed.id !== uid || parsed.isGuest) return null;
      return parsed;
    } catch (_) { return null; }
  }

  function writeStoredProfile(profile) {
    if (!profile || profile.isGuest || !profile.id) return;
    try { localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile)); } catch (_) {}
  }

  function rememberProfile(profile) {
    profileCache = profile || null;
    profileFresh = !!profileCache;
    if (profileCache) writeStoredProfile(profileCache);
    return profileCache;
  }

  function clearProfileCache(removeStored = true) {
    profileCache = null;
    profileFresh = false;
    profileInflight = null;
    if (!removeStored) return;
    try { localStorage.removeItem(PROFILE_CACHE_KEY); } catch (_) {}
  }

  function peekProfile() {
    if (isGuest()) return guestProfile();
    if (profileCache && profileCache.id === user?.id) return profileCache;
    const stored = readStoredProfile(user?.id);
    if (stored) {
      profileCache = stored;
      profileFresh = false;
    }
    return stored;
  }

  function guestProfile() {
    return {
      id: GUEST_ID,
      fullName: (typeof I18n !== 'undefined' ? I18n.t('guestName') : 'Guest'),
      username: 'guest',
      email: 'guest@local',
      bio: '',
      country: '',
      avatarUrl: '',
      nativeLanguage: 'Vietnamese',
      learningLanguages: ['Japanese', 'English'],
      preferredMode: 'flashcards',
      theme: typeof Theme !== 'undefined' ? Theme.get() : 'system',
      accentColor: typeof Theme !== 'undefined' ? Theme.getAccent() : 'purple',
      backgroundColor: typeof Theme !== 'undefined' && Theme.getBackground ? Theme.getBackground() : 'accent',
      uiLanguage: typeof I18n !== 'undefined' ? I18n.get() : 'en',
      seasonEffects: typeof seasonEffectsEnabled === 'function' ? seasonEffectsEnabled() : true,
      showPitchAccent: typeof Pitch !== 'undefined' ? Pitch.visible() : true,
      speechVoice: typeof Speech !== 'undefined' ? Speech.prefs().voice : '',
      speechEnAccent: typeof Speech !== 'undefined' ? Speech.prefs().enAccent : 'en-US',
      speechRate: typeof Speech !== 'undefined' ? Speech.prefs().rate : 1,
      speechAutoRead: typeof Speech !== 'undefined' ? Speech.prefs().autoRead : false,
      updatedAt: now(),
      isGuest: true
    };
  }

  async function ensureProfile() {
    if (!user) throw new Error('Not signed in');
    if (isGuest()) return guestProfile();
    if (profileFresh && profileCache && profileCache.id === user.id && !profileCache.isGuest) return profileCache;
    if (profileInflight) return profileInflight;
    profileInflight = (async () => {
      const { data: existing, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (error) throw error;
      if (existing) return rememberProfile(mapProfile(existing));
      const row = {
        id: user.id,
        email: user.email || '',
        full_name: (user.email || 'user').split('@')[0]
      };
      const { data: created, error: ie } = await sb.from('profiles').insert(row).select().single();
      if (ie) throw ie;
      return rememberProfile(mapProfile(created));
    })();
    try {
      return await profileInflight;
    } finally {
      profileInflight = null;
    }
  }

  async function getProfile() {
    if (isGuest()) return guestProfile();
    if (!sb) initClient();
    return ensureProfile();
  }

  async function updateAppearance(fields = {}) {
    if (!user) throw new Error('Not signed in');
    const theme = ['light', 'dark', 'system'].includes(fields.theme) ? fields.theme : null;
    const accent = typeof Theme !== 'undefined' && Theme.isAccent?.(fields.accentColor) ? fields.accentColor : null;
    const background = typeof Theme !== 'undefined' && Theme.isBackground?.(fields.backgroundColor) ? fields.backgroundColor : null;
    const seasonEffects = typeof fields.seasonEffects === 'boolean' ? fields.seasonEffects : null;
    const showPitchAccent = typeof fields.showPitchAccent === 'boolean' ? fields.showPitchAccent : null;
    const speechVoice = typeof fields.speechVoice === 'string' ? fields.speechVoice : null;
    const speechEnAccent = fields.speechEnAccent === 'en-GB' || fields.speechEnAccent === 'en-US' ? fields.speechEnAccent : null;
    const speechRate = fields.speechRate === 0.75 || fields.speechRate === 1 || Number(fields.speechRate) === 0.75 || Number(fields.speechRate) === 1
      ? (Number(fields.speechRate) === 0.75 ? 0.75 : 1) : null;
    const speechAutoRead = typeof fields.speechAutoRead === 'boolean' ? fields.speechAutoRead : null;
    if (isGuest()) {
      if (theme && typeof Theme !== 'undefined') Theme.set(theme);
      if (accent && typeof Theme !== 'undefined') Theme.setAccent(accent);
      if (background && typeof Theme !== 'undefined') Theme.setBackground(background);
      return guestProfile();
    }
    await ensureProfile();
    const patch = { updated_at: now() };
    if (theme) patch.theme = theme;
    if (accent) patch.accent_color = accent;
    if (background) patch.background_color = background;
    if (seasonEffects != null) patch.season_effects = seasonEffects;
    if (showPitchAccent != null) patch.show_pitch_accent = showPitchAccent;
    if (speechVoice != null) patch.speech_voice = speechVoice;
    if (speechEnAccent != null) patch.speech_en_accent = speechEnAccent;
    if (speechRate != null) patch.speech_rate = speechRate;
    if (speechAutoRead != null) patch.speech_auto_read = speechAutoRead;
    let { data: r, error } = await sb.from('profiles').update(patch).eq('id', user.id).select().single();
    if (error && patch.speech_en_accent && /speech_en_accent/i.test(String(error.message || ''))) {
      delete patch.speech_en_accent;
      ({ data: r, error } = await sb.from('profiles').update(patch).eq('id', user.id).select().single());
    }
    if (error) throw error;
    return rememberProfile(mapProfile(r));
  }

  async function updateProfile(fields) {
    if (!user) throw new Error('Not signed in');
    if (isGuest()) {
      // Appearance only — stays on this device, never written to DB
      const theme = ['light', 'dark', 'system'].includes(fields.theme) ? fields.theme : 'system';
      const accent = typeof Theme !== 'undefined' && Theme.isAccent?.(fields.accentColor) ? fields.accentColor : 'purple';
      const background = typeof Theme !== 'undefined' && Theme.isBackground?.(fields.backgroundColor) ? fields.backgroundColor : 'accent';
      const lang = ['en', 'vi', 'ja'].includes(fields.uiLanguage) ? fields.uiLanguage : 'en';
      if (typeof Theme !== 'undefined') Theme.applyPrefs({ theme, accent_color: accent, background_color: background });
      if (typeof I18n !== 'undefined') I18n.set(lang, { refresh: false });
      const seasonEffects = typeof fields.seasonEffects === 'boolean'
        ? fields.seasonEffects
        : (typeof seasonEffectsEnabled === 'function' ? seasonEffectsEnabled() : true);
      const showPitchAccent = typeof fields.showPitchAccent === 'boolean'
        ? fields.showPitchAccent
        : (typeof Pitch !== 'undefined' ? Pitch.visible() : true);
      if (typeof Speech !== 'undefined') {
        Speech.setPrefs({
          voice: typeof fields.speechVoice === 'string' ? fields.speechVoice : Speech.prefs().voice,
          enAccent: fields.speechEnAccent === 'en-GB' || fields.speechEnAccent === 'en-US' ? fields.speechEnAccent : Speech.prefs().enAccent,
          rate: fields.speechRate != null ? fields.speechRate : Speech.prefs().rate,
          autoRead: typeof fields.speechAutoRead === 'boolean' ? fields.speechAutoRead : Speech.prefs().autoRead
        });
      }
      return { ...guestProfile(), theme, accentColor: accent, backgroundColor: background, uiLanguage: lang, seasonEffects, showPitchAccent };
    }
    const patch = {
      full_name: fields.fullName ?? '',
      username: fields.username ? String(fields.username).trim() : null,
      email: fields.email ?? user.email ?? '',
      bio: fields.bio ?? '',
      country: fields.country ?? '',
      native_language: fields.nativeLanguage || 'Vietnamese',
      learning_languages: fields.learningLanguages || [],
      preferred_mode: fields.preferredMode === 'quiz' ? 'quiz' : 'flashcards',
      theme: ['light', 'dark', 'system'].includes(fields.theme) ? fields.theme : 'system',
      accent_color: typeof Theme !== 'undefined' && Theme.isAccent?.(fields.accentColor) ? fields.accentColor : 'purple',
      background_color: typeof Theme !== 'undefined' && Theme.isBackground?.(fields.backgroundColor) ? fields.backgroundColor : 'accent',
      ui_language: ['en', 'vi', 'ja'].includes(fields.uiLanguage) ? fields.uiLanguage : 'en',
      updated_at: now()
    };
    if (typeof fields.seasonEffects === 'boolean') patch.season_effects = fields.seasonEffects;
    if (typeof fields.showPitchAccent === 'boolean') patch.show_pitch_accent = fields.showPitchAccent;
    if (typeof fields.speechVoice === 'string') patch.speech_voice = fields.speechVoice;
    if (fields.speechEnAccent === 'en-GB' || fields.speechEnAccent === 'en-US') patch.speech_en_accent = fields.speechEnAccent;
    if (fields.speechRate === 0.75 || fields.speechRate === 1 || Number(fields.speechRate) === 0.75 || Number(fields.speechRate) === 1) {
      patch.speech_rate = Number(fields.speechRate) === 0.75 ? 0.75 : 1;
    }
    if (typeof fields.speechAutoRead === 'boolean') patch.speech_auto_read = fields.speechAutoRead;
    if (fields.avatarUrl != null) patch.avatar_url = fields.avatarUrl || null;

    let { data: r, error } = await sb.from('profiles').update(patch).eq('id', user.id).select().single();
    if (error && patch.speech_en_accent && /speech_en_accent/i.test(String(error.message || ''))) {
      delete patch.speech_en_accent;
      ({ data: r, error } = await sb.from('profiles').update(patch).eq('id', user.id).select().single());
    }
    if (error) throw error;

    // Sync email in Auth if changed
    if (fields.email && fields.email !== user.email) {
      const { data: authRes, error: ae } = await sb.auth.updateUser({ email: fields.email });
      if (ae) throw ae;
      user = authRes.user;
    }
    return rememberProfile(mapProfile(r));
  }

  async function uploadAvatar(file) {
    const tx = (k, fallback) => (typeof I18n !== 'undefined' ? I18n.t(k) : fallback);
    if (isGuest()) guestBlocked();
    if (!user) throw new Error(tx('notSignedIn', 'Not signed in'));
    if (!file) throw new Error(tx('noFile', 'No file selected'));
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error(tx('avatarType', 'Avatar must be JPG, PNG, WEBP or GIF.'));
    if (file.size > 2 * 1024 * 1024) throw new Error(tx('avatarSize', 'Avatar must be under 2MB.'));

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${user.id}/avatar.${ext}`;
    const { error: upErr } = await sb.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (upErr) throw upErr;
    const { data } = sb.storage.from('avatars').getPublicUrl(path);
    const url = `${data.publicUrl}?t=${Date.now()}`;
    const { data: r, error } = await sb.from('profiles').update({ avatar_url: url, updated_at: now() }).eq('id', user.id).select().single();
    if (error) throw error;
    return rememberProfile(mapProfile(r));
  }

  async function changePassword(newPassword) {
    if (isGuest()) guestBlocked();
    if (!sb) initClient();
    const { data: res, error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw error;
    user = res.user;
    clearPasswordRecovery();
    return res;
  }

  async function deleteAccount() {
    if (isGuest()) guestBlocked();
    if (!sb) initClient();
    const { error } = await sb.rpc('delete_own_account');
    if (error) throw error;
    user = null;
    data = { decks: [], cards: [], history: [], studyLog: [] };
    clearProfileCache();
    clearAppCache();
    try { await sb.auth.signOut(); } catch (_) {}
  }

  return {
    configured, initClient, load, get: () => data, getUser: () => user,
    isGuest, enterGuest, exitGuest, hasGuestData, hasPersistedGuestData, persistGuestData, snapshotGuestForMigrate, migratePendingGuestData,
    guestJaReadingMoves, applyGuestJaReadingMoves, fixGuestSampleJaReadings,
    createDeck, updateDeck, removeDeck, createCard, createCardsBulk, updateCard, savePitch, removeCard,
    upsertProgress, recordStudy, addHistory, updateHistory, seedSamples,
    uploadCardImage, signedCardImageUrl, deleteImageIfUnused,
    getSession, signUp, signIn, resetPassword, getPasswordResetState, completePasswordReset, invalidateExpiredPasswordReset, signOut, onAuthChange, setPersistPreference,
    authRedirectParams, clearAuthRedirectParams, isPasswordRecovery, clearPasswordRecovery, markPasswordRecovery,
    getProfile, peekProfile, peekAppCache, updateProfile, updateAppearance, uploadAvatar, changePassword, deleteAccount,
    exportJSON, uid, now, errMsg, onError: null
  };
})();
