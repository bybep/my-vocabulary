/* Views and actions. Hash routes: #/ #/decks #/deck/:id #/study/:id #/quiz/:id #/stats #/login */
let D = { decks: [], cards: [], history: [], studyLog: [] };
let bootReady = true;
let pendingAuthError = '';
let currentProfile = null; // cached profile for dashboard / sidebar
let pendingLearn = null; // { mode, id, pool, dir } when starting study/quiz from deck modal
const decksView = { scope: 'all', q: '', lang: '' };
const deckDetailView = new Map();
const scrollByHash = new Map();
let navDepth = 0;
let navArmed = false;
let lastNavHash = '#/';
let restoreScrollY = null;

function armNav() {
  navDepth = 0;
  navArmed = true;
  lastNavHash = location.hash || '#/';
  try { history.replaceState({ mvDepth: 0 }, '', location.href); } catch (_) {}
}

function goAppBack() {
  if (navDepth > 0) {
    history.back();
    return;
  }
  if ((location.hash || '#/') !== '#/decks') location.hash = '#/decks';
}

function backLinkHtml() {
  return `<a href="#/decks" class="back-link" data-app-back>${I18n.t('backPrev')}</a>`;
}

function readingColLabel(deck) {
  return deckLangCode(deck) === 'ja' ? I18n.t('readingColJa') : readingLabelFor(deckLangCode(deck));
}
const $ = s => document.querySelector(s);
const V = () => $('#view');
const { esc } = UI;

function setCurrentProfile(p) {
  currentProfile = p || null;
  updateAuthUI();
}
function displayName() {
  if (Store.isGuest()) return I18n.t('guestName');
  return currentProfile?.username
    || currentProfile?.fullName
    || (Store.getUser()?.email || '').split('@')[0]
    || 'learner';
}
function localeTag() {
  return ({ en: 'en-GB', vi: 'vi-VN', ja: 'ja-JP' })[I18n.get()] || 'en-GB';
}
function welcomeHeroHtml() {
  const name = displayName();
  const url = currentProfile?.avatarUrl || '';
  const initial = (name || 'U').charAt(0).toUpperCase();
  const ava = url
    ? `<img class="hero-avatar" src="${esc(url)}" alt="">`
    : `<div class="hero-avatar fallback" aria-hidden="true">${esc(initial)}</div>`;
  return `<div class="welcome hero-welcome">
    <div class="hero-user">${ava}<div>
      <h1>${esc(I18n.t('hi', { name }))}</h1>
      <p>${esc(I18n.t('readyLearn'))}</p>
    </div></div>`;
}
const fmt = d => {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  // Day + month name + year (never ambiguous mm/dd)
  try {
    return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', year: 'numeric' }).format(dt);
  } catch {
    return `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
  }
};
const fmtT = d => {
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(localeTag(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(dt);
  } catch {
    return `${fmt(d)} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
};
function splitBackMeaning(back) {
  const s = String(back || '').trim();
  const m = s.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (m) return { meaningVi: m[1].trim(), termEn: m[2].trim() };
  return { meaningVi: s, termEn: '' };
}
function composeBack(meaningVi, termEn) {
  const vi = String(meaningVi || '').trim();
  const en = String(termEn || '').trim();
  if (vi && en) return `${vi} (${en})`;
  return vi || en;
}
function deckLangCode(deckOrLang) {
  if (deckOrLang && typeof deckOrLang === 'object') {
    return Lang.normalizeCode(deckOrLang.languageCode || deckOrLang.language || 'en');
  }
  return Lang.normalizeCode(deckOrLang || 'en');
}
function deckLangLabel(deck) {
  if (!deck) return '';
  return Lang.displayName(deck.languageCode || deck.language, deck.languageLabel || '');
}
function htmlLangOf(deckOrLang) {
  const code = deckLangCode(deckOrLang);
  return Lang.htmlLang(code) || code;
}
function cardView(c) {
  const parsed = splitBackMeaning(c.back);
  const pos = String(c.pos || c.partOfSpeech || '').trim();
  return {
    id: c.id,
    term: c.term || c.front || '',
    reading: c.reading || c.pronunciation || '',
    meaningVi: c.meaningVi || parsed.meaningVi || '',
    termEn: c.termEn || parsed.termEn || '',
    pos: !pos || /^word$/i.test(pos) ? '' : pos,
    example: c.example || '',
    exampleVi: c.exampleVi || c.exampleTranslation || '',
    exampleReading: c.exampleReading || '',
    senses: Array.isArray(c.senses) ? c.senses : [],
    exampleSource: c.exampleSource || '',
    exampleSourceId: c.exampleSourceId || '',
    exampleSourceUrl: c.exampleSourceUrl || '',
    exampleLicense: c.exampleLicense || '',
    exampleOwner: c.exampleOwner || '',
    exampleTranslationAi: !!c.exampleTranslationAi,
    pitchAccent: Array.isArray(c.pitchAccent) ? c.pitchAccent : null,
    imagePath: c.imagePath || '',
    imageLocal: !!c.imageLocal,
    note: c.note || c.notes || '',
    isMastered: !!c.isMastered
  };
}
function exampleCreditHtml(v) {
  const source = String(v?.exampleSource || '');
  if (!source && !v?.exampleOwner && !v?.exampleTranslationAi) return '';
  const ai = I18n.t('exampleAiLabel');
  let text = '';
  let href = v?.exampleSourceUrl || '';
  if (source === 'manual') text = I18n.t('exampleManual');
  else if (source === 'ai') text = ai;
  else if (source === 'jmdict') {
    text = I18n.t('jmdictCredit');
    href = href || 'https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project';
    if (v.exampleSourceId) text += ` · Tatoeba #${v.exampleSourceId}`;
  } else {
    text = I18n.t('tatoebaBy', { owner: v.exampleOwner || 'Tatoeba', license: v.exampleLicense || 'CC BY 2.0 FR' });
    href = href || 'https://tatoeba.org';
  }
  if (v?.exampleTranslationAi && source !== 'ai') text += ` · ${ai}`;
  if (!href || source === 'manual') return `<span class="ex-credit">${esc(text)}</span>`;
  return `<a class="ex-credit" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`;
}
function dictLookupHtml(term, lang) {
  const word = String(term || '').trim();
  if (!word || !String(lang || '').toLowerCase().startsWith('ja')) return '';
  const q = encodeURIComponent(word);
  return `<p class="dict-links"><a href="https://www.weblio.jp/content/${q}" target="_blank" rel="noopener noreferrer">Weblio</a> · <a href="https://dictionary.goo.ne.jp/word/${q}/" target="_blank" rel="noopener noreferrer">goo辞書</a></p>`;
}
function cardHasImage(c) {
  return !!(c && (c.imagePath || c.imageLocal));
}
function waitForImgEl(img, url) {
  return new Promise((resolve, reject) => {
    if (!img || !url) { reject(Object.assign(new Error('show_failed'), { code: 'show_failed' })); return; }
    const done = () => { img.onload = null; img.onerror = null; resolve(url); };
    img.onload = done;
    img.onerror = () => { img.onload = null; img.onerror = null; reject(Object.assign(new Error('show_failed'), { code: 'show_failed' })); };
    img.hidden = false;
    img.src = url;
    if (img.complete && img.naturalWidth) done();
  });
}
async function showSavedCardImage(card) {
  const url = await CardImages.resolveUrl(card);
  if (!url) throw Object.assign(new Error('show_failed'), { code: 'show_failed' });
  await CardImages.waitForUrl(url);
  const slot = document.querySelector(`[data-add-image="${card.id}"]`);
  if (slot) {
    let img = slot.matches('img') ? slot : slot.querySelector('img');
    if (!img) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'card-thumb-btn';
      btn.dataset.addImage = card.id;
      btn.setAttribute('aria-label', I18n.t('pickImage'));
      img = document.createElement('img');
      img.className = 'card-thumb';
      img.alt = '';
      img.dataset.cardImage = card.id;
      btn.append(img);
      slot.replaceWith(btn);
      btn.onclick = slot.onclick;
    }
    img.dataset.imagePath = card.imagePath || '';
    await waitForImgEl(img, url);
  }
  const formPreview = document.querySelector('#cardImagePreview');
  if (formPreview) await waitForImgEl(formPreview, url);
  return url;
}
async function commitCardImage(card, packed) {
  const saved = await CardImages.saveForCard(card, packed);
  D = Store.get();
  const fresh = cardById(saved.id) || saved;
  await showSavedCardImage(fresh);
  return fresh;
}
function packCardFields(v) {
  const term = String(v.term || v.front || '').trim();
  const meaningVi = String(v.meaningVi || '').trim();
  const termEn = String(v.termEn || '').trim();
  const reading = String(v.reading || v.pronunciation || '').trim();
  const pos = String(v.pos || v.partOfSpeech || '').trim();
  const example = String(v.example || '').trim();
  const exampleVi = String(v.exampleVi || v.exampleTranslation || '').trim();
  const note = String(v.note || v.notes || '').trim();
  const back = composeBack(meaningVi, termEn) || String(v.back || '').trim();
  return {
    front: term,
    back,
    pronunciation: reading,
    partOfSpeech: pos,
    example,
    exampleTranslation: exampleVi,
    notes: note,
    term,
    reading,
    meaningVi,
    termEn,
    pos,
    exampleVi,
    note,
    exampleReading: String(v.exampleReading || '').trim(),
    senses: Array.isArray(v.senses) ? v.senses : undefined,
    exampleSource: String(v.exampleSource || '').trim(),
    exampleSourceId: String(v.exampleSourceId || '').trim(),
    exampleSourceUrl: String(v.exampleSourceUrl || '').trim(),
    exampleLicense: String(v.exampleLicense || '').trim(),
    exampleOwner: String(v.exampleOwner || '').trim(),
    exampleTranslationAi: !!v.exampleTranslationAi,
    pitchAccent: v.pitchAccent === undefined ? undefined : v.pitchAccent,
    imagePath: v.imagePath != null ? String(v.imagePath || '') : undefined
  };
}
function pitchReadingHtml(v, lang) {
  if (!v.reading) return '';
  if (lang === 'ja' && typeof Pitch !== 'undefined' && Pitch.visible()) {
    const drawn = Pitch.render(v.reading, v.pitchAccent);
    if (drawn) return `${drawn}<p class="pitch-credit">${esc(I18n.t('pitchCreditShort'))}</p>`;
  }
  return `<p class="term-reading">${esc(v.reading)}</p>`;
}
function cardSenses(v) {
  if (Array.isArray(v.senses) && v.senses.length) return v.senses;
  return [{
    pos: v.pos || '',
    meaning: v.meaningVi || v.term || '',
    example: v.example || '',
    exampleReading: v.exampleReading || '',
    exampleVi: v.exampleVi || ''
  }];
}
function exampleStem(term) {
  return String(term || '').trim().replace(/[（(]\s*(する|な)\s*[）)]\s*$/, '').trim();
}
function highlightExampleHtml(example, term) {
  const raw = String(example || '');
  const needle = exampleStem(term);
  if (!raw || !needle) return esc(raw);
  const latin = /^[A-Za-z][A-Za-z\s'-]*$/.test(needle);
  const hay = latin ? raw.toLowerCase() : raw;
  const find = latin ? needle.toLowerCase() : needle;
  const wordChar = ch => /[A-Za-z]/.test(ch || '');
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const at = hay.indexOf(find, i);
    if (at < 0) { out += esc(raw.slice(i)); break; }
    const end = at + needle.length;
    const bound = !latin || (!wordChar(raw[at - 1]) && !wordChar(raw[end]));
    if (!bound) {
      out += esc(raw.slice(i, at + 1));
      i = at + 1;
      continue;
    }
    out += esc(raw.slice(i, at)) + `<mark class="study-word">${esc(raw.slice(at, end))}</mark>`;
    i = end;
  }
  return out;
}
function senseBackHtml(sense, lang, index, total, canSpeak, term) {
  const meaning = sense.meaning || '';
  const example = String(sense.example || '').trim();
  const speak = canSpeak && example
    ? `<button type="button" class="ex-audio speak" data-speak-example="${esc(example)}" lang="${esc(htmlLangOf(lang))}" aria-label="${esc(I18n.t('speakExample'))}">🔊</button>`
    : '';
  const pos = sense.pos ? posLabel(sense.pos) : null;
  const head = total > 1
    ? `<p class="sense-meta">${index + 1}${pos ? ` · ${esc(pos.full)}` : ''}</p>`
    : (sense.pos ? posBadge(sense.pos) : '');
  return `<div class="sense">
    ${head}
    <h2 class="meaning-vi">${esc(meaning)}</h2>
    ${(example || sense.exampleVi) ? `<div class="example">${example ? `<div class="ex-row" lang="${esc(htmlLangOf(lang))}"><span class="ex-text">${highlightExampleHtml(example, term)}${speak}</span></div>` : ''}${sense.exampleReading ? `<p class="example-reading"><small>${esc(sense.exampleReading)}</small></p>` : ''}${sense.exampleVi ? `<p class="translation">${esc(sense.exampleVi)}</p>` : ''}</div>` : ''}
  </div>`;
}
function cardBackHtml(v, lang, canSpeak = false) {
  const senses = cardSenses(v);
  const body = senses.map((s, idx) => senseBackHtml({
    pos: s.pos || '',
    meaning: s.meaning || v.meaningVi || v.term || '',
    example: s.example || '',
    exampleReading: s.exampleReading || '',
    exampleVi: s.exampleVi || ''
  }, lang, idx, senses.length, canSpeak, v.term || v.front || '')).join('');
  return `<div class="back-body">${pitchReadingHtml(v, lang)}${body}${v.termEn ? `<p class="term-en">${esc(v.termEn)}</p>` : ''}</div>`;
}
function posLabel(raw) {
  const k = String(raw || '').trim().toLowerCase();
  const map = {
    adjective: 'posAdj', adj: 'posAdj', a: 'posAdj',
    noun: 'posNoun', n: 'posNoun',
    verb: 'posVerb', v: 'posVerb',
    adverb: 'posAdv', adv: 'posAdv',
    preposition: 'posPrep', prep: 'posPrep',
    conjunction: 'posConj', conj: 'posConj',
    phrase: 'posPhrase', phr: 'posPhrase'
  };
  const key = map[k];
  if (key) return { short: I18n.t(key + 'Short'), full: I18n.t(key), cls: key };
  if (!raw) return null;
  return { short: raw, full: raw, cls: 'posOther' };
}
function posBadge(raw) {
  const p = posLabel(raw);
  if (!p) return '';
  return `<span class="pos-badge ${p.cls}" title="${esc(p.full)}">${esc(p.short)}</span>`;
}
function speakText(text, langHint = '') {
  if (typeof Speech !== 'undefined') return Speech.speak(text, { lang: langHint });
  if (!window.speechSynthesis || !String(text || '').trim()) return;
  const code = deckLangCode(langHint);
  const bcp = Lang.speechLang(code);
  if (!bcp) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(String(text).trim());
  u.lang = bcp;
  window.speechSynthesis.speak(u);
}
function canSpeakLang(langHint) {
  if (typeof Speech !== 'undefined') return Speech.canShow(langHint);
  return Lang.hasSpeechVoice(deckLangCode(langHint));
}
function speakBtnHtml(id, langHint, extraClass = '', labelKey = 'speak') {
  if (!canSpeakLang(langHint)) return '';
  return `<button type="button" class="icon-btn speak ${extraClass}" id="${id}" lang="${esc(htmlLangOf(langHint))}" aria-label="${esc(I18n.t(labelKey))}">🔊</button>`;
}
function speakStudyWord(card, deck) {
  if (typeof Speech !== 'undefined') return Speech.speakWord(cardView(card), deck);
  return speakText(cardView(card).term, deck);
}
function speakStudyExample(card, deck) {
  if (typeof Speech !== 'undefined') return Speech.speakExample(cardView(card), deck);
  return speakText(cardView(card).example, deck);
}
const deckOf = id => D.decks.find(d => d.id === id);
const cardsOf = id => D.cards.filter(c => c.deckId === id);
let keyHandler = null;
let busy = false;

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const empty = (icon, title, text, act, label, id = '') =>
  `<div class="empty"><div class="empty-ico">${icon}</div><h2>${title}</h2><p class="muted">${text}</p>${act ? `<button class="btn" data-act="${act}" data-id="${id}">${label}</button>` : ''}</div>`;
const stat = (n, l, c = 'p', i = '') => `<div class="stat ${c}"><i class="ico">${i}</i><b>${n}</b><span>${l}</span></div>`;
const lc = l => Lang.tagClass(l);
const notFound = () => {
  if (Store.isGuest()) {
    location.hash = '#/';
    return;
  }
  V().innerHTML = `<h1>${I18n.t('notFound')}</h1><a class="btn" href="#/decks">${I18n.t('backToDecks')}</a>`;
};
const visTag = d => {
  if (Store.isGuest()) return '';
  return d.visibility === 'public'
    ? `<span class="tag pub">${I18n.t('public')}</span>`
    : `<span class="tag priv">${I18n.t('private')}</span>`;
};
const ownerTag = d => d.isOwner ? '' : `<span class="tag shared">${I18n.t('shared')}</span>`;
function deckProgress(d) {
  const cs = cardsOf(d.id);
  const n = cs.length;
  const m = cs.filter(c => c.isMastered).length;
  const pct = n ? Math.round(m / n * 100) : 0;
  return { n, m, pct };
}
const deckCard = d => {
  const { n, pct } = deckProgress(d);
  const ownerActs = d.isOwner
    ? `<button type="button" class="icon-btn deck-more" data-menu="${d.id}" aria-label="${I18n.t('moreActions')}" aria-expanded="false">⋯</button>
       <div class="deck-menu" id="menu-${d.id}" hidden>
         <button type="button" data-act="editDeck" data-id="${d.id}">${I18n.t('edit')}</button>
         <button type="button" class="danger" data-act="delDeck" data-id="${d.id}">${I18n.t('delete')}</button>
       </div>`
    : '';
  return `<article class="card deck">
    <a class="deck-main" href="#/deck/${d.id}">
      <span class="tags">${visTag(d)}${ownerTag(d)}<span class="tag ${lc(d.languageCode || d.language)}">${esc(deckLangLabel(d))}</span></span>
      <h3>${esc(d.title)}</h3>
      <p>${esc(d.description) || '&nbsp;'}</p>
      <small>${n} ${I18n.t('cards').toLowerCase()} · ${fmt(d.createdAt)}</small>
      <div class="deck-prog" aria-label="${pct}%"><i style="width:${pct}%"></i></div>
    </a>
    <div class="deck-foot">
      <a class="btn sm" href="#/study/${d.id}">${I18n.t('study')}</a>
      <a class="btn ghost sm" href="#/quiz/${d.id}">${I18n.t('quiz')}</a>
      ${ownerActs}
    </div>
  </article>`;
};

async function withBusy(fn) {
  if (busy) return;
  busy = true;
  try { return await fn(); }
  catch (e) { UI.toast(Store.errMsg(e), 'err'); throw e; }
  finally { busy = false; }
}

function leaveGuestToAuth(mode = 'signup') {
  Store.snapshotGuestForMigrate();
  Store.exitGuest();
  D = { decks: [], cards: [], history: [] };
  updateAuthUI();
  location.hash = mode === 'login' ? '#/login' : '#/signup';
  authScreen(mode);
}

function renderGuestBanner() {
  if (!Store.isGuest()) {
    $('#guestBanner')?.remove();
    return;
  }
  if (sessionStorage.getItem('myVocabulary.guestBannerDismissed') === '1') {
    $('#guestBanner')?.remove();
    return;
  }
  let banner = $('#guestBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'guestBanner';
    banner.className = 'guest-banner';
    banner.setAttribute('role', 'status');
    document.body.appendChild(banner);
  }
  banner.innerHTML = `<button type="button" class="banner-x" id="guestBannerClose" aria-label="${I18n.t('dismiss')}">✕</button>
    <span>${I18n.t('guestBanner')}</span>
    <div class="banner-acts">
      <button type="button" class="btn sm" data-act="export">${I18n.t('export')}</button>
      <button type="button" class="btn ghost sm" id="guestSignIn">${I18n.t('signInToSave')}</button>
    </div>`;
  $('#guestBannerClose').onclick = () => {
    try { sessionStorage.setItem('myVocabulary.guestBannerDismissed', '1'); } catch (_) {}
    banner.remove();
  };
  $('#guestSignIn').onclick = () => leaveGuestToAuth('signup');
}

function updateAuthUI() {
  const u = Store.getUser();
  const box = $('#authBox');
  const appShell = $('#appShell');
  const logoutBtn = $('#logoutBtn');
  const guestAuthBtn = $('#guestAuthBtn');
  if (!u) {
    box.hidden = true;
    if (appShell) appShell.classList.add('guest');
    $('#guestBanner')?.remove();
    currentProfile = null;
    return;
  }
  box.hidden = false;
  const name = displayName();
  $('#userEmail').textContent = name;
  const mode = $('#mode');
  if (mode) mode.textContent = Store.isGuest() ? I18n.t('localDevice') : I18n.t('cloud');
  if (logoutBtn) logoutBtn.hidden = Store.isGuest();
  if (guestAuthBtn) {
    guestAuthBtn.hidden = !Store.isGuest();
    guestAuthBtn.textContent = I18n.t('signInSignUp');
  }
  if (Store.isGuest()) renderGuestBanner();
  else $('#guestBanner')?.remove();

  const sideAva = $('#sideAvatar');
  if (sideAva) {
    const url = currentProfile?.avatarUrl || '';
    const initial = (name || 'U').charAt(0).toUpperCase();
    sideAva.innerHTML = url
      ? `<img src="${esc(url)}" alt="">`
      : `<span>${esc(initial)}</span>`;
  }
  if (appShell) appShell.classList.remove('guest');
}

/* ---------- Auth helpers ---------- */
const REMEMBER_KEY = 'myVocabulary.rememberEmail';
const iconEye = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const iconEyeOff = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;

function passwordChecks(pw) {
  return {
    len: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    num: /[0-9]/.test(pw)
  };
}
function passwordValid(pw) {
  const c = passwordChecks(pw);
  return c.len && c.upper && c.lower && c.num;
}
function passwordField(name, label, autocomplete, placeholder) {
  return `<div class="field">
    <label for="${name}">${label} *</label>
    <div class="pw-wrap">
      <input id="${name}" type="password" name="${name}" required autocomplete="${autocomplete}" placeholder="${placeholder}">
      <button type="button" class="pw-toggle" data-pw="${name}" aria-label="${I18n.t('showPassword')}" aria-pressed="false">${iconEye}</button>
    </div>
  </div>`;
}
function bindPasswordToggles(root = document) {
  root.querySelectorAll('.pw-toggle').forEach(btn => {
    btn.onclick = () => {
      const input = root.querySelector(`#${btn.dataset.pw}`) || root.querySelector(`input[name="${btn.dataset.pw}"]`);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.setAttribute('aria-label', show ? I18n.t('hidePassword') : I18n.t('showPassword'));
      btn.innerHTML = show ? iconEyeOff : iconEye;
    };
  });
}
function renderPwRules(pw) {
  const c = passwordChecks(pw || '');
  const item = (ok, text) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : '○'} ${text}</li>`;
  return `<ul class="pw-rules" aria-live="polite">
    ${item(c.len, I18n.t('req8'))}
    ${item(c.upper, I18n.t('reqUpper'))}
    ${item(c.lower, I18n.t('reqLower'))}
    ${item(c.num, I18n.t('reqNum'))}
  </ul>`;
}

/* ---------- Auth screen ---------- */
function authScreen(mode = 'login') {
  document.body.classList.add('mode-auth');
  document.body.classList.remove('mode-learn');
  const isLogin = mode !== 'signup';
  const remembered = localStorage.getItem(REMEMBER_KEY) || '';
  V().innerHTML = `<div class="auth">
    <div class="auth-brand">
      <span class="auth-brand-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>
      </span>
      <strong>My Vocabulary</strong>
    </div>
    <div class="welcome"><div>
      <h1>${isLogin ? I18n.t('logIn') : I18n.t('signUp')}</h1>
      <p class="muted">${isLogin ? I18n.t('signInHint') : I18n.t('joinHint')}</p>
    </div></div>
    <div class="card auth-card">
      <form id="authForm" novalidate>
        <div class="field">
          <label for="email">${I18n.t('email')} *</label>
          <input id="email" type="email" name="email" required autocomplete="email" placeholder="you@email.com" value="${esc(remembered)}">
        </div>
        ${passwordField('password', I18n.t('password'), isLogin ? 'current-password' : 'new-password', isLogin ? I18n.t('yourPassword') : I18n.t('createStrongPw'))}
        ${isLogin ? '' : `${passwordField('confirm', I18n.t('confirmPassword'), 'new-password', I18n.t('reenterPw'))}
        <div id="pwRules">${renderPwRules('')}</div>`}
        ${isLogin ? `<div class="auth-row">
          <label class="check"><input type="checkbox" name="remember" id="remember"${remembered ? ' checked' : ''}> ${I18n.t('rememberMe')}</label>
          <button type="button" class="linkish" id="forgotBtn">${I18n.t('forgotPassword')}</button>
        </div>` : ''}
        <p class="err" id="authErr" role="alert">${esc(pendingAuthError)}</p>
        <button class="btn" type="submit" id="authSubmit">${isLogin ? I18n.t('logIn') : I18n.t('createAccountBtn')}</button>
        <button type="button" class="btn ghost" id="guestBtn" style="width:100%;margin-top:8px">${I18n.t('tryGuest')}</button>
        <p class="auth-switch muted">${isLogin
          ? `${I18n.t('noAccount')} <button type="button" class="linkish" data-mode="signup">${I18n.t('register')}</button>`
          : `${I18n.t('haveAccount')} <button type="button" class="linkish" data-mode="login">${I18n.t('logIn')}</button>`}</p>
      </form>
    </div>
  </div>`;

  V().querySelectorAll('[data-mode]').forEach(b => b.onclick = () => {
    location.hash = b.dataset.mode === 'signup' ? '#/signup' : '#/login';
    authScreen(b.dataset.mode);
  });
  $('#guestBtn').onclick = () => startGuest();
  bindPasswordToggles(V());

  const pwInput = $('#password');
  if (!isLogin && pwInput) {
    const syncRules = () => { const box = $('#pwRules'); if (box) box.innerHTML = renderPwRules(pwInput.value); };
    pwInput.addEventListener('input', syncRules);
  }

  const forgotBtn = $('#forgotBtn');
  if (forgotBtn) forgotBtn.onclick = () => showForgotPassword($('#email')?.value || '');

  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const email = String(fd.get('email') || '').trim();
    const password = String(fd.get('password') || '');
    const confirm = String(fd.get('confirm') || '');
    const remember = !!fd.get('remember');
    const err = $('#authErr');
    pendingAuthError = '';
    err.textContent = '';

    if (!email) { err.textContent = I18n.t('emailRequired'); return; }
    if (!password) { err.textContent = I18n.t('passwordRequired'); return; }

    if (!isLogin) {
      if (!passwordValid(password)) {
        err.textContent = I18n.t('passwordWeak');
        return;
      }
      if (password !== confirm) {
        err.textContent = I18n.t('passwordMismatch');
        return;
      }
    }

    try {
      await withBusy(async () => {
        if (isLogin) {
          await Store.signIn(email, password, remember);
          if (remember) localStorage.setItem(REMEMBER_KEY, email);
          else localStorage.removeItem(REMEMBER_KEY);
        } else {
          Store.setPersistPreference?.(true);
          const res = await Store.signUp(email, password);
          if (remember) localStorage.setItem(REMEMBER_KEY, email);
          if (!res.session) {
            UI.toast(I18n.t('confirmEmailToast'));
            authScreen('login');
            return;
          }
        }
        await bootApp();
      });
    } catch (ex) {
      err.textContent = Store.errMsg(ex);
    }
  };
}

function showForgotPassword(prefill = '') {
  const o = UI.modal(`<h2>${I18n.t('resetTitle')}</h2>
    <p class="muted">${I18n.t('resetHint')}</p>
    <label>${I18n.t('email')} *<input type="email" id="resetEmail" value="${esc(prefill)}" placeholder="you@email.com" autocomplete="email"></label>
    <p class="err" id="resetErr" role="alert"></p>
    <div class="row end modal-actions">
      <button type="button" class="btn ghost" data-x>${I18n.t('cancel')}</button>
      <button type="button" class="btn" id="resetGo">${I18n.t('sendReset')}</button>
    </div>`);
  o.querySelector('[data-x]').onclick = o.close;
  o.querySelector('#resetGo').onclick = async () => {
    const email = o.querySelector('#resetEmail').value.trim();
    const err = o.querySelector('#resetErr');
    err.textContent = '';
    if (!email) { err.textContent = I18n.t('emailRequired'); return; }
    const btn = o.querySelector('#resetGo');
    btn.disabled = true;
    try {
      await Store.resetPassword(email);
      o.close();
      UI.toast(I18n.t('resetSent'));
    } catch (ex) {
      err.textContent = Store.errMsg(ex);
      btn.disabled = false;
    }
  };
  o.querySelector('#resetEmail').focus();
}

function showRecoveryPasswordScreen() {
  document.body.classList.add('mode-auth');
  document.body.classList.remove('mode-learn');
  V().innerHTML = `<div class="auth">
    <div class="auth-brand">
      <span class="auth-brand-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8"/><path d="M8 11h6"/></svg>
      </span>
      <strong>My Vocabulary</strong>
    </div>
    <div class="welcome"><div>
      <h1>${I18n.t('setNewPasswordTitle')}</h1>
      <p class="muted">${I18n.t('setNewPasswordHint')}</p>
    </div></div>
    <div class="card auth-card">
      <form id="recoveryForm" novalidate>
        ${passwordField('newPassword', I18n.t('newPassword'), 'new-password', I18n.t('createStrongPw'))}
        ${passwordField('confirmNewPassword', I18n.t('confirmNewPassword'), 'new-password', I18n.t('reenterPw'))}
        <div id="recoveryPwRules">${renderPwRules('')}</div>
        <p class="err" id="recoveryPwErr" role="alert"></p>
        <button class="btn" type="submit" id="recoveryPwSave">${I18n.t('saveNewPassword')}</button>
        <button type="button" class="btn ghost" id="recoveryCancel" style="width:100%;margin-top:8px">${I18n.t('backToLogin')}</button>
      </form>
    </div>
  </div>`;
  bindPasswordToggles(V());
  const pwInput = $('#newPassword');
  pwInput?.addEventListener('input', () => {
    const box = $('#recoveryPwRules');
    if (box) box.innerHTML = renderPwRules(pwInput.value);
  });
  $('#recoveryCancel').onclick = async () => {
    try { await Store.signOut(); } catch (_) { Store.clearPasswordRecovery(); }
    location.hash = '#/login';
    authScreen('login');
  };
  $('#recoveryForm').onsubmit = async e => {
    e.preventDefault();
    const password = String($('#newPassword')?.value || '');
    const confirm = String($('#confirmNewPassword')?.value || '');
    const err = $('#recoveryPwErr');
    const btn = $('#recoveryPwSave');
    err.textContent = '';
    if (!passwordValid(password)) { err.textContent = I18n.t('passwordWeak'); return; }
    if (password !== confirm) { err.textContent = I18n.t('passwordMismatch'); return; }
    btn.disabled = true;
    try {
      await Store.changePassword(password);
      UI.toast(I18n.t('newPasswordSaved'));
      await bootApp();
    } catch (ex) {
      err.textContent = Store.errMsg(ex);
      btn.disabled = false;
    }
  };
  pwInput?.focus();
}

/* ---------- Dashboard ---------- */
function dashboard() {
  const guest = Store.isGuest();
  const mine = D.decks.filter(d => d.isOwner);
  const shared = guest ? [] : D.decks.filter(d => !d.isOwner);
  const total = D.cards.length, m = D.cards.filter(c => c.isMastered).length;
  const pct = total ? Math.round(m / total * 100) : 0;
  const recent = D.decks.filter(d => d.lastStudiedAt).sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt)).slice(0, 3);
  const startId = recent[0]?.id || mine[0]?.id || shared[0]?.id || '';
  const stats = guest
    ? `${stat(mine.length, I18n.t('myDecks'), 'c', '▦')}${stat(total, I18n.t('words'), 'p', 'Aa')}${stat(m, I18n.t('mastered'), 'g', '✔')}`
    : `${stat(mine.length, I18n.t('myDecks'), 'c', '▦')}${stat(shared.length, I18n.t('shared'), 'pink', '👥')}${stat(total, I18n.t('words'), 'p', 'Aa')}${stat(m, I18n.t('mastered'), 'g', '✔')}`;
  V().innerHTML = `${welcomeHeroHtml()}
  <div class="quick-acts">
    <button class="btn" data-act="newDeck" type="button">${I18n.t('newDeck')}</button>
    ${startId ? `<a class="btn ghost" href="#/study/${startId}">${I18n.t('startFlashcards')}</a>` : `<a class="btn ghost" href="#/decks">${I18n.t('browseDecks')}</a>`}
  </div></div>
  <div class="stats">${stats}</div>
  ${streakCardHtml()}
  <div class="card prog"><div class="row"><span>${I18n.t('learningProgress')}</span><b>${pct}%</b></div><div class="bar"><i style="width:${pct}%"></i></div></div>
  <h2>${I18n.t('recentlyStudied')}</h2>${recent.length ? `<div class="grid">${recent.map(deckCard).join('')}</div>` : `<p class="muted">${I18n.t('nothingStudied')}</p>`}
  <div class="row section-head"><h2>${I18n.t('yourDecks')}</h2><a href="#/decks">${I18n.t('viewAll')}</a></div>
  ${mine.length ? `<div class="grid">${mine.slice(0, 6).map(deckCard).join('')}</div>` : empty('📚', I18n.t('noDecks'), I18n.t('noDecksHint'), 'newDeck', I18n.t('newDeck'))}
  ${!guest && shared.length ? `<h2>${I18n.t('sharedEveryone')}</h2><div class="grid">${shared.slice(0, 6).map(deckCard).join('')}</div>` : ''}`;
  maybeCelebrateStreak();
}

function streakSeenKey() {
  const id = Store.getUser()?.id || 'guest';
  return `myVocabulary.streakSeen.${id}`;
}

function readStreakSeen() {
  try {
    const parsed = JSON.parse(localStorage.getItem(streakSeenKey()) || '[]');
    return Array.isArray(parsed) ? parsed.map(Number).filter(n => n > 0) : [];
  } catch (_) { return []; }
}

function writeStreakSeen(list) {
  try { localStorage.setItem(streakSeenKey(), JSON.stringify(list)); } catch (_) {}
}

function currentStreak() {
  return Streak.summarize({
    history: D.history || [],
    studyLog: D.studyLog || [],
    cards: D.cards || []
  });
}

function streakCardHtml() {
  const s = currentStreak();
  const locale = (typeof Lang !== 'undefined' && Lang.uiLocale) ? Lang.uiLocale() : undefined;
  const days = s.week.map(day => {
    const label = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(`${day.key}T12:00:00`));
    const stateKey = day.state === 'done' ? 'streakDone' : day.state === 'frozen' ? 'streakFrozen' : day.state === 'pending' ? 'streakPending' : day.state === 'future' ? 'streakPending' : 'streakMissed';
    const mark = day.state === 'done' ? '●' : day.state === 'frozen' ? '❄' : day.state === 'pending' ? '○' : day.state === 'future' ? '·' : '–';
    return `<div class="streak-day ${day.state}" title="${esc(I18n.t(stateKey))}"><span>${esc(label)}</span><b aria-hidden="true">${mark}</b></div>`;
  }).join('');
  const cardPct = Math.min(100, Math.round((Math.min(s.cardsToday, s.cardGoal) / s.cardGoal) * 100));
  return `<section class="card streak-card" aria-label="${esc(I18n.t('streakTitle'))}">
    <div class="streak-head">
      <div class="streak-flame ${s.flame}" aria-hidden="true">🔥</div>
      <div>
        <h2>${esc(I18n.t('streakTitle'))}</h2>
        <p class="streak-count">${esc(I18n.t('streakDays', { n: s.current }))}</p>
        <p class="muted">${esc(I18n.t('streakRecord', { n: s.record }))} · ${esc(I18n.t(s.freezeAvailable ? 'streakFreezeLeft' : 'streakFreezeUsed'))}</p>
      </div>
    </div>
    <div class="streak-week">${days}</div>
    <div class="streak-today">
      <div class="row"><span>${esc(I18n.t('streakToday', { n: Math.min(s.cardsToday, s.cardGoal), goal: s.cardGoal }))}</span><span>${esc(I18n.t(s.quizToday ? 'streakQuizDone' : 'streakQuizTodo'))}</span></div>
      <div class="bar"><i style="width:${cardPct}%"></i></div>
      <p class="muted">${esc(I18n.t('streakHint'))}</p>
    </div>
  </section>`;
}

function maybeCelebrateStreak() {
  const s = currentStreak();
  if (!s.todayDone) return;
  const seen = readStreakSeen();
  const hit = Streak.pendingMilestone(s.current, seen);
  if (!hit) return;
  const nextSeen = [...new Set([...seen, ...Streak.MILESTONES.filter(n => s.current >= n)])];
  writeStreakSeen(nextSeen);
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const note = document.createElement('div');
  note.className = reduce ? 'streak-burst still' : 'streak-burst';
  note.setAttribute('role', 'status');
  note.textContent = I18n.t('streakMilestone', { n: hit });
  document.body.appendChild(note);
  setTimeout(() => note.remove(), reduce ? 1800 : 1600);
}

/* ---------- Deck list ---------- */
function decks() {
  const guest = Store.isGuest();
  const langOpts = [...new Map(D.decks.map(d => {
    const code = d.languageCode || d.language || 'en';
    const key = code === 'und' ? `und:${d.languageLabel || ''}` : code;
    return [key, { value: key, label: deckLangLabel(d), code }];
  })).values()].sort((a, b) => a.label.localeCompare(b.label, Lang.uiLocale()));
  const sharedTab = guest
    ? `<button type="button" data-scope="shared" class="dim" title="${esc(I18n.t('signInToShare'))}" disabled>${I18n.t('shared')}</button>`
    : `<button type="button" data-scope="shared">${I18n.t('shared')}</button>`;
  V().innerHTML = `<div class="row section-head"><h1>${I18n.t('decks')}</h1><button class="btn" data-act="newDeck">${I18n.t('newDeck')}</button></div>
  <div class="row filters">
    <div class="seg" id="scope">
      <button type="button" data-scope="all" class="on">${I18n.t('all')}</button>
      <button type="button" data-scope="mine">${I18n.t('mine')}</button>
      ${sharedTab}
    </div>
    <input id="q" placeholder="${esc(I18n.t('searchDecks'))}" value="${esc(decksView.q)}">
    <div class="select-wrap field-select"><select id="lang" class="field-select-ctl"><option value="">${esc(I18n.t('allLanguages'))}</option>${langOpts.map(l => `<option value="${esc(l.value)}">${esc(l.label)}</option>`).join('')}</select></div>
  </div>
  ${guest ? `<p class="muted guest-share-hint">${I18n.t('signInToShare')}</p>` : ''}
  <div id="list"></div>`;
  let scope = ['all', 'mine', 'shared'].includes(decksView.scope) ? decksView.scope : 'all';
  if (guest && scope === 'shared') scope = 'all';
  if (decksView.lang && ![...$('#lang').options].some(o => o.value === decksView.lang)) decksView.lang = '';
  $('#lang').value = decksView.lang;
  $('#scope').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.scope === scope));
  const draw = () => {
    decksView.scope = scope;
    decksView.q = $('#q').value;
    decksView.lang = $('#lang').value;
    const q = $('#q').value.toLowerCase(), l = $('#lang').value;
    const r = D.decks.filter(d => {
      if (guest && !d.isOwner) return false;
      if (scope === 'mine' && !d.isOwner) return false;
      if (scope === 'shared' && d.isOwner) return false;
      const code = d.languageCode || d.language || 'en';
      const key = code === 'und' ? `und:${d.languageLabel || ''}` : code;
      return d.title.toLowerCase().includes(q) && (!l || key === l);
    });
    if (r.length) $('#list').innerHTML = `<div class="grid">${r.map(deckCard).join('')}</div>`;
    else if (D.decks.length) $('#list').innerHTML = `<p class="muted">${I18n.t('noMatch')}</p>`;
    else $('#list').innerHTML = empty('📚', I18n.t('noDecks'), I18n.t('noDecksHint'), 'newDeck', I18n.t('newDeck'));
  };
  $('#scope').onclick = e => {
    const b = e.target.closest('[data-scope]'); if (!b || b.disabled) return;
    scope = b.dataset.scope;
    $('#scope').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  };
  $('#q').oninput = $('#lang').onchange = draw; draw();
}

/* ---------- Deck detail ---------- */
function pickLearnScope(id, mode) {
  const deck = deckOf(id); if (!deck) return;
  const all = cardsOf(id);
  const un = all.filter(c => !c.isMastered);
  if (!all.length) {
    UI.toast(I18n.t('noCardsStudy'), 'err');
    return;
  }
  const o = UI.modal(`<h2>${I18n.t('studyScopeTitle')}</h2>
    <div class="scope-list">
      <label class="scope-opt"><input type="radio" name="scope" value="all" checked> ${I18n.t('scopeAll', { n: all.length })}</label>
      <label class="scope-opt"><input type="radio" name="scope" value="unmastered" ${un.length ? '' : 'disabled'}> ${I18n.t('scopeUnmastered', { n: un.length })}</label>
      <label class="scope-opt"><input type="radio" name="scope" value="random" ${all.length < 1 ? 'disabled' : ''}> ${I18n.t('scopeRandom')}</label>
    </div>
    ${mode === 'quiz' ? `<p class="muted" style="margin-top:12px">${I18n.t('quizDirection', { n: all.length })}</p>
      <div class="row"><button type="button" class="btn ghost" data-dir="fb">${I18n.t('wordToMeaning')}</button>
      <button type="button" class="btn ghost" data-dir="bf">${I18n.t('meaningToWord')}</button></div>` : ''}
    <div class="row end modal-actions" style="margin-top:14px">
      <button type="button" class="btn ghost" data-x>${I18n.t('cancel')}</button>
      ${mode === 'study' ? `<button type="button" class="btn" id="scopeGo">${I18n.t('startStudy')}</button>` : `<span class="muted">${I18n.t('quiz')}</span>`}
    </div>`);
  o.querySelector('[data-x]').onclick = o.close;
  const chosen = () => o.querySelector('input[name="scope"]:checked')?.value || 'all';
  const buildPool = () => {
    const s = chosen();
    if (s === 'unmastered') return un.length ? un : all;
    if (s === 'random') return shuffle(all).slice(0, Math.min(20, all.length));
    return all;
  };
  if (mode === 'study') {
    o.querySelector('#scopeGo').onclick = () => {
      o.close();
      pendingLearn = { mode: 'study', id, pool: buildPool() };
      const target = `#/study/${id}`;
      if (location.hash === target) study(id, pendingLearn.pool);
      else location.hash = target;
    };
  } else {
    o.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => {
      o.close();
      pendingLearn = { mode: 'quiz', id, pool: buildPool(), dir: b.dataset.dir };
      const target = `#/quiz/${id}`;
      if (location.hash === target) quiz(id, pendingLearn.pool, pendingLearn.dir);
      else location.hash = target;
    });
  }
}

const normSearch = s => (s || '').normalize('NFKC').toLowerCase();

function filterCards(cards, keyword) {
  const query = normSearch(keyword).trim();
  if (!query) return cards;
  return cards.filter(c => {
    const view = cardView(c);
    return normSearch(view.term).includes(query) || normSearch(c.back || view.meaningVi).includes(query);
  });
}

function deckDetail(id) {
  const d = deckOf(id); if (!d) return notFound();
  const saved = deckDetailView.get(id) || {};
  let q = saved.q || '', sort = saved.sort === 'newest' ? 'newest' : 'az';
  let filter = ['all', 'mastered', 'unmastered'].includes(saved.filter) ? saved.filter : 'all';
  let page = Math.max(1, Number(saved.page) || 1);
  let pageSize = saved.pageSize === 50 ? 50 : 25;
  const persistDeckView = () => deckDetailView.set(id, { q, sort, filter, page, pageSize });
  const selected = new Set();
  const expanded = new Set();

  const filteredCards = () => {
    let cs = filterCards(cardsOf(id), q);
    if (filter === 'mastered') cs = cs.filter(c => c.isMastered);
    if (filter === 'unmastered') cs = cs.filter(c => !c.isMastered);
    if (sort === 'newest') cs = [...cs].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    else cs = [...cs].sort((a, b) => String(a.front || '').localeCompare(String(b.front || ''), undefined, { sensitivity: 'base' }));
    return cs;
  };

  const cardListState = () => {
    const list = filteredCards();
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    if (page > pages) page = pages;
    const slice = list.slice((page - 1) * pageSize, page * pageSize);
    return { list, pages, slice };
  };

  const cardListHtml = deck => {
    const all = cardsOf(id);
    const showPos = all.some(c => cardView(c).pos);
    const { list, pages, slice } = cardListState();
    const rows = slice.map(c => {
      const open = expanded.has(c.id);
      const hasMore = !!(c.example || c.exampleTranslation || c.notes);
      return `<tr class="card-row${open ? ' open' : ''}" data-card="${c.id}">
        ${deck.isOwner ? `<td class="check-col"><input type="checkbox" data-sel="${c.id}"${selected.has(c.id) ? ' checked' : ''}></td>` : ''}
        <td class="word-col">
          <div class="word-line">
            <b lang="${htmlLangOf(deck)}">${esc(cardView(c).term)}</b>
            ${canSpeakLang(deck) ? `<button type="button" class="icon-btn speak" data-speak-id="${c.id}" lang="${esc(htmlLangOf(deck))}" aria-label="${I18n.t('speakWord')}">🔊</button>` : ''}
            ${hasMore ? `<button type="button" class="linkish row-toggle" data-expand="${c.id}">${open ? I18n.t('collapseRow') : I18n.t('expandRow')}</button>` : ''}
          </div>
          ${open ? `<div class="row-extra">${(cardView(c).example || cardView(c).exampleVi) ? `<p>${cardView(c).example ? `${esc(cardView(c).example)}${canSpeakLang(deck) ? ` <button type="button" class="icon-btn speak" data-speak-example="${c.id}" lang="${esc(htmlLangOf(deck))}" aria-label="${I18n.t('speakExample')}">🔊</button>` : ''}` : ''}${cardView(c).exampleVi ? `${cardView(c).example ? '<br>' : ''}<small>${esc(cardView(c).exampleVi)}</small>` : ''}</p>` : ''}${cardView(c).note ? `<p><i>${esc(cardView(c).note)}</i></p>` : ''}</div>` : ''}
        </td>
        <td class="reading-col" lang="${htmlLangOf(deck)}">${esc(cardView(c).reading)}</td>
        <td class="meaning-col">
          <div class="meaning-with-img">
            ${deck.isOwner && !cardHasImage(c)
              ? `<button type="button" class="add-img-slot" data-add-image="${c.id}">${esc(I18n.t('addImageSlot'))}</button>`
              : (cardHasImage(c) ? `<button type="button" class="card-thumb-btn" data-add-image="${c.id}" aria-label="${esc(I18n.t('pickImage'))}"><img class="card-thumb" alt="" data-card-image="${c.id}" data-image-path="${esc(c.imagePath || '')}" hidden></button>` : '')}
            <div>${esc(cardView(c).meaningVi)}</div>
          </div>
          ${cardView(c).termEn ? `<small class="term-en-inline">${esc(cardView(c).termEn)}</small>` : ''}
        </td>
        ${showPos ? `<td class="pos-col">${posBadge(cardView(c).pos)}</td>` : ''}
        <td class="master-col" data-label="${esc(I18n.t('mastered'))}"><input type="checkbox" data-act="toggle" data-id="${c.id}"${c.isMastered ? ' checked' : ''} aria-label="${I18n.t('mastered')}"></td>
        ${deck.isOwner ? `<td class="acts-col">
          <button type="button" class="icon-btn" data-menu="c-${c.id}" aria-label="${I18n.t('moreActions')}" aria-expanded="false">⋯</button>
          <div class="deck-menu" id="menu-c-${c.id}" hidden>
            <button type="button" data-act="editCard" data-id="${c.id}">${I18n.t('edit')}</button>
            <button type="button" class="danger" data-act="delCard" data-id="${c.id}">${I18n.t('delete')}</button>
          </div>
        </td>` : ''}
      </tr>`;
    }).join('');
    if (!all.length) {
      return deck.isOwner
        ? `<div class="empty"><div class="empty-ico">🃏</div><h2>${I18n.t('noCards')}</h2><p class="muted">${I18n.t('noCardsHint')}</p>
            <div class="acts">
              <button type="button" class="btn" data-act="newCard" data-id="${id}">${I18n.t('addCard')}</button>
              <button type="button" class="btn outline" data-act="importCards" data-id="${id}">${I18n.t('importBulk')}</button>
            </div></div>`
        : `<p class="muted">${I18n.t('sharedEmpty')}</p>`;
    }
    if (!list.length) return `<p class="muted">${I18n.t('noCardMatch')}</p>`;
    return `<div class="tablewrap sticky-head"><table class="cards-table">
            <thead><tr>
              ${deck.isOwner ? `<th class="check-col"><input type="checkbox" id="selAll" title="${esc(I18n.t('selectAll'))}"${slice.length && slice.every(c => selected.has(c.id)) ? ' checked' : ''}></th>` : ''}
              <th>${I18n.t('word')}</th><th>${esc(readingColLabel(deck))}</th><th>${I18n.t('meaning')}</th>${showPos ? `<th>${I18n.t('partOfSpeechCol')}</th>` : ''}<th>${I18n.t('mastered')}</th>${deck.isOwner ? '<th></th>' : ''}
            </tr></thead>
            <tbody>${rows}</tbody>
          </table></div>
          <div class="pager">
            <button type="button" class="btn ghost sm" id="pagePrev"${page <= 1 ? ' disabled' : ''}>←</button>
            <span>${page} / ${pages}</span>
            <button type="button" class="btn ghost sm" id="pageNext"${page >= pages ? ' disabled' : ''}>→</button>
          </div>`;
  };

  const bindCardList = deck => {
    const { slice } = cardListState();
    $('#pagePrev')?.addEventListener('click', () => { page--; persistDeckView(); render(); });
    $('#pageNext')?.addEventListener('click', () => { page++; persistDeckView(); render(); });
    $('#selAll')?.addEventListener('change', e => {
      slice.forEach(c => e.target.checked ? selected.add(c.id) : selected.delete(c.id));
      render();
    });
    V().querySelectorAll('[data-sel]').forEach(box => box.onchange = () => {
      if (box.checked) selected.add(box.dataset.sel); else selected.delete(box.dataset.sel);
      render();
    });
    V().querySelectorAll('[data-expand]').forEach(btn => btn.onclick = () => {
      const cid = btn.dataset.expand;
      if (expanded.has(cid)) expanded.delete(cid); else expanded.add(cid);
      render();
    });
    V().querySelectorAll('[data-speak-id]').forEach(btn => btn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const card = cardById(btn.dataset.speakId);
      if (card) speakStudyWord(card, deck);
    });
    V().querySelectorAll('[data-speak-example]').forEach(btn => btn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const card = cardById(btn.dataset.speakExample);
      if (card) speakStudyExample(card, deck);
    });
    V().querySelectorAll('[data-add-image]').forEach(btn => btn.onclick = async e => {
      e.stopPropagation();
      const card = cardById(btn.dataset.addImage);
      if (!card) return;
      let currentUrl = '';
      if (cardHasImage(card)) {
        try { currentUrl = await CardImages.resolveUrl(card); } catch (_) { currentUrl = ''; }
      }
      const pick = await ImagePicker.open({
        term: cardView(card).term,
        lang: deckLangCode(deck),
        currentUrl,
        allowSkip: true,
        commit: packed => commitCardImage(card, packed)
      });
      if (!pick || pick.action === 'skip') return;
      if (pick.action === 'clear') {
        try {
          await CardImages.saveForCard(card, null);
          D = Store.get();
          const slot = document.querySelector(`[data-add-image="${card.id}"]`);
          if (slot) {
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'add-img-slot';
            add.dataset.addImage = card.id;
            add.textContent = I18n.t('addImageSlot');
            slot.replaceWith(add);
            add.onclick = btn.onclick;
          }
        } catch (ex) { UI.toast(Store.errMsg(ex), 'err'); }
      }
    });
    CardImages.hydrate($('#cardList') || V());
  };

  const renderCardList = keyword => {
    const deck = deckOf(id); if (!deck) return notFound();
    q = keyword;
    page = 1;
    persistDeckView();
    const box = $('#cardList');
    if (!box) return render();
    box.innerHTML = cardListHtml(deck);
    bindCardList(deck);
  };

  const render = () => {
    const deck = deckOf(id); if (!deck) return notFound();
    const all = cardsOf(id);
    const { n, m, pct } = deckProgress(deck);
    const ownerMenu = deck.isOwner
      ? `<div class="deck-head-menu">
          <button type="button" class="btn ghost" data-act="editDeck" data-id="${id}">${I18n.t('edit')}</button>
          <button type="button" class="icon-btn" data-menu="deck-head" aria-label="${I18n.t('moreActions')}" aria-expanded="false">⋯</button>
          <div class="deck-menu" id="menu-deck-head" hidden>
            <button type="button" class="danger" data-act="delDeck" data-id="${id}">${I18n.t('delete')}</button>
          </div>
        </div>`
      : '';
    const toolbar = all.length ? `<div class="card-toolbar">
      <input id="cardQ" type="search" placeholder="${esc(I18n.t('searchCards'))}" value="${esc(q)}">
      <div class="select-wrap"><select id="cardSort">
        <option value="az"${sort === 'az' ? ' selected' : ''}>${I18n.t('sortAZ')}</option>
        <option value="newest"${sort === 'newest' ? ' selected' : ''}>${I18n.t('sortNewest')}</option>
      </select></div>
      <div class="seg" id="cardFilter">
        <button type="button" data-f="all"${filter === 'all' ? ' class="on"' : ''}>${I18n.t('filterAll')}</button>
        <button type="button" data-f="unmastered"${filter === 'unmastered' ? ' class="on"' : ''}>${I18n.t('filterNotMastered')}</button>
        <button type="button" data-f="mastered"${filter === 'mastered' ? ' class="on"' : ''}>${I18n.t('filterMastered')}</button>
      </div>
      <div class="select-wrap page-size"><select id="cardPageSize">
        <option value="25"${pageSize === 25 ? ' selected' : ''}>25</option>
        <option value="50"${pageSize === 50 ? ' selected' : ''}>50</option>
      </select></div>
    </div>` : '';
    const bulk = deck.isOwner && selected.size ? `<div class="bulk-bar" role="status">
      <span>${I18n.t('selectedN', { n: selected.size })}</span>
      <button type="button" class="btn sm" id="bulkMaster">${I18n.t('bulkMaster')}</button>
      <button type="button" class="btn ghost sm" id="bulkUnmaster">${I18n.t('bulkUnmaster')}</button>
      <button type="button" class="btn danger sm" id="bulkDelete">${I18n.t('bulkDelete')}</button>
    </div>` : '';

    persistDeckView();
    V().innerHTML = `${backLinkHtml()}
    <div class="row section-head deck-detail-head">
      <div class="deck-title-block">
        <h1 class="deck-title" id="deckTitle" ${deck.isOwner ? `contenteditable="true" spellcheck="false" title="${esc(I18n.t('renameDeck'))}"` : ''}>${esc(deck.title)}</h1>
        <p class="muted deck-desc">${esc(deck.description) || ''}</p>
        <span class="tags">${visTag(deck)}${ownerTag(deck)}<span class="tag ${lc(deck.languageCode || deck.language)}">${esc(deckLangLabel(deck))}</span></span>
        <div class="deck-meta">
          <span>${I18n.t('masteredSummary', { m, n })}</span>
          <span>· ${I18n.t('created')} ${fmt(deck.createdAt)}</span>
          <span>· ${I18n.t('lastStudied')}: ${deck.lastStudiedAt ? fmt(deck.lastStudiedAt) : I18n.t('neverStudied')}</span>
          ${deck.isOwner ? '' : `<span>${I18n.t('byOther')}</span>`}
        </div>
        <div class="card prog deck-mastery"><div class="row"><span>${I18n.t('learningProgress')}</span><b>${pct}%</b></div><div class="bar"><i style="width:${pct}%"></i></div></div>
      </div>
      <div class="acts deck-primary-acts">
        <button type="button" class="btn" data-act="startStudy" data-id="${id}">${I18n.t('flashcards')}</button>
        <button type="button" class="btn" data-act="startQuiz" data-id="${id}">${I18n.t('quiz')}</button>
        ${ownerMenu}
      </div>
    </div>
    ${deck.isOwner
      ? `<div class="row"><h2>${I18n.t('cards')}</h2><div class="acts"><button class="btn" data-act="newCard" data-id="${id}">${I18n.t('addCard')}</button><button class="btn outline" data-act="importCards" data-id="${id}">${I18n.t('importBulk')}</button></div></div>`
      : `<div class="row"><h2>${I18n.t('cards')}</h2><span class="muted">${I18n.t('readOnlyShared')}</span></div>`}
    ${toolbar}${bulk}
    <div id="cardList">${cardListHtml(deck)}</div>`;

    const titleEl = $('#deckTitle');
    if (titleEl && deck.isOwner) {
      titleEl.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); } };
      titleEl.onblur = async () => {
        const next = titleEl.textContent.trim();
        if (!next || next === deck.title) { titleEl.textContent = deck.title; return; }
        try {
          await withBusy(() => Store.updateDeck(id, { ...deck, title: next }));
          D = Store.get();
          UI.toast(I18n.t('deckUpdated'));
          render();
        } catch (_) { titleEl.textContent = deck.title; }
      };
    }
    const qEl = $('#cardQ');
    if (qEl) {
      let composing = false;
      const run = () => renderCardList(qEl.value);
      qEl.addEventListener('compositionstart', () => { composing = true; });
      qEl.addEventListener('compositionend', () => { composing = false; run(); });
      qEl.addEventListener('input', e => { if (!composing && !e.isComposing) run(); });
    }
    const sortEl = $('#cardSort');
    if (sortEl) sortEl.onchange = () => { sort = sortEl.value; page = 1; persistDeckView(); render(); };
    const ps = $('#cardPageSize');
    if (ps) ps.onchange = () => { pageSize = Number(ps.value) || 25; page = 1; persistDeckView(); render(); };
    $('#cardFilter')?.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; page = 1; persistDeckView(); render(); });
    bindCardList(deck);
    const applyBulk = async (fn) => {
      const ids = [...selected];
      try {
        await withBusy(async () => { for (const cid of ids) await fn(cid); });
        D = Store.get();
        selected.clear();
        render();
      } catch (_) {}
    };
    $('#bulkMaster')?.addEventListener('click', () => applyBulk(cid => Store.upsertProgress(cid, { isMastered: true, lastStudiedAt: Store.now() })));
    $('#bulkUnmaster')?.addEventListener('click', () => applyBulk(cid => Store.upsertProgress(cid, { isMastered: false, lastStudiedAt: Store.now() })));
    $('#bulkDelete')?.addEventListener('click', async () => {
      if (!await UI.confirm(I18n.t('bulkDelete') + ` (${selected.size})`)) return;
      await applyBulk(cid => Store.removeCard(cid));
    });
  };

  render();
}

/* ---------- Flashcards ---------- */
async function study(id, pool) {
  const deck = deckOf(id); if (!deck) return notFound();
  const pending = pendingLearn && pendingLearn.mode === 'study' && pendingLearn.id === id ? pendingLearn : null;
  if (pending) pendingLearn = null;
  let cards = (pool?.length ? pool : pending?.pool)?.length
    ? [...(pool?.length ? pool : pending.pool)]
    : cardsOf(id);
  if (!cards.length) {
    V().innerHTML = `<a href="#/deck/${id}" class="back-link">← ${esc(deck.title)}</a>` +
      (deck.isOwner ? empty('🃏', I18n.t('noCardsStudy'), I18n.t('addSomeFirst'), 'newCard', I18n.t('addCard'), id)
        : empty('🃏', I18n.t('noCardsStudy'), I18n.t('sharedDeckEmpty'), null, ''));
    return;
  }

  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const lang = deckLangCode(deck);
  if (lang === 'ja' && Store.isGuest() && typeof Pitch !== 'undefined') await Pitch.fillCards(cards);
  let i = 0, flipped = false, busy = false;
  let sessYes = 0, sessNo = 0;
  const seen = new Set();
  const sessionGrade = new Map();
  const undoStack = [];
  let sess = null;
  let undoTimer = null;
  let ptr = null;
  let hideImage = false;

  const ensureSess = async () => {
    if (sess) return sess;
    sess = await Store.addHistory({ deckId: id, type: 'flashcard', totalQuestions: 0, correctAnswers: 0, incorrectAnswers: 0, studiedAt: Store.now() });
    return sess;
  };
  const syncHistory = async () => {
    try {
      const s = await ensureSess();
      await Store.updateHistory(s.id, {
        totalQuestions: seen.size,
        correctAnswers: sessYes,
        incorrectAnswers: sessNo,
        studiedAt: Store.now()
      });
    } catch (_) {}
  };

  const swipeEl = () => $('#swipeCard');
  const flipEl = () => $('#fc');
  const setMarkEnabled = on => {
    ['#yes', '#no'].forEach(sel => {
      const b = $(sel);
      if (b) b.disabled = !on;
    });
  };
  const setLabels = (dx = 0) => {
    const yes = $('#swipeYes'), no = $('#swipeNo');
    const el = swipeEl();
    if (!yes || !no) return;
    const t = Math.min(1, Math.abs(dx) / 90);
    if (flipped) {
      yes.textContent = I18n.t('mastered');
      no.textContent = I18n.t('notMastered');
      yes.classList.add('grade'); no.classList.add('grade');
      yes.classList.remove('nav'); no.classList.remove('nav');
      // back: right = mastered, left = not mastered
      if (dx > 8) { yes.style.opacity = String(t); no.style.opacity = '0'; }
      else if (dx < -8) { no.style.opacity = String(t); yes.style.opacity = '0'; }
      else { yes.style.opacity = '0'; no.style.opacity = '0'; }
    } else {
      yes.textContent = `← ${I18n.t('prevShort')}`;
      no.textContent = `${I18n.t('nextShort')} →`;
      yes.classList.add('nav'); no.classList.add('nav');
      yes.classList.remove('grade'); no.classList.remove('grade');
      if (dx > 8) { no.style.opacity = String(t); yes.style.opacity = '0'; }
      else if (dx < -8) { yes.style.opacity = String(t); no.style.opacity = '0'; }
      else { yes.style.opacity = '0'; no.style.opacity = '0'; }
    }
    if (el) {
      el.classList.toggle('swipe-yes', flipped && dx > 8);
      el.classList.toggle('swipe-no', flipped && dx < -8);
    }
  };
  const resetSwipeTransform = (animate) => {
    const el = swipeEl(); if (!el) return;
    el.style.transition = animate && !reduceMotion ? 'transform 180ms ease, opacity 180ms ease' : 'none';
    el.style.transform = '';
    el.style.opacity = '1';
    el.classList.remove('swipe-yes', 'swipe-no');
    setLabels(0);
  };
  const bumpSess = (yes, delta) => {
    if (yes) sessYes = Math.max(0, sessYes + delta);
    else sessNo = Math.max(0, sessNo + delta);
  };

  function showSummary() {
    keyHandler = null;
    V().innerHTML = `<div class="study-shell">
      ${backLinkHtml()}
      <div class="study-summary card">
        <h1>${I18n.t('sessionDone')}</h1>
        <div class="stats">
          <div class="stat g"><b>${sessYes}</b><span>${I18n.t('mastered')}</span></div>
          <div class="stat pink"><b>${sessNo}</b><span>${I18n.t('notMastered')}</span></div>
          <div class="stat c"><b>${cards.length}</b><span>${I18n.t('cards')}</span></div>
        </div>
        <div class="acts center" style="justify-content:center;margin-top:16px">
          <button type="button" class="btn" id="reviewMissed">${I18n.t('reviewMissed')}</button>
          <button type="button" class="btn outline" id="restartAll">${I18n.t('restartAll')}</button>
          <button type="button" class="btn ghost" data-app-back>${I18n.t('backPrev')}</button>
        </div>
      </div>
    </div>`;
    $('#reviewMissed').onclick = () => {
      const missed = cards.filter(c => !c.isMastered);
      study(id, (missed.length ? missed : cards).map(c => cardById(c.id) || c));
    };
    $('#restartAll').onclick = () => study(id, cardsOf(id));
  }

  function renderShell() {
    const c = cards[i];
    const v = cardView(c);
    const touchHint = window.matchMedia('(pointer: coarse)').matches;
    const hintKey = touchHint
      ? (flipped ? 'swipeHintTouchBack' : 'swipeHintTouchFront')
      : (flipped ? 'swipeHintDesktopBack' : 'swipeHintDesktopFront');
    V().innerHTML = `<div class="study-shell${hideImage ? ' hide-study-image' : ''}">
      <div class="study-top">
        ${backLinkHtml()}
        <div class="study-top-acts">
          ${cardHasImage(c) ? `<button type="button" class="btn ghost sm" id="toggleImg">${I18n.t(hideImage ? 'showImage' : 'hideImage')}</button>` : ''}
          <button type="button" class="btn ghost sm" id="shuf">${I18n.t('shuffle')}</button>
        </div>
      </div>
      <div class="study-progress">
        <div class="row">
          <span>${i + 1} / ${cards.length}</span>
          <span class="sess-count"><b class="ok">${sessYes}</b> ✓ · <b class="bad">${sessNo}</b> ✗</span>
        </div>
        <div class="bar"><i style="width:${((i + 1) / cards.length) * 100}%"></i></div>
      </div>
      <div class="swipe" id="swipeCard">
        <div class="swipe-label yes nav" id="swipeYes">← ${I18n.t('prevShort')}</div>
        <div class="swipe-label no nav" id="swipeNo">${I18n.t('nextShort')} →</div>
        <div class="flip${flipped ? ' on' : ''} no-flip-anim" id="fc">
          <div class="face front" lang="${htmlLangOf(lang)}">
            <div class="face-deck">${esc(deck.title)}</div>
            <h2 class="term-ja">${esc(v.term)}</h2>
            ${cardHasImage(c) ? `<img class="face-img" alt="" data-card-image="${c.id}" data-image-path="${esc(c.imagePath || '')}" hidden>` : ''}
            ${speakBtnHtml('speakFront', deck, '', 'speakWord')}
          </div>
          <div class="face back" lang="${htmlLangOf(lang)}">
            ${cardBackHtml(v, lang, canSpeakLang(deck))}
          </div>
        </div>
      </div>
      <p class="study-hint" id="studyHint">${I18n.t(hintKey)}</p>
      <div class="study-controls">
        <div class="mark-pair">
          <button type="button" class="btn danger mark-btn" id="no" ${flipped ? '' : 'disabled'}>${I18n.t('notMastered')} <kbd>N</kbd></button>
          <button type="button" class="btn ok mark-btn" id="yes" ${flipped ? '' : 'disabled'}>${I18n.t('mastered')} <kbd>M</kbd></button>
        </div>
      </div>
      <button type="button" class="btn ghost sm undo-btn" id="undoBtn" ${undoStack.length ? '' : 'hidden'}>${I18n.t('undo')}</button>
    </div>`;
    bindCard();
  }

  function bindCard() {
    const flip = flipEl();
    const swipe = swipeEl();
    const onSpeak = (sel, fn) => $(sel)?.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    });
    onSpeak('#speakFront', () => speakStudyWord(cards[i], deck));
    flip?.querySelector('.face.back')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-speak-example]');
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const sentence = btn.getAttribute('data-speak-example') || '';
      if (typeof Speech !== 'undefined') {
        Speech.stop();
        Speech.speak(sentence, { lang: deck });
      } else speakText(sentence, deck);
    });
    $('#toggleImg')?.addEventListener('click', e => {
      e.stopPropagation();
      hideImage = !hideImage;
      V().querySelector('.study-shell')?.classList.toggle('hide-study-image', hideImage);
      e.currentTarget.textContent = I18n.t(hideImage ? 'showImage' : 'hideImage');
    });
    $('#yes').onclick = () => go({ step: 1, side: 1, grade: true });
    $('#no').onclick = () => go({ step: 1, side: -1, grade: false });
    $('#shuf').onclick = () => {
      if (busy) return;
      cards = shuffle(cards);
      i = 0; flipped = false; sessYes = 0; sessNo = 0; sessionGrade.clear(); undoStack.length = 0;
      UI.toast(I18n.t('cardsShuffled'));
      showCardAt(0, 0, true);
    };
    $('#undoBtn').onclick = () => undoLast();
    CardImages.hydrate(V());

    swipe.addEventListener('pointerdown', onPtrDown);
    swipe.addEventListener('pointermove', onPtrMove);
    swipe.addEventListener('pointerup', onPtrUp);
    swipe.addEventListener('pointercancel', onPtrCancel);
  }

  function endPtrGuards() {
    document.removeEventListener('pointerup', onPtrUp, true);
    document.removeEventListener('pointercancel', onPtrCancel, true);
  }
  function onPtrDown(e) {
    if (busy || e.button) return;
    if (e.target.closest('.speak,button,a')) return;
    const face = e.target.closest('.face');
    ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, axis: '', scrollTop: face ? face.scrollTop : 0, face };
    document.addEventListener('pointerup', onPtrUp, true);
    document.addEventListener('pointercancel', onPtrCancel, true);
    const el = swipeEl();
    if (el) {
      el.style.transition = 'none';
      el.style.opacity = '1';
    }
  }
  function onPtrMove(e) {
    if (!ptr || e.pointerId !== ptr.id || busy) return;
    ptr.dx = e.clientX - ptr.x0;
    ptr.dy = e.clientY - ptr.y0;
    if (Math.abs(ptr.dx) > 8 || Math.abs(ptr.dy) > 8) ptr.moved = true;
    if (!ptr.axis && (Math.abs(ptr.dx) > 8 || Math.abs(ptr.dy) > 8)) {
      ptr.axis = Math.abs(ptr.dy) > Math.abs(ptr.dx) ? 'y' : 'x';
      if (ptr.axis === 'y') {
        resetSwipeTransform(false);
        return;
      }
      try { swipeEl()?.setPointerCapture?.(ptr.id); } catch (_) {}
    }
    if (ptr.axis === 'y') return;
    const el = swipeEl();
    if (!el) return;
    el.style.transform = `translateX(${ptr.dx}px) rotate(${ptr.dx / 20}deg)`;
    setLabels(ptr.dx);
  }
  function finishPtr(e, cancelled) {
    if (!ptr || (e.pointerId != null && e.pointerId !== ptr.id)) return;
    const { dx, dy, moved, x0, y0, id, axis, face, scrollTop } = ptr;
    ptr = null;
    endPtrGuards();
    try { swipeEl()?.releasePointerCapture?.(id); } catch (_) {}
    if (busy || cancelled) {
      resetSwipeTransform(true);
      return;
    }
    const cx = Number.isFinite(e.clientX) ? e.clientX : x0;
    const cy = Number.isFinite(e.clientY) ? e.clientY : y0;
    const dist = Math.hypot(cx - x0, cy - y0);
    const scrolled = face && Math.abs(face.scrollTop - scrollTop) > 2;
    if (axis === 'y' || scrolled) {
      resetSwipeTransform(false);
      return;
    }
    if (!moved && dist < 8) {
      resetSwipeTransform(false);
      toggleFlip();
      return;
    }
    // Count only a mostly-horizontal swipe past 80px; otherwise snap back (no flip).
    const pass = Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy);
    if (!pass) { resetSwipeTransform(true); return; }
    if (flipped) {
      if (dx > 0) go({ step: 1, side: 1, grade: true });
      else go({ step: 1, side: -1, grade: false });
      return;
    }
    if (dx > 0) go({ step: 1, side: 1 });
    else go({ step: -1, side: -1 });
  }
  function onPtrUp(e) { finishPtr(e, false); }
  function onPtrCancel(e) { finishPtr(e, true); }

  function toggleFlip() {
    if (busy) return;
    flipped = !flipped;
    const flip = flipEl();
    flip?.classList.remove('no-flip-anim');
    flip?.classList.toggle('on', flipped);
    setMarkEnabled(flipped);
    setLabels(0);
    const hint = $('#studyHint');
    if (hint) {
      const touchHint = window.matchMedia('(pointer: coarse)').matches;
      hint.textContent = I18n.t(touchHint
        ? (flipped ? 'swipeHintTouchBack' : 'swipeHintTouchFront')
        : (flipped ? 'swipeHintDesktopBack' : 'swipeHintDesktopFront'));
    }
  }

  function flyOut(side, then) {
    const el = swipeEl();
    if (!el || reduceMotion) {
      busy = true;
      then();
      return;
    }
    busy = true;
    const x = side > 0 ? window.innerWidth : -window.innerWidth;
    // Force style flush so transition runs from the current drag position
    void el.offsetWidth;
    el.style.transition = 'transform 280ms ease, opacity 280ms ease';
    el.style.transform = `translateX(${x * 0.9}px) rotate(${side * 18}deg)`;
    el.style.opacity = '0';
    setTimeout(then, 280);
  }

  function showCardAt(n, enterFrom = 0, force = false) {
    if (busy && !force) return;
    if (n < 0 || n >= cards.length) return;
    busy = true;
    i = n;
    flipped = false;
    renderShell();
    const flip = flipEl();
    if (flip) {
      flip.classList.remove('on');
      flip.classList.add('no-flip-anim');
    }
    const el = swipeEl();
    if (el) {
      el.style.transition = 'none';
      el.style.opacity = '0';
      el.style.transform = enterFrom ? `translateX(${enterFrom < 0 ? 48 : -48}px)` : '';
    }
    requestAnimationFrame(() => {
      const el2 = swipeEl();
      if (!el2) { busy = false; return; }
      if (reduceMotion) {
        el2.style.opacity = '1';
        el2.style.transform = '';
        flipEl()?.classList.remove('no-flip-anim');
        busy = false;
      } else {
        el2.style.transition = 'transform 220ms ease, opacity 220ms ease';
        el2.style.opacity = '1';
        el2.style.transform = '';
        setTimeout(() => {
          flipEl()?.classList.remove('no-flip-anim');
          busy = false;
        }, 220);
      }
    });
    touchCard(cards[i]);
    if (typeof Speech !== 'undefined') Speech.stop();
    if (typeof Speech !== 'undefined') Speech.maybeAutoRead(cardView(cards[i]), deck);
  }

  /** step: card delta, side: fly direction (+right/-left), grade: true/false/null */
  async function go({ step = 0, side = 0, grade = null, force = false } = {}) {
    if (busy && !force) {
      resetSwipeTransform(true);
      return;
    }

    if (grade != null) {
      if (!flipped) {
        try { navigator.vibrate?.(30); } catch (_) {}
        UI.toast(I18n.t('flipBeforeMark'), 'err');
        resetSwipeTransform(true);
        return;
      }
      const c = cards[i];
      const prev = !!c.isMastered;
      const had = sessionGrade.has(c.id);
      const prevYes = had ? sessionGrade.get(c.id) : null;
      const flySide = side || (grade ? 1 : -1);
      busy = true;
      try {
        await Store.upsertProgress(c.id, { isMastered: !!grade, lastStudiedAt: Store.now() });
        c.isMastered = !!grade;
        const live = cardById(c.id); if (live) live.isMastered = !!grade;
        if (had) bumpSess(prevYes, -1);
        bumpSess(!!grade, 1);
        sessionGrade.set(c.id, !!grade);
        undoStack.push({ index: i, cardId: c.id, prev, yes: !!grade, had, prevYes });
        await syncHistory();
        showUndoChip();
        const next = i + 1;
        flyOut(flySide, () => {
          busy = false;
          if (next >= cards.length) showSummary();
          else showCardAt(next, -flySide, true);
        });
      } catch (e) {
        busy = false;
        UI.toast(Store.errMsg(e), 'err');
      }
      return;
    }

    // Navigation (no grade)
    if (step < 0 && i <= 0) {
      resetSwipeTransform(true);
      return;
    }
    if (step > 0 && i >= cards.length - 1) {
      const flySide = side || 1;
      flyOut(flySide, () => { busy = false; showSummary(); });
      return;
    }
    const target = i + step;
    // Match swipe: next flies right (+1), previous flies left (-1)
    const flySide = side || (step > 0 ? 1 : -1);
    flyOut(flySide, () => {
      busy = false;
      showCardAt(target, -flySide, true);
    });
  }

  async function touchCard(c) {
    seen.add(c.id);
    try {
      await Store.recordStudy(c.id);
      await Store.upsertProgress(c.id, { isMastered: c.isMastered, lastStudiedAt: Store.now() });
      await syncHistory();
    } catch (e) { UI.toast(Store.errMsg(e), 'err'); }
  }

  function showUndoChip() {
    const btn = $('#undoBtn');
    if (!btn) return;
    btn.hidden = !undoStack.length;
  }

  async function undoLast() {
    if (busy || !undoStack.length) return;
    const u = undoStack.pop();
    busy = true;
    try {
      await Store.upsertProgress(u.cardId, { isMastered: u.prev, lastStudiedAt: Store.now() });
      bumpSess(u.yes, -1);
      if (u.had) {
        bumpSess(u.prevYes, 1);
        sessionGrade.set(u.cardId, u.prevYes);
      } else sessionGrade.delete(u.cardId);
      const c = cards.find(x => x.id === u.cardId);
      if (c) c.isMastered = u.prev;
      const live = cardById(u.cardId); if (live) live.isMastered = u.prev;
      await syncHistory();
      busy = false;
      showCardAt(u.index, 0, true);
      UI.toast(I18n.t('undoDone'));
    } catch (e) {
      busy = false;
      UI.toast(Store.errMsg(e), 'err');
    }
  }

  const leaveStudy = () => {
    keyHandler = null;
    if (typeof Speech !== 'undefined') Speech.stop();
    goAppBack();
  };

  keyHandler = e => {
    if (busy || e.target.closest('input,textarea,select,button,[contenteditable]') || document.querySelector('.overlay')) return;
    if (e.key === 'Escape') { e.preventDefault(); leaveStudy(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); go({ step: 1, side: 1 }); }
    else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      // First card: ← exits to deck (same as “← Backend”)
      if (i <= 0) leaveStudy();
      else go({ step: -1, side: -1 });
    }
    else if (e.key === ' ') { e.preventDefault(); toggleFlip(); }
    else if ((e.key === 'm' || e.key === 'M') && flipped) go({ step: 1, side: 1, grade: true });
    else if ((e.key === 'n' || e.key === 'N') && flipped) go({ step: 1, side: -1, grade: false });
    else if ((e.key === 'z' || e.key === 'Z') && undoStack.length) {
      e.preventDefault();
      undoLast();
    }
  };

  renderShell();
  requestAnimationFrame(() => flipEl()?.classList.remove('no-flip-anim'));
  touchCard(cards[0]);
  if (typeof Speech !== 'undefined') Speech.maybeAutoRead(cardView(cards[0]), deck);
}

/* ---------- Quiz ---------- */
function quiz(id, pool, presetDir) {
  const deck = deckOf(id); if (!deck) return notFound();
  const pending = pendingLearn && pendingLearn.mode === 'quiz' && pendingLearn.id === id ? pendingLearn : null;
  if (pending) pendingLearn = null;
  const cs = (pool?.length ? pool : pending?.pool)?.length
    ? [...(pool?.length ? pool : pending.pool)]
    : cardsOf(id);
  const dir0 = presetDir || pending?.dir;
  const deckHref = `#/deck/${id}`;
  const leaveQuiz = () => {
    keyHandler = null;
    // Same-hash click does not fire hashchange — navigate explicitly
    if (location.hash === deckHref) deckDetail(id);
    else location.hash = deckHref;
  };
  const backHtml = () =>
    `<a href="${deckHref}" class="back-link" data-quiz-back>← ${esc(deck.title)}</a>`;
  const bindBack = () => {
    V().querySelector('[data-quiz-back]')?.addEventListener('click', e => {
      e.preventDefault();
      leaveQuiz();
    });
  };
  const norm = s => s.trim().toLowerCase();
  const uniq = k => new Set(cs.map(c => norm(c[k]))).size;
  if (cs.length < 4 || uniq('front') < 4 || uniq('back') < 4) {
    V().innerHTML = `<div class="quiz-shell">${backHtml()}${empty('❓', I18n.t('notEnoughQuiz'), I18n.t('notEnoughQuizHint', { n: cs.length }),
      deck.isOwner ? 'newCard' : null, I18n.t('addCard'), id)}</div>`;
    bindBack();
    keyHandler = e => {
      if (e.key === 'Escape') { e.preventDefault(); leaveQuiz(); }
    };
    return;
  }
  function run(dir) {
    const qs = shuffle(cs), [q, a] = dir === 'fb' ? ['front', 'back'] : ['back', 'front'];
    let n = 0, ok = 0;
    const show = () => {
      const c = qs[n], correct = c[a];
      const poolOpts = [...new Map(cs.filter(x => norm(x[a]) !== norm(correct)).map(x => [norm(x[a]), x[a]])).values()];
      const opts = shuffle([correct, ...shuffle(poolOpts).slice(0, 3)]);
      V().innerHTML = `<div class="quiz-shell">
        ${backHtml()}
        <div class="quiz-top">
          <div class="row"><h1>${I18n.t('quiz')}</h1><span class="muted">${n + 1} / ${qs.length}</span></div>
          <div class="bar"><i style="width:${((n + 1) / qs.length) * 100}%"></i></div>
        </div>
        <div class="quiz-body">
          <div class="card q"><small class="muted">${dir === 'fb' ? I18n.t('whatMeaning') : I18n.t('whichWord')}</small><h2>${esc(c[q])}</h2></div>
          <div class="opts">${opts.map(o => `<button type="button" class="opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
        </div>
        <div class="quiz-footer">
          <button type="button" class="btn" id="nx" hidden>${n === qs.length - 1 ? I18n.t('seeResults') : I18n.t('next')}</button>
        </div>
      </div>`;
      bindBack();
      V().querySelectorAll('.opt').forEach(b => b.onclick = async () => {
        const good = b.dataset.o === correct; if (good) ok++;
        V().querySelectorAll('.opt').forEach(x => { x.disabled = true; if (x.dataset.o === correct) x.classList.add('good'); });
        if (!good) b.classList.add('bad');
        try { await Store.upsertProgress(c.id, { isMastered: c.isMastered, lastStudiedAt: Store.now() }); } catch (_) {}
        $('#nx').hidden = false; $('#nx').focus();
      });
      $('#nx').onclick = () => { ++n < qs.length ? show() : finish(); };
      keyHandler = e => {
        if (e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('.overlay')) return;
        if (e.key === 'Escape') { e.preventDefault(); leaveQuiz(); }
      };
    };
    const finish = async () => {
      const t = Store.now();
      try {
        await Store.addHistory({ deckId: id, type: 'quiz', totalQuestions: qs.length, correctAnswers: ok, incorrectAnswers: qs.length - ok, studiedAt: t });
      } catch (e) { UI.toast(Store.errMsg(e), 'err'); }
      V().innerHTML = `<div class="quiz-shell quiz-shell-summary">
        ${backHtml()}
        <div class="quiz-body">
          <h1>${I18n.t('results')}</h1>
          <div class="card center"><h2>${Math.round(ok / qs.length * 100)}%</h2><p>${I18n.t('scoreOf')} ${ok} / ${qs.length}</p>
          <div class="stats"><div class="stat good"><b>${ok}</b><span>${I18n.t('correct')}</span></div><div class="stat bad"><b>${qs.length - ok}</b><span>${I18n.t('incorrect')}</span></div></div>
          <div class="acts center" style="justify-content:center;margin-top:16px">
            <button type="button" class="btn" id="re">${I18n.t('retryQuiz')}</button>
            <a class="btn ghost" href="#/stats">${I18n.t('stats')}</a>
          </div></div>
        </div>
      </div>`;
      bindBack();
      $('#re').onclick = () => quiz(id, cs);
      keyHandler = e => {
        if (e.key === 'Escape') { e.preventDefault(); leaveQuiz(); }
      };
    };
    show();
  }
  if (dir0) run(dir0);
  else {
    V().innerHTML = `<div class="quiz-shell">
      ${backHtml()}
      <div class="quiz-body">
        <h1>${esc(I18n.t('quizTitle', { title: deck.title }))}</h1>
        <div class="card"><p>${I18n.t('quizDirection', { n: cs.length })}</p>
          <div class="row"><button type="button" class="btn" data-d="fb">${I18n.t('wordToMeaning')}</button>
          <button type="button" class="btn" data-d="bf">${I18n.t('meaningToWord')}</button></div>
        </div>
      </div>
    </div>`;
    bindBack();
    V().querySelectorAll('[data-d]').forEach(b => b.onclick = () => run(b.dataset.d));
    keyHandler = e => {
      if (e.key === 'Escape') { e.preventDefault(); leaveQuiz(); }
    };
  }
}

/* ---------- Statistics ---------- */
let statsActivityOpen = false;
const ACTIVITY_DAYS = 3;

function localDateKey(value) {
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function flashcardDays(history) {
  const days = new Map();
  const ordered = [...history].sort((a, b) => String(b.studiedAt || '').localeCompare(String(a.studiedAt || '')));
  for (const h of ordered) {
    if (h.type !== 'flashcard') continue;
    const count = Number(h.totalQuestions) || 0;
    if (count <= 0) continue;
    const key = localDateKey(h.studiedAt);
    if (!key) continue;
    if (!days.has(key)) days.set(key, new Map());
    const deckMap = days.get(key);
    deckMap.set(h.deckId, (deckMap.get(h.deckId) || 0) + count);
  }
  return [...days.keys()].sort((a, b) => b.localeCompare(a)).map(key => ({
    key,
    decks: [...days.get(key).entries()].map(([deckId, count]) => ({ deckId, count }))
  }));
}

function activityDateLabel(key) {
  const today = localDateKey(new Date());
  const prev = new Date();
  prev.setHours(12, 0, 0, 0);
  prev.setDate(prev.getDate() - 1);
  if (key === today) return I18n.t('today');
  if (key === localDateKey(prev)) return I18n.t('yesterday');
  const parts = key.split('-');
  return `${parts[2]}/${parts[1]}`;
}

function recentActivityHtml() {
  const days = flashcardDays(D.history);
  if (!days.length) return `<p class="muted">${I18n.t('noActivity')}</p>`;
  const shown = statsActivityOpen ? days : days.slice(0, ACTIVITY_DAYS);
  const rows = shown.map(day => {
    const tags = day.decks.map(({ deckId, count }) => {
      const deck = deckOf(deckId);
      const name = deck ? deck.title : '(deleted)';
      const text = I18n.t('activityDeckCards', { name, n: count });
      return deck
        ? `<a class="tag" href="#/deck/${esc(deckId)}">${esc(text)}</a>`
        : `<span class="tag b">${esc(text)}</span>`;
    }).join('');
    return `<div class="activity-day"><span class="activity-date">${esc(activityDateLabel(day.key))}</span><div class="tags activity-decks">${tags}</div></div>`;
  }).join('');
  const more = days.length > ACTIVITY_DAYS
    ? `<button type="button" class="btn ghost activity-more" id="activityMore">${esc(I18n.t(statsActivityOpen ? 'activityCollapse' : 'activityMore'))}</button>`
    : '';
  return `<div class="card activity-card">${rows}${more}</div>`;
}

function stats() {
  const total = D.cards.length, m = D.cards.filter(c => c.isMastered).length, studied = D.cards.filter(c => c.lastStudiedAt).length;
  const rate = total ? Math.round(m / total * 100) : 0, title = id => deckOf(id)?.title || '(deleted)';
  const hist = [...D.history].sort((a, b) => b.studiedAt.localeCompare(a.studiedAt));
  const quizzes = hist.filter(h => h.type !== 'flashcard');
  V().innerHTML = `<div class="welcome"><div><h1>${I18n.t('learningStats')}</h1><p class="muted">${I18n.t('statsHint')}</p></div></div>
  <div class="stats">${stat(studied, I18n.t('wordsStudied'), 'c', 'Aa')}${stat(m, I18n.t('mastered'), 'g', '✔')}${stat(rate + '%', I18n.t('completion'), 'p', '%')}${stat(quizzes.length, I18n.t('quizzesTaken'), 'y', '?')}</div>
  <div class="card prog"><div class="row"><span>${I18n.t('overallMastery')}</span><b>${rate}%</b></div><div class="bar"><i style="width:${rate}%"></i></div></div>
  <h2>${I18n.t('quizHistory')}</h2>${quizzes.length ? `<div class="tablewrap"><table><tr><th>${I18n.t('date')}</th><th>${I18n.t('deck')}</th><th>${I18n.t('correct')}</th><th>${I18n.t('incorrect')}</th><th>${I18n.t('score')}</th></tr>${quizzes.slice(0, 20).map(h => `<tr><td>${fmtT(h.studiedAt)}</td><td>${esc(title(h.deckId))}</td><td>${h.correctAnswers}</td><td>${h.incorrectAnswers}</td><td>${h.totalQuestions ? Math.round(h.correctAnswers / h.totalQuestions * 100) : 0}%</td></tr>`).join('')}</table></div>` : `<p class="muted">${I18n.t('noQuizzes')}</p>`}
  <h2>${I18n.t('recentActivity')}</h2>${recentActivityHtml()}`;
  const more = $('#activityMore');
  if (more) more.onclick = () => { statsActivityOpen = !statsActivityOpen; stats(); };
}

/* ---------- Actions ---------- */
const cardById = id => D.cards.find(c => c.id === id);

function bindLangCombobox(root, initial = { languageCode: 'en', languageLabel: '' }) {
  const search = root.querySelector('[data-lang-search]');
  const list = root.querySelector('[data-lang-list]');
  const codeIn = root.querySelector('[name="languageCode"]');
  const labelIn = root.querySelector('[name="languageLabel"]');
  let code = Lang.normalizeCode(initial.languageCode || 'en');
  let label = code === 'und' ? String(initial.languageLabel || '').trim() : '';
  const setDisplay = () => {
    codeIn.value = code;
    labelIn.value = label;
    search.value = Lang.displayName(code, label);
  };
  setDisplay();

  const renderList = (q) => {
    const items = Lang.search(q, 10);
    const custom = String(q || '').trim();
    const showCustom = custom && !items.some(i => i.name.toLowerCase() === custom.toLowerCase() || i.code === custom.toLowerCase());
    list.innerHTML = items.map(i =>
      `<li role="option" data-code="${esc(i.code)}" data-label=""><b>${esc(i.name)}</b> <small class="muted">${esc(i.code)}</small>${i.native && i.native !== i.name ? ` <small class="muted">· ${esc(i.native)}</small>` : ''}</li>`
    ).join('') + (showCustom
      ? `<li role="option" data-code="und" data-label="${esc(custom)}" class="lang-custom">${esc(I18n.t('langUseOther', { text: custom }))}</li>`
      : '');
    list.hidden = !list.innerHTML;
    search.setAttribute('aria-expanded', list.hidden ? 'false' : 'true');
  };

  const pick = (c, lab = '') => {
    code = Lang.normalizeCode(c);
    label = code === 'und' ? String(lab || '').trim() : '';
    setDisplay();
    list.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    root.dispatchEvent(new CustomEvent('langchange', { detail: { languageCode: code, languageLabel: label } }));
  };

  search.addEventListener('focus', () => renderList(search.value.trim() === Lang.displayName(code, label) ? '' : search.value));
  search.addEventListener('input', () => renderList(search.value));
  search.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list.querySelector('li')?.focus?.();
      const first = list.querySelector('li');
      if (first) first.classList.add('on');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const first = list.querySelector('li');
      if (first) pick(first.dataset.code, first.dataset.label || '');
      else if (search.value.trim()) pick('und', search.value.trim());
    } else if (e.key === 'Escape') {
      list.hidden = true;
      setDisplay();
    }
  });
  list.addEventListener('mousedown', e => {
    const li = e.target.closest('li[data-code]');
    if (!li) return;
    e.preventDefault();
    pick(li.dataset.code, li.dataset.label || '');
  });
  search.addEventListener('blur', () => {
    setTimeout(() => {
      if (!list.contains(document.activeElement)) {
        list.hidden = true;
        // If user typed free text without picking, treat as custom
        const typed = search.value.trim();
        if (typed && typed !== Lang.displayName(code, label)) {
          const hit = Lang.search(typed, 1)[0];
          if (hit && (hit.name.toLowerCase() === typed.toLowerCase() || hit.code === typed.toLowerCase())) {
            pick(hit.code);
          } else {
            pick('und', typed);
          }
        } else setDisplay();
      }
    }, 120);
  });

  return {
    get: () => ({ languageCode: code, languageLabel: label }),
    set: (next) => { code = Lang.normalizeCode(next.languageCode); label = code === 'und' ? String(next.languageLabel || '').trim() : ''; setDisplay(); }
  };
}

async function openDeckEditor(deckId = null) {
  const editing = !!deckId;
  const existing = editing ? deckOf(deckId) : null;
  if (editing && !existing?.isOwner) return UI.toast(I18n.t('onlyOwnerEditDeck'), 'err');
  const guest = Store.isGuest();
  const defaults = Lang.getDefaults();
  // Prefer language of most recently created owned deck
  const recentOwned = [...D.decks].filter(d => d.isOwner).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
  const initCode = editing
    ? (existing.languageCode || existing.language || 'en')
    : (recentOwned?.languageCode || recentOwned?.language || defaults.languageCode || 'en');
  const initLabel = editing
    ? (existing.languageLabel || '')
    : (recentOwned && (recentOwned.languageCode || recentOwned.language) === 'und' ? (recentOwned.languageLabel || '') : (defaults.languageLabel || ''));
  const initVis = editing ? (existing.visibility || 'private') : (defaults.visibility || 'private');
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const modKey = mac ? '⌘' : 'Ctrl';
  const cardCount = editing ? cardsOf(deckId).length : 0;

  const o = UI.modal(`
    <div class="modal-head"><h2>${esc(editing ? I18n.t('editDeckTitle') : I18n.t('newDeckTitle'))}</h2></div>
    <div class="modal-body">
      <form id="deckForm" novalidate>
        <label>${esc(I18n.t('deckName'))} *
          <input name="title" maxlength="60" autocomplete="off" aria-required="true" value="${esc(existing?.title || '')}">
          <span class="field-err" data-for="title" hidden></span>
          <small class="muted char-count"><span id="titleCount">0</span>/60</small>
        </label>
        <label>${esc(I18n.t('vocabLanguage'))} *
          <small class="muted label-hint">${esc(I18n.t('vocabLanguageHint'))}</small>
          <div class="lang-combo" id="langCombo">
            <input type="search" data-lang-search autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-required="true">
            <input type="hidden" name="languageCode" value="${esc(initCode)}">
            <input type="hidden" name="languageLabel" value="${esc(initLabel)}">
            <ul class="lang-list" data-lang-list role="listbox" hidden></ul>
          </div>
          <span class="field-err" data-for="language" hidden></span>
          <p class="warn-inline" id="langChangeWarn" hidden>${esc(I18n.t('langChangeWarn'))}</p>
        </label>
        <label class="${guest ? 'is-disabled-field' : ''}">${esc(I18n.t('visibility'))} *
          <div class="select-wrap field-select">
            <select name="visibility" class="field-select-ctl" ${guest ? 'disabled' : ''}>
              <option value="private"${initVis !== 'public' ? ' selected' : ''}>${esc(I18n.t('visPrivate'))}</option>
              <option value="public"${initVis === 'public' ? ' selected' : ''}>${esc(I18n.t('visPublic'))}</option>
            </select>
          </div>
          <small class="muted" id="visHint"></small>
          ${guest ? `<small class="muted">${esc(I18n.t('signInToShare'))}</small>` : ''}
        </label>
        <label>${esc(I18n.t('description'))} <span class="muted">(${esc(I18n.t('optional'))})</span>
          <textarea name="description" rows="3" class="no-resize">${esc(existing?.description || '')}</textarea>
        </label>
      </form>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn ghost cancel-strong" id="deckCancel">${esc(I18n.t('cancel'))} <kbd>Esc</kbd></button>
      <div class="footer-actions">
        <button type="button" class="btn" id="deckSave" aria-disabled="true">${esc(I18n.t('saveBtn'))} <kbd>${modKey}+↵</kbd></button>
      </div>
    </div>`, { sheet: true, sticky: true });

  const form = o.querySelector('#deckForm');
  const titleIn = form.querySelector('[name="title"]');
  const visSel = form.querySelector('[name="visibility"]');
  const visHint = o.querySelector('#visHint');
  const saveBtn = o.querySelector('#deckSave');
  const titleCount = o.querySelector('#titleCount');
  const langWarn = o.querySelector('#langChangeWarn');
  const langCombo = bindLangCombobox(o.querySelector('#langCombo'), { languageCode: initCode, languageLabel: initLabel });
  const baselineLang = { languageCode: Lang.normalizeCode(initCode), languageLabel: initLabel };
  let closing = false;

  const updateVisHint = () => {
    if (guest) {
      visHint.textContent = I18n.t('signInToShare');
      return;
    }
    visHint.textContent = visSel.value === 'public' ? I18n.t('visHintPublic') : I18n.t('visHintPrivate');
  };
  const setTitleErr = msg => {
    const err = form.querySelector('.field-err[data-for="title"]');
    titleIn.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) { err.textContent = msg || ''; err.hidden = !msg; }
  };
  const dupTitle = (title) => {
    const t = title.trim().toLowerCase();
    if (!t) return null;
    return D.decks.find(d => d.isOwner && d.title.trim().toLowerCase() === t && (!editing || d.id !== deckId)) || null;
  };
  const updateSave = () => {
    const ok = !!titleIn.value.trim();
    saveBtn.classList.toggle('is-disabled', !ok);
    saveBtn.setAttribute('aria-disabled', ok ? 'false' : 'true');
    titleCount.textContent = String(titleIn.value.length);
    const lang = langCombo.get();
    const changed = editing && cardCount > 0 && (
      lang.languageCode !== baselineLang.languageCode ||
      (lang.languageCode === 'und' && lang.languageLabel !== baselineLang.languageLabel)
    );
    langWarn.hidden = !changed;
  };

  titleIn.addEventListener('input', () => {
    if (titleIn.value.length > 60) titleIn.value = titleIn.value.slice(0, 60);
    updateSave();
    const dup = dupTitle(titleIn.value);
    setTitleErr(dup ? I18n.t('dupDeckName') : '');
  });
  visSel.addEventListener('change', updateVisHint);
  o.querySelector('#langCombo').addEventListener('langchange', updateSave);

  async function tryClose() {
    if (closing) return;
    closing = true;
    document.removeEventListener('keydown', onKey, true);
    o.close();
  }

  async function doSave() {
    const title = titleIn.value.trim();
    setTitleErr('');
    if (!title) {
      setTitleErr(I18n.t('fieldRequired', { label: I18n.t('deckName') }));
      updateSave();
      return;
    }
    if (title.length > 60) {
      setTitleErr(I18n.t('deckNameMax'));
      return;
    }
    const dup = dupTitle(title);
    if (dup) {
      setTitleErr(I18n.t('dupDeckName'));
      return;
    }
    const lang = langCombo.get();
    if (editing && cardCount > 0) {
      const changed = lang.languageCode !== baselineLang.languageCode ||
        (lang.languageCode === 'und' && lang.languageLabel !== baselineLang.languageLabel);
      if (changed && !await UI.confirm(I18n.t('langChangeConfirm'), I18n.t('saveBtn'))) return;
    }
    const payload = {
      title,
      description: String(form.querySelector('[name="description"]').value || '').trim(),
      languageCode: lang.languageCode,
      languageLabel: lang.languageLabel,
      language: lang.languageCode,
      visibility: guest ? 'private' : visSel.value
    };
    saveBtn.classList.add('is-disabled');
    try {
      let deck;
      if (editing) {
        deck = await Store.updateDeck(deckId, payload);
        D = Store.get();
        Lang.setDefaults({ languageCode: payload.languageCode, languageLabel: payload.languageLabel, visibility: payload.visibility });
        UI.toast(I18n.t('deckUpdated'));
        await tryClose();
        route();
      } else {
        deck = await Store.createDeck(payload);
        D = Store.get();
        Lang.setDefaults({ languageCode: payload.languageCode, languageLabel: payload.languageLabel, visibility: payload.visibility });
        UI.toast(payload.visibility === 'public' ? I18n.t('deckCreatedPublic') : I18n.t('deckCreated'));
        await tryClose();
        location.hash = `#/deck/${deck.id}`;
      }
    } catch (ex) {
      UI.toast(Store.errMsg(ex), 'err');
      updateSave();
    }
  }

  o.querySelector('#deckCancel').onclick = () => tryClose();
  saveBtn.onclick = () => doSave();
  o.onclick = e => { if (e.target === o) tryClose(); };
  updateVisHint();
  updateSave();

  function onKey(e) {
    if (!document.body.contains(o)) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); tryClose(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doSave(); }
  }
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => titleIn.focus(), 30);
}

const POS_PRESETS = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'];
const DRAFT_KEY = deckId => `myVocabulary.cardDraft.${deckId}`;

function normalizePosValue(raw) {
  const k = String(raw || '').trim().toLowerCase();
  if (!k) return { select: '', custom: '' };
  const map = {
    noun: 'noun', n: 'noun',
    verb: 'verb', v: 'verb',
    adjective: 'adjective', adj: 'adjective', a: 'adjective',
    adverb: 'adverb', adv: 'adverb',
    phrase: 'phrase', phr: 'phrase',
    other: 'other'
  };
  if (map[k]) return { select: map[k], custom: '' };
  return { select: 'other', custom: String(raw).trim() };
}

function readingLabelFor(langCode) {
  return I18n.t(Lang.readingLabelKey(langCode));
}

function cleanSuggestion(s) {
  return String(s || '')
    .trim()
    .replace(/^["'“”«»]+|["'“”«»]+$/g, '')
    .replace(/(?:\.{2,}|\u2026)+$/g, '')
    .trim();
}

async function openCardEditor(deckId, cardId = null, seed = {}) {
  const deck = deckOf(deckId);
  if (!deck?.isOwner) return UI.toast(I18n.t(cardId ? 'onlyOwnerEditCards' : 'onlyOwnerAddCards'), 'err');
  const editing = !!cardId;
  const existing = editing ? cardById(cardId) : null;
  if (editing && !existing) return;
  const lang = deckLangCode(deck);
  const htmlLang = Lang.htmlLang(lang) || lang;
  const showTermEn = lang !== 'vi';
  const dictMode = Lang.dictMode(lang);
  const canSpeak = canSpeakLang(lang);
  const initial = editing ? cardView(existing) : {
    term: '', reading: '', meaningVi: '', termEn: '', pos: '', example: '', exampleVi: '', note: '', pitchAccent: null,
    ...seed
  };
  if (!editing) {
    try {
      const raw = localStorage.getItem(DRAFT_KEY(deckId));
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && typeof draft === 'object' && (draft.term || draft.meaningVi || draft.reading)) {
          Object.assign(initial, draft);
        }
      }
    } catch (_) {}
  }
  const loadedSenses = Array.isArray(initial.senses) && initial.senses.length ? initial.senses : cardSenses(initial);
  if (loadedSenses.length) {
    initial.pos = loadedSenses[0].pos || initial.pos || '';
    initial.meaningVi = loadedSenses[0].meaning || initial.meaningVi || '';
    initial.example = loadedSenses[0].example || '';
    initial.exampleReading = loadedSenses[0].exampleReading || '';
    initial.exampleVi = loadedSenses[0].exampleVi || '';
    initial.senses = loadedSenses;
  }
  const posInit = normalizePosValue(initial.pos);
  const hasDetails = !!(initial.example || initial.exampleVi || initial.exampleReading || initial.note || (initial.senses || []).some(s => s.example || s.exampleVi || s.exampleReading));
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const modKey = mac ? '⌘' : 'Ctrl';
  const deckTitle = deck.title || '';
  const deckLangName = deckLangLabel(deck);
  const modalTitle = editing
    ? `${I18n.t('editCardTitle')} · ${deckTitle} · ${deckLangName}`
    : `${I18n.t('addCardTitle')} · ${deckTitle} · ${deckLangName}`;

  const suggestBadge = () => `<span class="suggest-badge" hidden>${esc(I18n.t('suggestion'))}</span>`;

  const o = UI.modal(`
    <div class="modal-head"><h2>${esc(modalTitle)}</h2></div>
    <div class="modal-body card-editor">
      <div class="card-editor-main">
        <form id="cardForm" novalidate>
          <div class="field-row term-row" data-field="term">
            <label class="grow">${esc(I18n.t('fieldTerm'))} *
              <input name="term" lang="${htmlLang}" autocomplete="off" aria-required="true" value="${esc(initial.term)}">
              <span class="field-err" data-for="term" hidden></span>
            </label>
            <div class="term-actions">
              <button type="button" class="btn outline sm autofill-btn" id="autoFill" title="${esc(I18n.t('autoFillHintHotkey'))}">✨ ${esc(I18n.t('autoFill'))}</button>
              <button type="button" class="btn ghost sm" id="clearSuggest" hidden>${esc(I18n.t('clearSuggestions'))}</button>
            </div>
          </div>
          <p class="warn-inline" id="termChangedHint" hidden>${esc(I18n.t('termChangedHint'))}</p>
          <div id="dictLinks">${dictLookupHtml(initial.term, lang)}</div>

          <label class="reading-field" data-field="reading">${esc(readingLabelFor(lang))}
            ${suggestBadge()}
            <div class="input-with-btn">
              <input name="reading" lang="${htmlLang}" autocomplete="off" value="${esc(initial.reading)}">
              ${canSpeak ? `<button type="button" class="icon-btn speak speak-strong" id="speakReading" lang="${esc(htmlLang)}" title="${esc(I18n.t('speakTry'))}" aria-label="${esc(I18n.t('speakTry'))}">🔊</button>` : ''}
            </div>
          </label>
          ${lang === 'ja' ? `<label data-field="pitchAccent">${esc(I18n.t('pitchAccent'))}
            <input name="pitchAccent" inputmode="numeric" autocomplete="off" placeholder="0, 2" value="${esc(typeof Pitch !== 'undefined' ? Pitch.format(initial.pitchAccent) : '')}">
            <small class="muted">${esc(I18n.t('pitchAccentHint'))}</small>
          </label>` : ''}

          <div class="card-image-field" data-field="image">
            <div class="row">
              <span class="muted">${esc(I18n.t('cardImageOptional'))}</span>
              <button type="button" class="btn outline sm" id="pickCardImage">${esc(I18n.t('pickImage'))}</button>
              <button type="button" class="btn ghost sm" id="clearCardImage" hidden>${esc(I18n.t('imageRemove'))}</button>
            </div>
            <img class="card-image-preview" id="cardImagePreview" alt="" hidden>
          </div>

          <label data-field="meaningVi">${esc(I18n.t('fieldMeaningVi'))} *
            ${suggestBadge()}
            <input name="meaningVi" lang="vi" autocomplete="off" aria-required="true" value="${esc(initial.meaningVi)}">
            <span class="field-err" data-for="meaningVi" hidden></span>
          </label>
          <button type="button" class="btn ghost sm" id="delFirstSense" hidden>${esc(I18n.t('removeSense'))}</button>

          <div class="field-grid-2">
            ${showTermEn ? `<label data-field="termEn">${esc(I18n.t('fieldTermEnOptional'))}
              ${suggestBadge()}
              <input name="termEn" lang="en" autocomplete="off" value="${esc(initial.termEn)}">
            </label>` : `<input type="hidden" name="termEn" value="${esc(initial.termEn)}">`}
            <label data-field="pos">${esc(I18n.t('fieldPos'))}
              ${suggestBadge()}
              <select name="posSelect">
                <option value="">—</option>
                ${POS_PRESETS.map(p => `<option value="${p}"${posInit.select === p ? ' selected' : ''}>${esc(I18n.t('posOpt_' + p))}</option>`).join('')}
              </select>
            </label>
          </div>
          <label class="pos-custom" data-field="posCustom" ${posInit.select === 'other' ? '' : 'hidden'}>${esc(I18n.t('posOpt_other'))}
            <input name="posCustom" value="${esc(posInit.custom)}" autocomplete="off">
          </label>

          <div class="dup-warn" id="dupWarn" hidden>
            <p>${esc(I18n.t('dupTermWarn'))}</p>
            <div class="row">
              <button type="button" class="btn outline sm" id="openDup">${esc(I18n.t('openExisting'))}</button>
              <button type="button" class="btn ghost sm" id="keepDup">${esc(I18n.t('addAnyway'))}</button>
            </div>
          </div>
          <button type="button" class="details-toggle" id="detailsToggle" aria-expanded="${hasDetails ? 'true' : 'false'}">
            ${esc(I18n.t('moreDetails'))} <span class="chev">${hasDetails ? '▴' : '▾'}</span>
          </button>
          <div class="details-panel" id="detailsPanel" ${hasDetails ? '' : 'hidden'}>
            <div class="row" style="margin-top:8px">
              <button type="button" class="btn outline sm" id="suggestExample">${esc(I18n.t('suggestExample'))}</button>
            </div>
            <label data-field="example">${esc(I18n.t('example'))}
              ${suggestBadge()}
              <div class="input-with-btn">
                <textarea name="example" rows="2" lang="${htmlLang}" placeholder="${esc(I18n.t('examplePh'))}">${esc(initial.example)}</textarea>
                ${canSpeak ? `<button type="button" class="icon-btn speak speak-strong" id="speakExampleForm" lang="${esc(htmlLang)}" title="${esc(I18n.t('speakExample'))}" aria-label="${esc(I18n.t('speakExample'))}">🔊</button>` : ''}
              </div>
            </label>
            <label data-field="exampleReading">${esc(I18n.t('exampleReading'))}
              <input name="exampleReading" lang="${htmlLang}" autocomplete="off" value="${esc(initial.exampleReading || '')}">
            </label>
            <label data-field="exampleVi">${esc(I18n.t('fieldExampleVi'))}
              ${suggestBadge()}
              <textarea name="exampleVi" rows="2" lang="vi" placeholder="${esc(I18n.t('exampleViPh'))}">${esc(initial.exampleVi)}</textarea>
            </label>
            <p class="ex-credit-form muted" id="exampleCredit" ${initial.exampleSource ? '' : 'hidden'}></p>
            <input type="hidden" name="exampleSource" value="${esc(initial.exampleSource || '')}">
            <input type="hidden" name="exampleSourceId" value="${esc(initial.exampleSourceId || '')}">
            <input type="hidden" name="exampleSourceUrl" value="${esc(initial.exampleSourceUrl || '')}">
            <input type="hidden" name="exampleLicense" value="${esc(initial.exampleLicense || '')}">
            <input type="hidden" name="exampleOwner" value="${esc(initial.exampleOwner || '')}">
            <input type="hidden" name="exampleTranslationAi" value="${initial.exampleTranslationAi ? '1' : ''}">
            <input type="hidden" name="exampleSourceText" value="${esc(initial.example || '')}">
            <input type="hidden" name="exampleViSourceText" value="${esc(initial.exampleVi || '')}">
            <label data-field="note">${esc(I18n.t('notes'))}
              <textarea name="note" rows="2">${esc(initial.note)}</textarea>
            </label>
          </div>
          <div id="extraSenses"></div>
          <button type="button" class="btn outline sm" id="addSense">${esc(I18n.t('addSense'))}</button>
        </form>
      </div>
      <div class="card-editor-preview">
        <div class="preview-tabs" role="tablist">
          <button type="button" class="on" data-ptab="form">${esc(I18n.t('formTab'))}</button>
          <button type="button" data-ptab="preview">${esc(I18n.t('previewTab'))}</button>
        </div>
        <div class="preview-pane sticky-preview" id="previewPane">
          <div class="preview-face-toggle" role="tablist">
            <button type="button" class="on" data-face="front">${esc(I18n.t('previewFront'))}</button>
            <button type="button" data-face="back">${esc(I18n.t('previewBack'))}</button>
          </div>
          <div class="mini-flash" id="miniFlash">
            <div class="mini-face front on" lang="${htmlLang}">
              <small>${esc(I18n.t('termLabel'))}</small>
              <strong id="pvTerm">—</strong>
              <img id="pvImage" class="face-img" alt="" hidden>
              <span id="pvReading" class="muted"></span>
            </div>
            <div class="mini-face back" lang="${htmlLang}">
              <small>${esc(I18n.t('meaningLabel'))}</small>
              <strong id="pvMeaning" lang="vi">—</strong>
              <span id="pvTermEn" class="term-en"></span>
              <span id="pvPos"></span>
              <p id="pvExample" class="ex muted"></p>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button type="button" class="btn link cancel-soft" id="cardCancel">${esc(I18n.t('cancel'))} <kbd>Esc</kbd></button>
      <div class="footer-actions">
        ${editing ? '' : `<button type="button" class="btn outline" id="cardSaveAdd" aria-disabled="true">${esc(I18n.t('saveAndAdd'))}</button>`}
        <button type="button" class="btn" id="cardSave" aria-disabled="true">${esc(I18n.t('saveBtn'))} <kbd class="kbd-loud">${modKey}+↵</kbd></button>
      </div>
    </div>`, { sheet: true, wide: true, sticky: true });

  const modalEl = o.querySelector('.modal');
  const form = o.querySelector('#cardForm');
  const termIn = form.querySelector('[name="term"]');
  const meaningIn = form.querySelector('[name="meaningVi"]');
  const readingIn = form.querySelector('[name="reading"]');
  const termEnIn = form.querySelector('[name="termEn"]');
  const posSelect = form.querySelector('[name="posSelect"]');
  const posCustomWrap = form.querySelector('.pos-custom');
  const posCustom = form.querySelector('[name="posCustom"]');
  const exampleIn = form.querySelector('[name="example"]');
  const exampleViIn = form.querySelector('[name="exampleVi"]');
  const exampleReadingIn = form.querySelector('[name="exampleReading"]');
  const noteIn = form.querySelector('[name="note"]');
  const saveBtn = o.querySelector('#cardSave');
  const saveAddBtn = o.querySelector('#cardSaveAdd');
  const autoBtn = o.querySelector('#autoFill');
  const clearSuggestBtn = o.querySelector('#clearSuggest');
  const termChangedHint = o.querySelector('#termChangedHint');
  const dupWarn = o.querySelector('#dupWarn');

  const autoFilled = new Set();
  let lastTermForFill = String(initial.term || '').trim();
  let undoBundle = null;
  let programmatic = false;
  let dupCard = null;
  let dupIgnored = false;
  let closing = false;
  let baseline = '';
  let previewFace = 'front';
  let pendingPacked = null;
  let pendingImageAction = ''; // '' | 'set' | 'clear'
  let pendingImageKey = existing && cardHasImage(existing) ? 'keep' : '';
  let pendingPreviewUrl = '';

  const FIELD_CTRL = {
    meaningVi: () => meaningIn,
    reading: () => readingIn,
    termEn: () => termEnIn,
    pos: () => posSelect,
    example: () => exampleIn,
    exampleVi: () => exampleViIn,
    exampleReading: () => exampleReadingIn
  };

  const fieldsOrder = () => [...form.querySelectorAll('input:not([type=hidden]), textarea, select')]
    .filter(el => el.offsetParent !== null || el === termIn || el === meaningIn);

  function extraSenseHtml(sense = {}) {
    return `<div class="sense-edit" data-extra-sense>
      <div class="sense-edit-head"><b>${esc(I18n.t('senseLabel'))}</b><button type="button" class="btn ghost sm" data-del-sense>${esc(I18n.t('removeSense'))}</button></div>
      <label>${esc(I18n.t('fieldPos'))}<input data-sense-pos value="${esc(sense.pos || '')}"></label>
      <label>${esc(I18n.t('fieldMeaningVi'))} *<input data-sense-meaning lang="vi" value="${esc(sense.meaning || '')}"></label>
      <label>${esc(I18n.t('example'))}<textarea data-sense-example rows="2" lang="${htmlLang}">${esc(sense.example || '')}</textarea></label>
      <label>${esc(I18n.t('exampleReading'))}<input data-sense-reading lang="${htmlLang}" value="${esc(sense.exampleReading || '')}"></label>
      <label>${esc(I18n.t('fieldExampleVi'))}<textarea data-sense-vi rows="2" lang="vi">${esc(sense.exampleVi || '')}</textarea></label>
    </div>`;
  }
  function readExtraSenses() {
    return [...form.querySelectorAll('[data-extra-sense]')].map(box => ({
      pos: String(box.querySelector('[data-sense-pos]')?.value || '').trim(),
      meaning: String(box.querySelector('[data-sense-meaning]')?.value || '').trim(),
      example: String(box.querySelector('[data-sense-example]')?.value || '').trim(),
      exampleReading: String(box.querySelector('[data-sense-reading]')?.value || '').trim(),
      exampleVi: String(box.querySelector('[data-sense-vi]')?.value || '').trim()
    }));
  }
  function readVals() {
    const posSel = posSelect.value;
    const pos = posSel === 'other' ? String(posCustom.value || '').trim()
      : posSel === '' ? '' : posSel;
    const senses = [{
      pos,
      meaning: String(meaningIn.value || '').trim(),
      example: String(exampleIn.value || '').trim(),
      exampleReading: String(exampleReadingIn?.value || '').trim(),
      exampleVi: String(exampleViIn.value || '').trim()
    }, ...readExtraSenses()].filter(s => s.meaning || s.example || s.pos);
    const meanings = senses.map(s => s.meaning).filter(Boolean);
    return {
      term: String(termIn.value || ''),
      meaningVi: meanings.join('; ') || String(meaningIn.value || ''),
      reading: String(readingIn.value || ''),
      pitchAccent: String(form.querySelector('[name="pitchAccent"]')?.value || ''),
      termEn: String(termEnIn?.value || ''),
      pos: [...new Set(senses.map(s => s.pos).filter(Boolean))].join(' · ') || pos,
      example: senses.map(s => s.example).filter(Boolean).join('\n') || String(exampleIn.value || ''),
      exampleVi: senses.map(s => s.exampleVi).filter(Boolean).join('\n') || String(exampleViIn.value || ''),
      exampleReading: senses.map(s => s.exampleReading).filter(Boolean).join('\n') || String(exampleReadingIn?.value || ''),
      senses,
      exampleSource: String(form.querySelector('[name="exampleSource"]')?.value || ''),
      exampleSourceId: String(form.querySelector('[name="exampleSourceId"]')?.value || ''),
      exampleSourceUrl: String(form.querySelector('[name="exampleSourceUrl"]')?.value || ''),
      exampleLicense: String(form.querySelector('[name="exampleLicense"]')?.value || ''),
      exampleOwner: String(form.querySelector('[name="exampleOwner"]')?.value || ''),
      exampleTranslationAi: form.querySelector('[name="exampleTranslationAi"]')?.value === '1',
      note: String(noteIn.value || '')
    };
  }
  function snapshot(v) {
    return JSON.stringify({
      term: v.term.trim(), meaningVi: v.meaningVi.trim(), reading: v.reading.trim(), pitchAccent: String(v.pitchAccent || '').trim(),
      termEn: v.termEn.trim(), pos: v.pos.trim(), example: v.example.trim(),
      exampleVi: v.exampleVi.trim(), exampleReading: (v.exampleReading || '').trim(),
      senses: v.senses || [],
      exampleSource: v.exampleSource || '', note: v.note.trim(),
      image: pendingImageKey
    });
  }
  const extraSenses = form.querySelector('#extraSenses');
  (initial.senses || []).slice(1).forEach(sense => extraSenses.insertAdjacentHTML('beforeend', extraSenseHtml(sense)));
  const delFirstSense = o.querySelector('#delFirstSense');
  const syncDelFirst = () => { if (delFirstSense) delFirstSense.hidden = !extraSenses.children.length; };
  syncDelFirst();
  baseline = snapshot(readVals());
  function isDirty() { return snapshot(readVals()) !== baseline; }
  function canSave(v = readVals()) { return !!(v.term.trim() && (v.senses || []).some(s => String(s.meaning || '').trim())); }

  function setFieldErr(name, msg) {
    const input = form.querySelector(`[name="${name}"]`);
    const err = form.querySelector(`.field-err[data-for="${name}"]`);
    if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) { err.textContent = msg || ''; err.hidden = !msg; }
  }

  function updateSaveState() {
    const ok = canSave();
    saveBtn.classList.toggle('is-disabled', !ok);
    saveBtn.setAttribute('aria-disabled', ok ? 'false' : 'true');
    if (saveAddBtn) {
      saveAddBtn.classList.toggle('is-disabled', !ok);
      saveAddBtn.setAttribute('aria-disabled', ok ? 'false' : 'true');
    }
  }

  function markSuggestion(name, on) {
    const wrap = form.querySelector(`[data-field="${name}"]`);
    if (!wrap) return;
    wrap.classList.toggle('is-suggestion', !!on);
    const badge = wrap.querySelector('.suggest-badge');
    if (badge) badge.hidden = !on;
  }

  function refreshSuggestUi() {
    ['meaningVi', 'reading', 'termEn', 'pos', 'example', 'exampleVi'].forEach(n => markSuggestion(n, autoFilled.has(n)));
    clearSuggestBtn.hidden = autoFilled.size === 0;
  }

  function setCtrlValue(el, value) {
    if (!el) return;
    programmatic = true;
    if (el.tagName === 'SELECT') el.value = value;
    else el.value = value;
    programmatic = false;
  }

  function fieldValue(name) {
    if (name === 'pos') return posSelect.value === 'other' ? String(posCustom.value || '').trim() : posSelect.value;
    const el = FIELD_CTRL[name]?.();
    return String(el?.value || '').trim();
  }

  function canOverwrite(name, force) {
    if (force) return true;
    if (!fieldValue(name)) return true;
    return autoFilled.has(name);
  }

  function writeField(name, value, { force = false, track = true } = {}) {
    const v = cleanSuggestion(value);
    if (!v && name !== 'pos') return false;
    if (!canOverwrite(name, force)) return false;
    if (name === 'pos') {
      const mapped = normalizePosValue(v);
      setCtrlValue(posSelect, mapped.select || v);
      posCustomWrap.hidden = posSelect.value !== 'other';
      if (mapped.select === 'other') setCtrlValue(posCustom, mapped.custom || v);
      if (track) autoFilled.add('pos');
      return true;
    }
    const el = FIELD_CTRL[name]?.();
    if (!el) return false;
    setCtrlValue(el, v);
    if (name === 'example' || name === 'exampleVi') o.querySelector('#detailsPanel').hidden = false;
    if (track) autoFilled.add(name);
    return true;
  }

  function clearSuggestionFields() {
    [...autoFilled].forEach(name => {
      if (name === 'pos') {
        setCtrlValue(posSelect, '');
        setCtrlValue(posCustom, '');
        posCustomWrap.hidden = true;
      } else {
        const el = FIELD_CTRL[name]?.();
        if (el) setCtrlValue(el, '');
      }
      autoFilled.delete(name);
    });
    refreshSuggestUi();
    updateSaveState();
    updatePreview();
    persistDraft();
  }

  function updatePreview() {
    const v = readVals();
    o.querySelector('#pvTerm').textContent = v.term.trim() || '—';
    o.querySelector('#pvReading').textContent = v.reading.trim() || '';
    o.querySelector('#pvMeaning').textContent = v.meaningVi.trim() || '—';
    const en = o.querySelector('#pvTermEn');
    en.textContent = v.termEn.trim();
    en.hidden = !v.termEn.trim();
    o.querySelector('#pvPos').innerHTML = v.pos ? posBadge(v.pos) : '';
    const ex = o.querySelector('#pvExample');
    if (v.example.trim()) {
      ex.innerHTML = `${esc(v.example.trim())}${v.exampleReading.trim() ? `<br><small>${esc(v.exampleReading.trim())}</small>` : ''}${v.exampleVi.trim() ? `<br><small>${esc(v.exampleVi.trim())}</small>` : ''}`;
      ex.hidden = false;
    } else { ex.textContent = ''; ex.hidden = true; }
    const pvImg = o.querySelector('#pvImage');
    if (pendingPreviewUrl) { pvImg.src = pendingPreviewUrl; pvImg.hidden = false; }
    else { pvImg.removeAttribute('src'); pvImg.hidden = true; }
    o.querySelectorAll('.mini-face').forEach(f => f.classList.toggle('on', f.classList.contains(previewFace)));
  }

  function persistDraft() {
    if (editing) return;
    try {
      const v = readVals();
      if (!v.term.trim() && !v.meaningVi.trim() && !v.reading.trim() && !v.example.trim()) {
        localStorage.removeItem(DRAFT_KEY(deckId));
      } else {
        localStorage.setItem(DRAFT_KEY(deckId), JSON.stringify(v));
      }
    } catch (_) {}
  }
  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY(deckId)); } catch (_) {}
  }

  function findDup(term) {
    const t = term.trim().toLowerCase();
    if (!t) return null;
    return cardsOf(deckId).find(c => {
      if (editing && c.id === cardId) return false;
      return String(c.term || c.front || '').trim().toLowerCase() === t;
    }) || null;
  }
  function checkDup() {
    dupCard = findDup(termIn.value);
    dupWarn.hidden = !(dupCard && !dupIgnored);
  }

  function resetForm(keepPos) {
    const keptPos = keepPos ? { select: posSelect.value, custom: posCustom.value } : { select: '', custom: '' };
    setCtrlValue(termIn, '');
    setCtrlValue(meaningIn, '');
    setCtrlValue(readingIn, '');
    if (termEnIn) setCtrlValue(termEnIn, '');
    setCtrlValue(exampleIn, '');
    setCtrlValue(exampleViIn, '');
    if (exampleReadingIn) setCtrlValue(exampleReadingIn, '');
    ['exampleSource', 'exampleSourceId', 'exampleSourceUrl', 'exampleLicense', 'exampleOwner', 'exampleSourceText', 'exampleTranslationAi', 'exampleViSourceText']
      .forEach(n => { const el = form.querySelector(`[name="${n}"]`); if (el) el.value = ''; });
    const links = o.querySelector('#dictLinks');
    if (links) links.innerHTML = '';
    const cred = o.querySelector('#exampleCredit');
    if (cred) { cred.hidden = true; cred.textContent = ''; }
    pendingPacked = null;
    pendingImageAction = '';
    pendingImageKey = '';
    revokePendingPreview();
    pendingPreviewUrl = '';
    syncImagePreview();
    setCtrlValue(noteIn, '');
    const extraBox = form.querySelector('#extraSenses');
    if (extraBox) extraBox.innerHTML = '';
    if (typeof syncDelFirst === 'function') syncDelFirst();
    setCtrlValue(posSelect, keptPos.select);
    setCtrlValue(posCustom, keptPos.custom);
    posCustomWrap.hidden = keptPos.select !== 'other';
    autoFilled.clear();
    undoBundle = null;
    lastTermForFill = '';
    termChangedHint.hidden = true;
    setFieldErr('term', '');
    setFieldErr('meaningVi', '');
    dupIgnored = false;
    dupWarn.hidden = true;
    dupCard = null;
    baseline = snapshot(readVals());
    refreshSuggestUi();
    updateSaveState();
    updatePreview();
    termIn.focus();
  }

  async function tryClose() {
    if (closing) return;
    if (isDirty()) {
      const ok = await UI.confirm(I18n.t('discardCard'), I18n.t('discard'));
      if (!ok) return;
      persistDraft();
    } else if (!editing) clearDraft();
    closing = true;
    document.removeEventListener('keydown', onKey, true);
    revokePendingPreview();
    o.close();
  }

  async function doSave(andAdd) {
    const v = readVals();
    setFieldErr('term', '');
    setFieldErr('meaningVi', '');
    let bad = false;
    if (!v.term.trim()) { setFieldErr('term', I18n.t('fieldRequired', { label: I18n.t('fieldTerm') })); bad = true; }
    if (!(v.senses || []).some(s => String(s.meaning || '').trim())) { setFieldErr('meaningVi', I18n.t('fieldRequired', { label: I18n.t('fieldMeaningVi') })); bad = true; }
    if (bad) { updateSaveState(); return; }
    if (lang === 'ja' && typeof Pitch !== 'undefined') {
      const parsed = Pitch.parseInput(v.pitchAccent);
      if (parsed === undefined) {
        UI.toast(I18n.t('pitchAccentInvalid'), 'err');
        return;
      }
      v.pitchAccent = parsed;
      if (!editing && parsed == null) v.pitchAccent = await Pitch.lookup(v.term, v.reading);
    } else {
      v.pitchAccent = undefined;
    }
    const packed = packCardFields(v);
    saveBtn.classList.add('is-disabled');
    if (saveAddBtn) saveAddBtn.classList.add('is-disabled');
    try {
      if (editing) {
        await Store.updateCard(cardId, packed);
        D = Store.get();
        const saved = cardById(cardId);
        if (pendingImageAction === 'set' && pendingPacked) {
          await CardImages.saveForCard(saved, pendingPacked);
          try { await showSavedCardImage(cardById(cardId) || saved); } catch (_) {}
        } else if (pendingImageAction === 'clear') await CardImages.saveForCard(saved, null);
        D = Store.get();
        clearDraft();
        UI.toast(I18n.t('cardUpdated'));
        closing = true;
        document.removeEventListener('keydown', onKey, true);
        revokePendingPreview();
        o.close();
        route();
      } else {
        const created = await Store.createCard(deckId, packed);
        if (pendingImageAction === 'set' && pendingPacked) {
          await CardImages.saveForCard(created, pendingPacked);
          D = Store.get();
          try { await showSavedCardImage(cardById(created.id) || created); } catch (_) {}
        }
        D = Store.get();
        clearDraft();
        UI.toast(I18n.t('cardAddedNamed', { term: packed.term }));
        if (andAdd) {
          resetForm(true);
          if (location.hash === `#/deck/${deckId}`) deckDetail(deckId);
        } else {
          closing = true;
          document.removeEventListener('keydown', onKey, true);
          revokePendingPreview();
          o.close();
          route();
        }
      }
    } catch (ex) {
      UI.toast(Store.errMsg(ex), 'err');
      updateSaveState();
    }
  }

  function applyFill(fill, { force = false } = {}) {
    const before = readVals();
    const beforeAuto = [...autoFilled];
    let filled = 0;
    const tryWrite = (name, value) => {
      if (!value) return;
      if (writeField(name, value, { force })) filled++;
    };
    tryWrite('reading', fill.reading);
    tryWrite('meaningVi', fill.meaningVi);
    tryWrite('termEn', fill.termEn);
    tryWrite('example', fill.example);
    tryWrite('exampleVi', fill.exampleVi);
    if (fill.posSelect || fill.pos) tryWrite('pos', fill.posSelect || fill.pos);

    lastTermForFill = termIn.value.trim();
    termChangedHint.hidden = true;
    refreshSuggestUi();
    updateSaveState();
    updatePreview();
    persistDraft();

    if (filled) {
      undoBundle = { before, beforeAuto };
      UI.toast(I18n.t('autoFillDoneN', { n: filled }), '', {
        action: {
          label: I18n.t('undo'),
          onClick: () => {
            if (!undoBundle) return;
            const b = undoBundle.before;
            setCtrlValue(meaningIn, b.meaningVi);
            setCtrlValue(readingIn, b.reading);
            if (termEnIn) setCtrlValue(termEnIn, b.termEn);
            setCtrlValue(exampleIn, b.example);
            setCtrlValue(exampleViIn, b.exampleVi);
            const mapped = normalizePosValue(b.pos);
            setCtrlValue(posSelect, mapped.select || (POS_PRESETS.includes(b.pos) ? b.pos : (b.pos ? 'other' : '')));
            setCtrlValue(posCustom, mapped.custom || (posSelect.value === 'other' ? b.pos : ''));
            posCustomWrap.hidden = posSelect.value !== 'other';
            autoFilled.clear();
            undoBundle.beforeAuto.forEach(n => autoFilled.add(n));
            undoBundle = null;
            refreshSuggestUi();
            updateSaveState();
            updatePreview();
            persistDraft();
          }
        }
      });
    }
    return filled;
  }

  async function autofill(ev) {
    const term = termIn.value.trim();
    if (!term) { setFieldErr('term', I18n.t('fieldRequired', { label: I18n.t('fieldTerm') })); return; }
    let force = !!(ev && ev.shiftKey);
    if (!force) {
      const manualKeys = ['meaningVi', 'reading', 'termEn', 'pos', 'example', 'exampleVi']
        .filter(n => fieldValue(n) && !autoFilled.has(n));
      if (manualKeys.length && (ev?.metaKey || ev?.altKey)) force = true;
    }
    if (force) {
      const hasManual = ['meaningVi', 'reading', 'termEn', 'pos', 'example', 'exampleVi']
        .some(n => fieldValue(n) && !autoFilled.has(n));
      if (hasManual && !await UI.confirm(I18n.t('autoFillOverwriteConfirm'), I18n.t('autoFill'))) return;
    }

    autoBtn.disabled = true;
    autoBtn.classList.add('is-loading');
    try {
      const fill = {};
      if (dictMode === 'en') {
        const dict = await Autofill.freeDictionary(term);
        if (dict.reading) fill.reading = cleanSuggestion(dict.reading);
        if (dict.example) fill.example = cleanSuggestion(dict.example);
        if (dict.pos) {
          const mapped = normalizePosValue(dict.pos);
          fill.posSelect = mapped.select;
          fill.posCustom = mapped.custom;
        }
        const ai = await Autofill.aiFill({
          term, language: 'en', reading: fill.reading || '', englishHints: dict.definition ? [dict.definition] : []
        });
        if (ai.meaningVi) fill.meaningVi = cleanSuggestion(ai.meaningVi);
        if (ai.termEn) fill.termEn = cleanSuggestion(ai.termEn);
        if (ai.reading && !fill.reading) fill.reading = cleanSuggestion(ai.reading);
        if (ai.pos && !fill.posSelect) fill.posSelect = normalizePosValue(ai.pos).select;
      } else if (dictMode === 'ja') {
        const jisho = await Autofill.jisho(term);
        if (jisho.reading) fill.reading = cleanSuggestion(jisho.reading);
        if (jisho.pos) fill.posSelect = jisho.pos;
        const ai = await Autofill.aiFill({
          term, language: 'ja', reading: fill.reading || '', englishHints: jisho.english
        });
        if (ai.meaningVi) fill.meaningVi = cleanSuggestion(ai.meaningVi);
        if (ai.termEn) fill.termEn = cleanSuggestion(ai.termEn);
        else if (jisho.english[0]) fill.termEn = cleanSuggestion(jisho.english[0]);
        if (ai.reading && !fill.reading) fill.reading = cleanSuggestion(ai.reading);
        if (ai.pos && !fill.posSelect) fill.posSelect = normalizePosValue(ai.pos).select;
      } else {
        const ai = await Autofill.aiFill({
          term, language: lang === 'und' ? 'auto' : lang, reading: readingIn.value.trim(), englishHints: []
        });
        if (ai.meaningVi) fill.meaningVi = cleanSuggestion(ai.meaningVi);
        if (ai.termEn) fill.termEn = cleanSuggestion(ai.termEn);
        if (ai.reading) fill.reading = cleanSuggestion(ai.reading);
        if (ai.pos) fill.posSelect = normalizePosValue(ai.pos).select;
        if (!fill.meaningVi && !fill.termEn && !fill.reading) {
          UI.toast(I18n.t('autoFillFail'), 'err');
          return;
        }
      }

      const n = applyFill(fill, { force });
      if (!n) UI.toast(I18n.t('autoFillNothing'));
    } catch (e) {
      console.error('[autofill] failed', { code: e?.code, message: e?.message, status: e?.status, err: e });
      if (e?.code === 'not_found') UI.toast(I18n.t('autoFillNotFound'), 'err');
      else if (e?.code === 'network') UI.toast(I18n.t('autoFillNetwork'), 'err');
      else if (e?.code === 'server' || e?.status === 404) UI.toast(I18n.t('autoFillServer'), 'err');
      else UI.toast(I18n.t('autoFillFail'), 'err');
    } finally {
      autoBtn.disabled = false;
      autoBtn.classList.remove('is-loading');
    }
  }

  // --- events ---
  form.addEventListener('input', e => {
    if (programmatic) return;
    const t = e.target;
    const map = {
      meaningVi: 'meaningVi', reading: 'reading', termEn: 'termEn',
      posSelect: 'pos', posCustom: 'pos', example: 'example', exampleVi: 'exampleVi'
    };
    const key = map[t.name];
    if (key && autoFilled.has(key)) {
      autoFilled.delete(key);
      refreshSuggestUi();
    }
    if (t === exampleIn) clearExampleCreditIfEdited();
    if (t === exampleViIn) clearExampleTranslationAiIfEdited();
    if (t === termIn) {
      const links = o.querySelector('#dictLinks');
      if (links) links.innerHTML = dictLookupHtml(termIn.value, lang);
      const cur = termIn.value.trim();
      if (!cur) {
        clearSuggestionFields();
        lastTermForFill = '';
        termChangedHint.hidden = true;
      } else if (lastTermForFill && cur !== lastTermForFill) {
        termChangedHint.hidden = false;
      } else {
        termChangedHint.hidden = true;
      }
      if (!dupWarn.hidden) checkDup();
    }
    updateSaveState();
    updatePreview();
    persistDraft();
  });
  form.addEventListener('change', () => {
    if (programmatic) return;
    updateSaveState();
    updatePreview();
    persistDraft();
  });

  termIn.addEventListener('blur', () => { dupIgnored = false; checkDup(); });
  posSelect.addEventListener('change', () => {
    posCustomWrap.hidden = posSelect.value !== 'other';
    if (posSelect.value === 'other') posCustom.focus();
    if (!programmatic && autoFilled.has('pos')) { autoFilled.delete('pos'); refreshSuggestUi(); }
    updatePreview();
  });

  o.querySelector('#detailsToggle').onclick = () => {
    const panel = o.querySelector('#detailsPanel');
    const open = panel.hidden;
    panel.hidden = !open;
    o.querySelector('#detailsToggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    o.querySelector('#detailsToggle .chev').textContent = open ? '▴' : '▾';
  };

  o.querySelector('#speakReading')?.addEventListener('click', () => {
    const v = readVals();
    if (typeof Speech !== 'undefined') Speech.speakWord(v, deck);
    else speakText(deckLangCode(deck) === 'ja' ? (v.reading.trim() || v.term.trim()) : v.term.trim(), deck);
  });
  o.querySelector('#speakExampleForm')?.addEventListener('click', () => {
    const v = readVals();
    if (typeof Speech !== 'undefined') Speech.speakExample(v, deck);
    else speakText(v.example.trim(), deck);
  });

  o.querySelector('#openDup')?.addEventListener('click', () => {
    if (!dupCard) return;
    closing = true;
    document.removeEventListener('keydown', onKey, true);
    o.close();
    openCardEditor(deckId, dupCard.id);
  });
  o.querySelector('#keepDup')?.addEventListener('click', () => { dupIgnored = true; dupWarn.hidden = true; });
  o.querySelector('#addSense').onclick = () => {
    extraSenses.insertAdjacentHTML('beforeend', extraSenseHtml());
    syncDelFirst();
    updateSaveState();
    persistDraft();
  };
  extraSenses.addEventListener('click', e => {
    const btn = e.target.closest('[data-del-sense]');
    if (!btn) return;
    btn.closest('[data-extra-sense]')?.remove();
    syncDelFirst();
    updateSaveState();
    updatePreview();
    persistDraft();
  });
  delFirstSense?.addEventListener('click', () => {
    const first = extraSenses.querySelector('[data-extra-sense]');
    if (!first) return;
    const next = readExtraSenses()[0] || {};
    setCtrlValue(meaningIn, next.meaning || '');
    const pos = normalizePosValue(next.pos);
    setCtrlValue(posSelect, pos.select);
    setCtrlValue(posCustom, pos.custom);
    posCustomWrap.hidden = pos.select !== 'other';
    setCtrlValue(exampleIn, next.example || '');
    if (exampleReadingIn) setCtrlValue(exampleReadingIn, next.exampleReading || '');
    setCtrlValue(exampleViIn, next.exampleVi || '');
    first.remove();
    syncDelFirst();
    updateSaveState();
    updatePreview();
    persistDraft();
  });

  o.querySelectorAll('[data-ptab]').forEach(btn => {
    btn.onclick = () => {
      o.querySelectorAll('[data-ptab]').forEach(b => b.classList.toggle('on', b === btn));
      modalEl.classList.toggle('show-preview', btn.dataset.ptab === 'preview');
    };
  });
  o.querySelectorAll('[data-face]').forEach(btn => {
    btn.onclick = () => {
      previewFace = btn.dataset.face;
      o.querySelectorAll('[data-face]').forEach(b => b.classList.toggle('on', b === btn));
      updatePreview();
    };
  });

  function revokePendingPreview() {
    if (pendingPreviewUrl && pendingPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(pendingPreviewUrl);
  }

  function syncImagePreview() {
    const img = o.querySelector('#cardImagePreview');
    const clearBtn = o.querySelector('#clearCardImage');
    if (pendingPreviewUrl) {
      img.src = pendingPreviewUrl;
      img.hidden = false;
      clearBtn.hidden = false;
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      clearBtn.hidden = true;
    }
    updatePreview();
  }

  function clearExampleCreditIfEdited() {
    const srcText = form.querySelector('[name="exampleSourceText"]')?.value || '';
    if (!srcText) return;
    if (String(exampleIn.value || '').trim() === srcText.trim()) return;
    ['exampleSource', 'exampleSourceId', 'exampleSourceUrl', 'exampleLicense', 'exampleOwner', 'exampleSourceText', 'exampleTranslationAi', 'exampleViSourceText']
      .forEach(n => { const el = form.querySelector(`[name="${n}"]`); if (el) el.value = ''; });
    const cred = o.querySelector('#exampleCredit');
    if (cred) { cred.hidden = true; cred.textContent = ''; }
  }

  function clearExampleTranslationAiIfEdited() {
    const srcText = form.querySelector('[name="exampleViSourceText"]')?.value || '';
    if (String(exampleViIn.value || '').trim() === srcText.trim()) return;
    const flag = form.querySelector('[name="exampleTranslationAi"]');
    if (flag) flag.value = '';
    paintExampleCredit();
  }

  function paintExampleCredit() {
    const cred = o.querySelector('#exampleCredit');
    if (!cred) return;
    const v = readVals();
    if (!v.exampleSource) { cred.hidden = true; cred.innerHTML = ''; return; }
    cred.hidden = false;
    cred.innerHTML = exampleCreditHtml(v);
  }

  o.querySelector('#pickCardImage').onclick = async () => {
    const pick = await ImagePicker.open({
      term: termIn.value.trim(),
      lang,
      currentUrl: pendingPreviewUrl,
      allowSkip: true,
      commit: editing ? (packed => commitCardImage(cardById(cardId) || existing, packed)) : null
    });
    if (!pick || pick.action === 'skip') return;
    if (pick.action === 'clear') {
      pendingPacked = null;
      pendingImageAction = 'clear';
      pendingImageKey = 'clear';
      revokePendingPreview();
      pendingPreviewUrl = '';
      syncImagePreview();
      updateSaveState();
      return;
    }
    if (editing) {
      pendingPacked = null;
      pendingImageAction = '';
      pendingImageKey = 'keep';
      pendingPreviewUrl = document.querySelector('#cardImagePreview')?.src || pick.packed.previewUrl || '';
      syncImagePreview();
      updateSaveState();
      return;
    }
    pendingPacked = pick.packed;
    pendingImageAction = 'set';
    pendingImageKey = 'set:' + (pick.packed.pixabayId || 'local');
    if (pendingPreviewUrl !== pick.packed.previewUrl) revokePendingPreview();
    pendingPreviewUrl = pick.packed.previewUrl || URL.createObjectURL(pick.packed.blob);
    syncImagePreview();
    updateSaveState();
  };
  o.querySelector('#clearCardImage').onclick = () => {
    pendingPacked = null;
    pendingImageAction = 'clear';
    pendingImageKey = 'clear';
    revokePendingPreview();
    pendingPreviewUrl = '';
    syncImagePreview();
    updateSaveState();
  };
  o.querySelector('#suggestExample').onclick = async () => {
    o.querySelector('#detailsPanel').hidden = false;
    const hit = await ExampleSuggest.open({
      term: termIn.value.trim(),
      lang,
      reading: readingIn.value.trim(),
      pos: posSelect.value === 'other' ? posCustom.value.trim() : posSelect.value,
      meaningVi: meaningIn.value.trim(),
      meaningEn: termEnIn?.value.trim() || ''
    });
    if (!hit) return;
    programmatic = true;
    setCtrlValue(exampleIn, hit.text || '');
    if (exampleReadingIn) setCtrlValue(exampleReadingIn, hit.reading || '');
    setCtrlValue(exampleViIn, hit.translation || '');
    form.querySelector('[name="exampleSource"]').value = hit.source || 'tatoeba';
    form.querySelector('[name="exampleSourceId"]').value = String(hit.tatoebaId || hit.id || '');
    form.querySelector('[name="exampleSourceUrl"]').value = hit.url || '';
    form.querySelector('[name="exampleLicense"]').value = hit.license || (hit.source === 'ai' ? '' : 'CC BY 2.0 FR');
    form.querySelector('[name="exampleOwner"]').value = hit.owner || '';
    form.querySelector('[name="exampleSourceText"]').value = hit.text || '';
    form.querySelector('[name="exampleTranslationAi"]').value = (hit.source === 'ai' || hit.translationAi) ? '1' : '';
    form.querySelector('[name="exampleViSourceText"]').value = hit.translation || '';
    programmatic = false;
    paintExampleCredit();
    updateSaveState();
    updatePreview();
    persistDraft();
  };

  autoBtn.onclick = e => autofill(e);
  clearSuggestBtn.onclick = () => clearSuggestionFields();
  saveBtn.onclick = () => doSave(false);
  if (saveAddBtn) saveAddBtn.onclick = () => doSave(true);
  o.querySelector('#cardCancel').onclick = () => tryClose();
  o.onclick = e => { if (e.target === o) tryClose(); };

  function onKey(e) {
    if (!document.body.contains(o)) { document.removeEventListener('keydown', onKey, true); return; }
    if (e.key === 'Escape') { e.preventDefault(); tryClose(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      doSave(!!(e.shiftKey && saveAddBtn));
      return;
    }
    if (e.key === 'Enter' && e.target.matches('input:not([type=hidden])') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const list = fieldsOrder();
      const idx = list.indexOf(e.target);
      if (idx >= 0 && idx < list.length - 1) list[idx + 1].focus();
      else if (canSave()) doSave(false);
    }
  }
  document.addEventListener('keydown', onKey, true);

  refreshSuggestUi();
  updateSaveState();
  updatePreview();
  paintExampleCredit();
  if (existing && cardHasImage(existing)) {
    CardImages.resolveUrl(existing).then(url => {
      if (!url || pendingImageAction) return;
      pendingPreviewUrl = url;
      syncImagePreview();
    }).catch(() => {});
  }
  setTimeout(() => termIn.focus(), 30);
}

function parseBulkCards(text, lang) {
  return BulkImport.parse(text, { lang, t: (key, vars) => I18n.t(key, vars) });
}

let importDeckId = null;
let importFileHandler = null;
let xlsxLib = null;
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (xlsxLib) return xlsxLib;
  xlsxLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'js/xlsx.full.min.js';
    s.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error(I18n.t('importXlsxLib')));
    s.onerror = () => reject(new Error(I18n.t('importXlsxLib')));
    document.head.append(s);
  });
  return xlsxLib;
}

function afterBulkImport(created) {
  const n = created.length;
  const box = UI.modal(`
    <div class="modal-head"><h2>${esc(I18n.t('importedCreated', { n }))}</h2></div>
    <div class="modal-body"><p class="muted">${esc(I18n.t('importedAskImages'))}</p></div>
    <div class="modal-footer">
      <button type="button" class="btn ghost" id="imgLater">${esc(I18n.t('imagesLater'))}</button>
      <div class="footer-actions">
        <button type="button" class="btn" id="imgNow">${esc(I18n.t('imagesNow'))}</button>
      </div>
    </div>`, { sheet: true, sticky: true });
  box.querySelector('#imgLater').onclick = () => box.close();
  box.querySelector('#imgNow').onclick = () => {
    box.close();
    runBulkImageQueue(created);
  };
}

async function runBulkImageQueue(cards) {
  const list = (cards || []).filter(Boolean);
  for (let i = 0; i < list.length; i++) {
    const card = cardById(list[i].id) || list[i];
    const deck = deckOf(card.deckId);
    const step = await new Promise(resolve => {
      const o = UI.modal(`
        <div class="modal-head"><h2>${esc(I18n.t('bulkImageProgress', { i: i + 1, n: list.length }))}</h2></div>
        <div class="modal-body">
          <p><b>${esc(cardView(card).term)}</b></p>
          <p class="muted">${esc(cardView(card).meaningVi)}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn ghost" id="bulkImgExit">${esc(I18n.t('bulkImageExit'))}</button>
          <div class="footer-actions">
            <button type="button" class="btn outline" id="bulkImgSkip">${esc(I18n.t('imageSkip'))}</button>
            <button type="button" class="btn" id="bulkImgPick">${esc(I18n.t('pickImage'))}</button>
          </div>
        </div>`, { sheet: true, sticky: true });
      o.querySelector('#bulkImgExit').onclick = () => { o.close(); resolve('exit'); };
      o.querySelector('#bulkImgSkip').onclick = () => { o.close(); resolve('skip'); };
      o.querySelector('#bulkImgPick').onclick = async () => {
        const pick = await ImagePicker.open({
          term: cardView(card).term,
          lang: deckLangCode(deck),
          allowSkip: true,
          commit: packed => commitCardImage(card, packed)
        });
        if (pick?.action === 'clear') {
          try { await CardImages.saveForCard(card, null); D = Store.get(); }
          catch (ex) { UI.toast(Store.errMsg(ex), 'err'); }
        }
        o.close();
        resolve('next');
      };
    });
    if (step === 'exit') break;
  }
  D = Store.get();
  route();
}

const acts = {
  newDeck() { openDeckEditor(); },
  editDeck(id) { openDeckEditor(id); },
  async delDeck(id) {
    const d = deckOf(id);
    if (!d?.isOwner) return UI.toast(I18n.t('onlyOwnerDeleteDeck'), 'err');
    const n = cardsOf(id).length;
    if (n >= 20) {
      const typed = window.prompt(I18n.t('delDeckTypeConfirm', { n, title: d.title }), '');
      if (typed == null) return;
      if (String(typed).trim() !== d.title) {
        UI.toast(I18n.t('typeDeckName'), 'err');
        return;
      }
    } else if (!await UI.confirm(I18n.t('delDeckConfirm'))) return;
    try {
      await withBusy(() => Store.removeDeck(id));
      D = Store.get();
      UI.toast(I18n.t('deckDeleted'));
      location.hash = '#/decks';
    } catch (_) {}
  },
  newCard(id) { openCardEditor(id); },
  startStudy(id) { pickLearnScope(id, 'study'); },
  startQuiz(id) { pickLearnScope(id, 'quiz'); },
  importCards(id) {
    const d = deckOf(id);
    if (!d?.isOwner) return UI.toast(I18n.t('onlyOwnerImport'), 'err');
    importDeckId = id;
    const importLang = deckLangCode(d);
    const importUi = BulkImport.ui(importLang);
    const importHtmlLang = htmlLangOf(importLang);
    const sampleCopy = importUi.sampleCopy;
    const sampleShow = importUi.sampleShow;
    const moreFormats = importUi.formats.map(line => `<li><code>${esc(line)}</code></li>`).join('')
      + (importUi.hintKey ? `<li>${esc(I18n.t(importUi.hintKey))}</li>` : '');
    const termLabel = I18n.t(importUi.termKey);
    const midLabel = I18n.t(importUi.midKey);
    const o = UI.modal(`
      <div class="modal-head import-head">
        <div>
          <h2>${esc(I18n.t('importTitle'))}</h2>
          <p class="muted import-lead">${esc(I18n.t('importLeadXlsx'))}</p>
        </div>
        <button type="button" class="import-close" data-x aria-label="${esc(I18n.t('dismiss'))}">✕</button>
      </div>
      <div class="modal-body import-body">
        <div class="import-sample">
          <code id="bulkSample">${esc(sampleShow)}</code>
          <button type="button" class="btn ghost sm" id="bulkCopy">${esc(I18n.t('importCopy'))}</button>
        </div>
        <details class="import-more">
          <summary>${esc(I18n.t('importMoreFormats'))}</summary>
          <ul class="muted">${moreFormats}</ul>
        </details>
        <div class="tabs import-tabs" role="tablist">
          <button type="button" class="tab on" role="tab" aria-selected="true" data-import-tab="paste">${esc(I18n.t('importPasteTab'))}</button>
          <button type="button" class="tab" role="tab" aria-selected="false" data-import-tab="file">${esc(I18n.t('importUploadTab'))}</button>
        </div>
        <div id="bulkPastePane">
          <label class="sr-only" for="bulkText">${esc(I18n.t('wordList'))}</label>
          <textarea id="bulkText" placeholder="${esc(sampleCopy)}"></textarea>
        </div>
        <div id="bulkFilePane" hidden>
          <button type="button" class="import-drop" id="bulkFile">${esc(I18n.t('importDrop'))}</button>
          <p class="muted" id="bulkFileHint">${esc(I18n.t('importXlsxHint'))}</p>
          <p class="muted" id="bulkFileName"></p>
          <div id="bulkXlsxOpts" hidden>
            <label>${esc(I18n.t('importSheet'))} <select id="bulkSheet"></select></label>
            <label>${esc(I18n.t('importHeaderRow'))} <input id="bulkHeaderRow" type="number" min="1" value="1"></label>
            <div class="import-map" id="bulkMap"></div>
          </div>
        </div>
        <div class="import-preview" id="bulkPreviewBox" hidden>
          <p class="import-preview-sum" id="bulkPreview"></p>
          <div class="import-preview-table tablewrap">
            <table>
              <thead><tr>
                <th>${esc(termLabel)}</th>
                <th>${esc(midLabel)}</th>
                <th>${esc(I18n.t('meaning'))}</th>
                <th>${esc(I18n.t('example'))}</th>
              </tr></thead>
              <tbody id="bulkPreviewRows"></tbody>
            </table>
          </div>
          <div id="bulkIssues"></div>
        </div>
        <p class="muted" id="bulkProgress" hidden></p>
        <p class="err" id="bulkErr"></p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn ghost" data-x>${esc(I18n.t('cancel'))}</button>
        <div class="footer-actions">
          <button type="button" class="btn" id="bulkGo" disabled>${esc(I18n.t('importNCards', { n: 0 }))}</button>
        </div>
      </div>`, { sheet: true, wide: true, sticky: true });
    o.classList.add('import-overlay');
    o.querySelector('.modal').classList.add('import-modal');
    const ta = o.querySelector('#bulkText');
    const err = o.querySelector('#bulkErr');
    const preview = o.querySelector('#bulkPreview');
    const previewBox = o.querySelector('#bulkPreviewBox');
    const previewRows = o.querySelector('#bulkPreviewRows');
    const issues = o.querySelector('#bulkIssues');
    const importBtn = o.querySelector('#bulkGo');
    const existingTerms = cardsOf(id).map(c => c.term || c.front || '');
    const setTab = name => {
      o.querySelectorAll('[data-import-tab]').forEach(btn => {
        const on = btn.dataset.importTab === name;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      o.querySelector('#bulkPastePane').hidden = name !== 'paste';
      o.querySelector('#bulkFilePane').hidden = name !== 'file';
    };
    let xlsxBook = null;
    const fieldLabel = key => I18n.t(({
      stt: 'importColStt', term: importUi.termKey, reading: importUi.midKey, pos: 'partOfSpeech',
      meaning: 'meaning', example: 'example', exampleReading: 'exampleReading', exampleVi: 'exampleTranslation'
    })[key] || key);
    const readMap = () => {
      const map = {};
      o.querySelectorAll('[data-map]').forEach(sel => { map[sel.dataset.map] = Number(sel.value); });
      return map;
    };
    const renderMap = (header, map) => {
      const opts = (selected) => `<option value="-1">${esc(I18n.t('importSkipCol'))}</option>` +
        header.map((h, i) => `<option value="${i}"${i === selected ? ' selected' : ''}>${esc(h || ('#' + (i + 1)))}</option>`).join('');
      o.querySelector('#bulkMap').innerHTML = BulkImport.SHEET_FIELDS.map(f =>
        `<label>${esc(fieldLabel(f.key))}<select data-map="${f.key}">${opts(map[f.key])}</select></label>`
      ).join('');
    };
    const sheetGrid = () => {
      if (!xlsxBook) return null;
      const name = o.querySelector('#bulkSheet').value;
      const sheet = xlsxBook.Sheets[name];
      const grid = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
      return { grid, merges: sheet['!merges'] || [] };
    };
    const review = () => {
      let cards = [], errors = [];
      const usingSheet = xlsxBook && o.querySelector('#bulkFilePane') && !o.querySelector('#bulkFilePane').hidden;
      if (usingSheet) {
        const packed = sheetGrid();
        const headerRow = Math.max(0, (Number(o.querySelector('#bulkHeaderRow').value) || 1) - 1);
        ({ cards, errors } = BulkImport.parseSheet(packed.grid, {
          headerRow, map: readMap(), merges: packed.merges, t: (key, vars) => I18n.t(key, vars)
        }));
      } else {
        ({ cards, errors } = parseBulkCards(ta.value, importLang));
      }
      const { ready, duplicates } = BulkImport.splitDuplicates(cards, existingTerms);
      const gate = BulkImport.check(ready.length);
      return { cards, errors, ready, duplicates, gate };
    };
    const refresh = () => {
      const { errors, ready, duplicates } = review();
      const usingSheet = xlsxBook && !o.querySelector('#bulkFilePane').hidden;
      const hasInput = usingSheet ? true : !!ta.value.trim();
      previewBox.hidden = !hasInput;
      preview.textContent = hasInput
        ? I18n.t('importPreviewFull', { ready: ready.length, bad: errors.length, dup: duplicates.length })
        : '';
      previewRows.innerHTML = ready.slice(0, 80).map(card => `<tr>
        <td lang="${esc(importHtmlLang)}">${esc(card.front)}</td>
        <td lang="${esc(importHtmlLang)}">${esc(card.pronunciation || card.partOfSpeech || '')}</td>
        <td>${esc(card.back)}</td>
        <td lang="${esc(importHtmlLang)}">${esc(card.example || '')}</td>
      </tr>`).join('');
      const dupHtml = duplicates.map(card => {
        const inDeck = existingTerms.some(t => String(t || '').trim().toLowerCase() === String(card.front || '').trim().toLowerCase());
        const key = inDeck ? 'importDupDeck' : 'importDupList';
        return `<p class="import-issue warn">▲ ${esc(I18n.t(key, { n: card.line, word: card.front }))}</p>`;
      }).join('');
      const errHtml = errors.map(msg => `<p class="import-issue">▲ ${esc(msg)}</p>`).join('');
      const dupSum = duplicates.length ? `<p class="import-issue warn">${esc(I18n.t('importDupSkip', { n: duplicates.length }))}</p>` : '';
      issues.innerHTML = dupSum + errHtml + dupHtml;
      err.textContent = '';
      importBtn.disabled = !ready.length;
      importBtn.textContent = I18n.t('importNCards', { n: ready.length });
    };
    const applyXlsxSheet = () => {
      const packed = sheetGrid();
      if (!packed) return;
      const headerRow = BulkImport.guessHeaderRow(packed.grid);
      o.querySelector('#bulkHeaderRow').value = String(headerRow + 1);
      renderMap(packed.grid[headerRow] || [], BulkImport.guessMap(packed.grid[headerRow] || []));
      refresh();
    };
    importFileHandler = async file => {
      const nameEl = o.querySelector('#bulkFileName');
      if (nameEl) nameEl.textContent = file.name;
      if (/\.xlsx?$/i.test(file.name)) {
        try {
          await loadSheetJS();
          const buf = await file.arrayBuffer();
          xlsxBook = window.XLSX.read(buf, { type: 'array' });
          const sel = o.querySelector('#bulkSheet');
          sel.innerHTML = xlsxBook.SheetNames.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
          o.querySelector('#bulkXlsxOpts').hidden = false;
          setTab('file');
          applyXlsxSheet();
        } catch (ex) {
          err.textContent = Store.errMsg(ex);
        }
        return;
      }
      xlsxBook = null;
      o.querySelector('#bulkXlsxOpts').hidden = true;
      const text = await file.text();
      ta.value = text;
      setTab('paste');
      refresh();
    };
    ta.oninput = refresh;
    o.querySelectorAll('[data-x]').forEach(btn => { btn.onclick = o.close; });
    o.querySelectorAll('[data-import-tab]').forEach(btn => {
      btn.onclick = () => { setTab(btn.dataset.importTab); refresh(); };
    });
    o.querySelector('#bulkFile').onclick = () => $('#importCardsFile').click();
    o.querySelector('#bulkCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(sampleCopy);
        UI.toast(I18n.t('importCopied'));
      } catch (_) {
        ta.value = sampleCopy;
        setTab('paste');
        refresh();
        ta.focus();
      }
    };
    o.querySelector('#bulkGo').onclick = async () => {
      const { ready } = review();
      if (!ready.length) { err.textContent = I18n.t('noValidCards'); return; }
      const btn = o.querySelector('#bulkGo');
      btn.disabled = true; btn.textContent = I18n.t('importing');
      try {
        const progress = o.querySelector('#bulkProgress');
        if (progress) progress.hidden = false;
        const created = await withBusy(() => Store.createCardsBulk(id, ready, {
          onProgress: (done, total) => {
            const label = I18n.t('importProgress', { done, total });
            btn.textContent = label;
            if (progress) progress.textContent = label;
          }
        }));
        D = Store.get();
        o.close();
        importFileHandler = null;
        route();
        afterBulkImport(created || []);
      } catch (ex) {
        err.textContent = Store.errMsg(ex);
        btn.disabled = false; btn.textContent = I18n.t('importNCards', { n: ready.length });
      }
    };
    o.querySelector('#bulkSheet')?.addEventListener('change', applyXlsxSheet);
    o.querySelector('#bulkHeaderRow')?.addEventListener('change', () => {
      const packed = sheetGrid();
      if (!packed) return;
      const headerRow = Math.max(0, (Number(o.querySelector('#bulkHeaderRow').value) || 1) - 1);
      renderMap(packed.grid[headerRow] || [], BulkImport.guessMap(packed.grid[headerRow] || []));
      refresh();
    });
    o.querySelector('#bulkMap')?.addEventListener('change', refresh);
    o.querySelectorAll('[data-x]').forEach(btn => {
      const prev = btn.onclick;
      btn.onclick = () => { importFileHandler = null; if (prev) prev(); else o.close(); };
    });
    refresh();
    ta.focus();
  },
  editCard(id) {
    const c = cardById(id);
    if (!c) return;
    openCardEditor(c.deckId, id);
  },
  async delCard(id) {
    const c = cardById(id);
    const d = deckOf(c?.deckId);
    if (!d?.isOwner) return UI.toast(I18n.t('onlyOwnerDeleteCards'), 'err');
    if (!await UI.confirm(I18n.t('delCardConfirm'))) return;
    try {
      await withBusy(() => Store.removeCard(id));
      D = Store.get();
      UI.toast(I18n.t('cardDeleted'));
      route();
    } catch (_) {}
  },
  async toggle(id) {
    const c = cardById(id); if (!c) return;
    try {
      await withBusy(() => Store.upsertProgress(id, { isMastered: !c.isMastered, lastStudiedAt: c.lastStudiedAt || Store.now() }));
      D = Store.get();
      // Avoid full remount so deck table filters/page stay put
      const summary = document.querySelector('.deck-meta span');
      const bar = document.querySelector('.deck-mastery');
      if (summary && bar) {
        const deckId = (location.hash.match(/#\/deck\/([^/]+)/) || [])[1];
        if (deckId) {
          const { m, n, pct } = deckProgress({ id: deckId });
          summary.textContent = I18n.t('masteredSummary', { m, n });
          const b = bar.querySelector('b');
          const i = bar.querySelector('.bar i');
          if (b) b.textContent = pct + '%';
          if (i) i.style.width = pct + '%';
        }
      } else route();
    } catch (_) {}
  },
  export() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Store.exportJSON()], { type: 'application/json' }));
    a.download = `my-vocabulary-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    UI.toast(I18n.t('exportDone'));
  },
  async seed() {
    if (!await UI.confirm(I18n.t('seedConfirm'), I18n.t('addSamples'))) return;
    try {
      await withBusy(() => Store.seedSamples());
      D = Store.get();
      UI.toast(I18n.t('sampleAdded'));
      location.hash = '#/decks';
      route();
    } catch (_) {}
  },
  async logout() {
    if (Store.isGuest()) return leaveGuestToAuth('login');
    if (!await UI.confirm(I18n.t('logoutConfirm'), I18n.t('logout'))) return;
    try {
      await Store.signOut();
      D = { decks: [], cards: [], history: [] };
      updateAuthUI();
      location.hash = '#/login';
      authScreen('login');
    } catch (e) { UI.toast(Store.errMsg(e), 'err'); }
  },
  goAuth() { leaveGuestToAuth('signup'); }
};

/* ---------- Router ---------- */
const ID = '([0-9a-fA-F-]{36}|[\\w-]+)';
const routes = [
  [new RegExp(`^#\\/decks$`), decks],
  [new RegExp(`^#\\/deck\\/${ID}$`), deckDetail],
  [new RegExp(`^#\\/study\\/${ID}$`), study],
  [new RegExp(`^#\\/quiz\\/${ID}$`), quiz],
  [/^#\/stats$/, stats],
  [/^#\/profile$/, () => ProfilePage.render()],
  [/^#\/login$/, () => authScreen('login')],
  [/^#\/signup$/, () => authScreen('signup')]
];

async function startGuest() {
  try { sessionStorage.removeItem('myVocabulary.guestBannerDismissed'); } catch (_) {}
  Store.enterGuest();
  location.hash = '#/';
  await bootApp();
}

function route() {
  keyHandler = null;
  if (typeof Speech !== 'undefined') Speech.stop();
  if (location.hash === '#/guest' && !Store.getUser()) {
    startGuest();
    return;
  }
  if (Store.getUser() && Store.isPasswordRecovery()) {
    showRecoveryPasswordScreen();
    return;
  }
  if (!Store.getUser()) {
    authScreen(location.hash === '#/signup' ? 'signup' : 'login');
    return;
  }
  const h = location.hash || '#/', r = routes.find(x => x[0].test(h));
  if (!bootReady && h !== '#/' && h !== '') {
    V().innerHTML = `<p class="muted">${I18n.t('loadingDecks')}</p>`;
    return;
  }
  if (r && (h === '#/login' || h === '#/signup' || h === '#/guest')) {
    location.hash = '#/';
    return dashboard();
  }
  r ? r[1](h.match(r[0])[1]) : dashboard();
  const seg = h.split('/')[1] || '', key = { deck: 'decks', study: 'decks', quiz: 'decks' }[seg] || seg;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
  document.body.classList.toggle('mode-learn', /^#\/(study|quiz)\//.test(h));
  document.body.classList.toggle('mode-auth', /^#\/(login|signup)$/.test(h) || (!Store.getUser() && !Store.isGuest() && !/^#\/guest$/.test(h)));
}

async function bootApp() {
  updateAuthUI();
  if (!Store.isGuest() && Store.getUser() && Store.isPasswordRecovery()) {
    showRecoveryPasswordScreen();
    return;
  }
  const peeked = typeof Store.peekProfile === 'function' ? Store.peekProfile() : null;
  if (peeked) setCurrentProfile(peeked);
  const profileTask = Store.getProfile().then(p => {
    setCurrentProfile(p);
    // First login sync: apply saved language once from profile (skip forcing for guest)
    if (!Store.isGuest() && p.uiLanguage) I18n.set(p.uiLanguage, { refresh: false });
    Theme.reconcileProfile({ theme: p.theme, accent_color: p.accentColor, background_color: p.backgroundColor });
    if (typeof reconcileSeasonProfile === 'function') reconcileSeasonProfile(p);
    if (typeof Pitch !== 'undefined') Pitch.reconcile(p);
    if (typeof Speech !== 'undefined') Speech.reconcile(p);
    I18n.applyNav();
    return p;
  }).catch(() => null);
  const openProfileEarly = (location.hash || '') === '#/profile' && !!peeked;
  const cached = !Store.isGuest() && typeof Store.peekAppCache === 'function' ? Store.peekAppCache() : null;
  const openDashboardEarly = !openProfileEarly && !!cached && (!(location.hash) || location.hash === '#/' || location.hash === '#/login' || location.hash === '#/signup');
  if (cached) D = cached;
  bootReady = !cached;
  if (openProfileEarly) {
    route();
    armNav();
  } else if (openDashboardEarly) {
    route();
    armNav();
  } else {
    V().innerHTML = `<p class="muted">${I18n.t('loadingDecks')}</p>`;
  }
  try {
    D = await Store.load();
    if (Store.isGuest()) {
      if (!D.decks.length && !Store.hasPersistedGuestData()) {
        await Store.seedSamples();
        D = Store.get();
      }
      Store.fixGuestSampleJaReadings();
      Store.applyGuestJaReadingMoves();
      Store.persistGuestData();
    }
    if (!Store.isGuest()) {
      try {
        const mig = await Store.migratePendingGuestData();
        if (mig.migrated) {
          D = Store.get();
          UI.toast(I18n.t('guestMigrated', { n: mig.migrated }));
        }
      } catch (ex) {
        UI.toast(Store.errMsg(ex), 'err');
      }
    }
    bootReady = true;
    if (!Store.isGuest() && !D.decks.some(d => d.isOwner)) {
      setTimeout(() => UI.toast(I18n.t('tipNewDeck')), 600);
    }
    if (!location.hash || location.hash === '#/login' || location.hash === '#/signup' || location.hash === '#/guest') {
      location.hash = '#/';
    }
    if (!openProfileEarly || (location.hash || '') !== '#/profile') route();
    if (!navArmed) armNav();
    profileTask.then(() => {
      const h = location.hash || '#/';
      if (h === '#/' || h === '') route();
      else updateAuthUI();
    });
  } catch (e) {
    bootReady = true;
    V().innerHTML = `<div class="empty"><h2>${I18n.t('loadFail')}</h2><p class="muted">${esc(Store.errMsg(e))}</p>
      <p class="muted">${I18n.t('runSchemaHint')}</p>
      <button class="btn" data-act="logout">${I18n.t('logout')}</button></div>`;
  }
}

async function start() {
  if (!Store.configured()) {
    V().innerHTML = `<div class="auth"><h1>Setup needed</h1>
      <div class="card"><p>Open <code>js/config.js</code> and paste your Supabase URL + anon key.</p>
      <ol><li>Create a project at <a href="https://supabase.com" target="_blank" rel="noopener">supabase.com</a></li>
      <li>Run <code>supabase/schema.sql</code> in the SQL Editor</li>
      <li>Copy Project URL and anon key into <code>js/config.js</code></li>
      <li>Enable Email auth (Authentication → Providers)</li>
      <li>Refresh this page</li></ol></div></div>`;
    return;
  }
  try {
    Store.initClient();
    if (location.hash === '#/guest') {
      await startGuest();
      return;
    }
    const redirect = Store.authRedirectParams();
    const session = await Store.getSession();
    Store.onAuthChange(async s => {
      if (!s && !Store.isGuest()) {
        D = { decks: [], cards: [], history: [] };
        updateAuthUI();
        authScreen('login');
      }
    });
    if (redirect.error || redirect.errorCode || (redirect.attempted && !session)) {
      Store.clearPasswordRecovery();
      Store.clearAuthRedirectParams();
      pendingAuthError = I18n.t('resetLinkInvalid');
      updateAuthUI();
      authScreen('login');
      armNav();
      return;
    }
    if (session && (Store.isPasswordRecovery() || redirect.recovery)) {
      Store.markPasswordRecovery();
      Store.clearAuthRedirectParams();
      updateAuthUI();
      showRecoveryPasswordScreen();
      armNav();
      return;
    }
    if (redirect.attempted) Store.clearAuthRedirectParams();
    if (session) await bootApp();
    else {
      updateAuthUI();
      authScreen(location.hash === '#/signup' ? 'signup' : 'login');
      armNav();
    }
  } catch (e) {
    V().innerHTML = `<div class="empty"><h2>Config error</h2><p class="muted">${esc(Store.errMsg(e))}</p></div>`;
  }
}

addEventListener('scroll', () => {
  if (navArmed) scrollByHash.set(location.hash || '#/', window.scrollY);
}, { passive: true });
addEventListener('hashchange', () => {
  const prevHash = lastNavHash;
  if (navArmed) scrollByHash.set(prevHash, window.scrollY);
  const stamped = history.state && typeof history.state.mvDepth === 'number';
  const traversal = navArmed && stamped;
  lastNavHash = location.hash || '#/';
  if (navArmed) {
    if (traversal) navDepth = history.state.mvDepth;
    else {
      navDepth += 1;
      try { history.replaceState({ mvDepth: navDepth }, '', location.href); } catch (_) {}
    }
  }
  statsActivityOpen = false;
  route();
  if (traversal) {
    const y = scrollByHash.get(lastNavHash) || 0;
    restoreScrollY = y;
    requestAnimationFrame(() => {
      scrollTo(0, restoreScrollY || 0);
      restoreScrollY = null;
    });
  } else scrollTo(0, 0);
});
addEventListener('keydown', e => keyHandler && keyHandler(e));
addEventListener('beforeunload', e => {
  if (Store.isGuest() && Store.hasGuestData()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
document.addEventListener('click', e => {
  const back = e.target.closest('[data-app-back]');
  if (back) {
    e.preventDefault();
    goAppBack();
    return;
  }
  const more = e.target.closest('[data-menu]');
  if (more) {
    e.preventDefault();
    const id = more.dataset.menu;
    const menu = document.getElementById('menu-' + id);
    const open = menu && !menu.hidden;
    document.querySelectorAll('.deck-menu').forEach(m => { m.hidden = true; });
    document.querySelectorAll('[data-menu]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    if (menu && !open) {
      menu.hidden = false;
      more.setAttribute('aria-expanded', 'true');
    }
    return;
  }
  if (!e.target.closest('.deck-menu')) {
    document.querySelectorAll('.deck-menu').forEach(m => { m.hidden = true; });
    document.querySelectorAll('[data-menu]').forEach(b => b.setAttribute('aria-expanded', 'false'));
  }
  const b = e.target.closest('[data-act]');
  if (b && acts[b.dataset.act]) acts[b.dataset.act](b.dataset.id);
});
$('#importCardsFile').onchange = e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || !importDeckId) return;
  if (!importFileHandler) return UI.toast(I18n.t('openImportFirst'), 'err');
  importFileHandler(f).then(() => UI.toast(I18n.t('loadedFile', { name: f.name }))).catch(ex => UI.toast(Store.errMsg(ex), 'err'));
};
I18n.bindRefresh(() => {
  I18n.applyNav();
  if (Store.getUser() && Store.isPasswordRecovery()) showRecoveryPasswordScreen();
  else if (Store.getUser()) route();
  else authScreen(location.hash === '#/signup' ? 'signup' : 'login');
});
start();
