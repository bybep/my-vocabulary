/* Theme: light | dark | system + accent palettes + page background */
const Theme = (() => {
  const KEY = 'myVocabulary.theme';
  const ACCENT_KEY = 'myVocabulary.accent';
  const BG_KEY = 'myVocabulary.background';
  const root = document.documentElement;

  const accents = {
    purple: { primary: '#8B72D9', hover: '#765DC6', soft: '#EDE6FF', brand: '#C4B5FD', bg: '#FFF9FC', wash2: '#A5D8FF' },
    cyan: { primary: '#0E9AA7', hover: '#0B7F8A', soft: '#D7F6F8', brand: '#67E8F9', bg: '#F5FCFC', wash2: '#A7F3D0' },
    blue: { primary: '#3B82F6', hover: '#2563EB', soft: '#DBEAFE', brand: '#93C5FD', bg: '#F7FAFF', wash2: '#C4B5FD' },
    peach: { primary: '#E08A6A', hover: '#C97355', soft: '#FFF3EC', brand: '#F5C4AE', bg: '#FFF8F4', wash2: '#FDE68A' },
    matcha: { primary: '#6F9A78', hover: '#5A8263', soft: '#EEF5EF', brand: '#A8C9B0', bg: '#F6FAF7', wash2: '#D9E8C8' },
    rose: { primary: '#B87A8F', hover: '#9E6478', soft: '#F9EEF2', brand: '#E0B0C0', bg: '#FDF8FA', wash2: '#F9A8D4' },
    sky: { primary: '#6B9BB8', hover: '#5789A6', soft: '#EEF4F8', brand: '#A8C8D8', bg: '#F5F8FB', wash2: '#D7E8F2' },
    honey: { primary: '#C9973D', hover: '#A87C2E', soft: '#FFF8E8', brand: '#F0D48A', bg: '#FFFBF3', wash2: '#FDE68A' },
    ink: { primary: '#4A4458', hover: '#363240', soft: '#F7E8EE', brand: '#E8B0C0', bg: '#FBF7F9', wash2: '#F9A8D4' },
    citrus: { primary: '#4F7A28', hover: '#3E6120', soft: '#E7F0DA', brand: '#F08C2E', bg: '#F1F5EC', wash2: '#F08C2E' },
    momiji: { primary: '#B8452F', hover: '#9A3826', soft: '#F6E3DC', brand: '#D98C1F', bg: '#FBF4F0', wash2: '#D98C1F' },
    indigo: { primary: '#2F4B7C', hover: '#243A61', soft: '#D8E1F2', brand: '#E8705A', bg: '#E8EEF8', wash2: '#E8705A' },
    sakura: { primary: '#B23A63', hover: '#943050', soft: '#F8E0E8', brand: '#5F8A6B', bg: '#FDF2F5', wash2: '#5F8A6B' },
    kurumi: { primary: '#7A5236', hover: '#63422B', soft: '#EFE5DA', brand: '#C9822B', bg: '#F8F4EF', wash2: '#C9822B' },
    sumi: { primary: '#2F3437', hover: '#23282B', soft: '#E6E6E2', brand: '#C8413B', bg: '#F4F4F2', wash2: '#C8413B' },
    beni: { primary: '#A8323E', hover: '#8C2933', soft: '#F6DFE1', brand: '#B8860B', bg: '#FCF3F3', wash2: '#B8860B' }
  };
  const accentsDark = {
    purple: { primary: '#BBA7FF', hover: '#CBBEFF', soft: '#38304E', brand: '#C4B5FD', bg: '#17181C', wash2: '#3B82F6' },
    cyan: { primary: '#67E8F9', hover: '#A5F3FC', soft: '#1E3A3F', brand: '#22D3EE', bg: '#17181C', wash2: '#34D399' },
    blue: { primary: '#91CBFF', hover: '#BFDBFE', soft: '#233650', brand: '#60A5FA', bg: '#17181C', wash2: '#C4B5FD' },
    peach: { primary: '#F0B89A', hover: '#F7CDB8', soft: '#3D302C', brand: '#E8A17A', bg: '#17181C', wash2: '#FDE68A' },
    matcha: { primary: '#A3C9AD', hover: '#B8D8C0', soft: '#2A3830', brand: '#7FAF8A', bg: '#17181C', wash2: '#A7F3D0' },
    rose: { primary: '#D9A3B5', hover: '#E6BCC9', soft: '#3A2C34', brand: '#C48B9F', bg: '#17181C', wash2: '#F9A8D4' },
    sky: { primary: '#9BC4D8', hover: '#B5D6E6', soft: '#243640', brand: '#7AAFC8', bg: '#17181C', wash2: '#A5D8FF' },
    honey: { primary: '#E0C06A', hover: '#EBD48A', soft: '#3A3220', brand: '#F0D48A', bg: '#17181C', wash2: '#FDE68A' },
    ink: { primary: '#C9C2D6', hover: '#DED8E8', soft: '#3A2C34', brand: '#E8B0C0', bg: '#17181C', wash2: '#F9A8D4' },
    citrus: { primary: '#B7D57A', hover: '#CBE68A', soft: '#2C3420', brand: '#F08C2E', bg: '#17181C', wash2: '#F08C2E' },
    momiji: { primary: '#F0A090', hover: '#F6B8AC', soft: '#3E2A26', brand: '#E0A24A', bg: '#17181C', wash2: '#D98C1F' },
    indigo: { primary: '#A9BEE6', hover: '#C5D4F0', soft: '#243044', brand: '#F0A090', bg: '#17181C', wash2: '#E8705A' },
    sakura: { primary: '#F0A8C0', hover: '#F6C0D2', soft: '#3E2832', brand: '#8FB89A', bg: '#17181C', wash2: '#5F8A6B' },
    kurumi: { primary: '#E0C2A8', hover: '#EBD4C0', soft: '#3A3028', brand: '#E0A85A', bg: '#17181C', wash2: '#C9822B' },
    sumi: { primary: '#D5D8DC', hover: '#E6E8EB', soft: '#2C3034', brand: '#F0A09C', bg: '#17181C', wash2: '#C8413B' },
    beni: { primary: '#F0A8B0', hover: '#F6C0C6', soft: '#3E282C', brand: '#E0C06A', bg: '#17181C', wash2: '#B8860B' }
  };
  const backgrounds = {
    accent: null,
    white: '#FFFFFF',
    cream: '#FAF6EC',
    sand: '#F5EFE6',
    sky: '#EDF5FB',
    mint: '#EDF8F3',
    lavender: '#F4F1FA',
    peach: '#FDF1EC',
    gray: '#F3F4F6'
  };

  function systemDark() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function resolved(pref) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return systemDark() ? 'dark' : 'light';
  }

  function parseHex(hex) {
    const n = String(hex || '').replace('#', '');
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
  }

  function toHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }

  function luminance(hex) {
    const lin = parseHex(hex).map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrast(a, b) {
    const hi = Math.max(luminance(a), luminance(b));
    const lo = Math.min(luminance(a), luminance(b));
    return (hi + 0.05) / (lo + 0.05);
  }

  function readableInk(color, grounds) {
    const darkGround = grounds.every(bg => luminance(bg) < 0.4);
    let [r, g, b] = parseHex(color);
    let cur = toHex(r, g, b);
    for (let i = 0; i < 28; i++) {
      if (grounds.every(bg => contrast(cur, bg) >= 4.5)) return cur;
      if (darkGround) { r += (255 - r) * 0.12; g += (255 - g) * 0.12; b += (255 - b) * 0.12; }
      else { r *= 0.9; g *= 0.9; b *= 0.9; }
      cur = toHex(r, g, b);
    }
    return darkGround ? '#ECEEF2' : '#1C1824';
  }

  function buttonFg(primary) {
    const light = '#FFFFFF';
    const dark = '#1C1824';
    if (contrast(light, primary) >= 4.5) return light;
    if (contrast(dark, primary) >= 4.5) return dark;
    return contrast(light, primary) >= contrast(dark, primary) ? light : dark;
  }

  function get() {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  }

  function getAccent() {
    const v = localStorage.getItem(ACCENT_KEY);
    return accents[v] ? v : 'purple';
  }

  function getBackground() {
    const v = localStorage.getItem(BG_KEY);
    return Object.prototype.hasOwnProperty.call(backgrounds, v) ? v : 'accent';
  }

  function isAccent(name) { return !!accents[name]; }
  function isBackground(name) { return Object.prototype.hasOwnProperty.call(backgrounds, name); }

  function pageBackground(mode, accentName, bgName) {
    if (mode === 'dark') return '#17181C';
    if (bgName !== 'accent' && backgrounds[bgName]) return backgrounds[bgName];
    return (accents[accentName] || accents.purple).bg;
  }

  function applyAccent(name = getAccent()) {
    if (!accents[name]) name = 'purple';
    const mode = resolved(get());
    const a = (mode === 'dark' ? accentsDark : accents)[name] || accents.purple;
    const bgName = getBackground();
    const bg = pageBackground(mode, name, bgName);
    const surface = mode === 'dark' ? '#1E2026' : '#FFFFFF';
    const ink = readableInk(a.primary, [bg, surface, a.soft]);
    root.dataset.accent = name;
    root.dataset.background = bgName;
    root.style.setProperty('--primary', a.primary);
    root.style.setProperty('--primary-hover', a.hover);
    root.style.setProperty('--primary-soft', a.soft);
    root.style.setProperty('--primary-ink', ink);
    root.style.setProperty('--lavender', a.brand);
    root.style.setProperty('--border-focus', ink);
    root.style.setProperty('--background', bg);
    root.style.setProperty('--surface', surface);
    root.style.setProperty('--wash-1', a.brand);
    root.style.setProperty('--wash-2', a.wash2);
    root.style.setProperty('--wash-3', a.soft);
    root.style.setProperty('--btn-primary-fg', buttonFg(a.primary));
    root.style.setProperty('--festive', mode === 'dark' ? '#FF8A84' : '#C8413B');
    if (mode === 'light') {
      root.style.setProperty('--surface-secondary', `color-mix(in srgb, ${bg} 88%, #1C1824 6%)`);
      root.style.setProperty('--surface-hover', `color-mix(in srgb, ${bg} 80%, #1C1824 8%)`);
      root.style.setProperty('--border', bg.toUpperCase() === '#FFFFFF' ? '#D5D0DA' : `color-mix(in srgb, ${bg} 72%, #1C1824 16%)`);
    }
    document.querySelectorAll('[data-accent-opt]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.accentOpt === name ? 'true' : 'false');
    });
    document.querySelectorAll('[data-bg-opt]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.bgOpt === bgName ? 'true' : 'false');
    });
  }

  function setAccent(name) {
    if (!accents[name]) name = 'purple';
    localStorage.setItem(ACCENT_KEY, name);
    applyAccent(name);
  }

  function setBackground(name) {
    if (!isBackground(name)) name = 'accent';
    localStorage.setItem(BG_KEY, name);
    applyAccent(getAccent());
  }

  function apply(pref = get()) {
    const mode = resolved(pref);
    root.dataset.theme = mode;
    root.dataset.festive = new Date().getMonth() === 11 ? 'december' : '';
    root.style.colorScheme = mode;
    if (mode === 'dark') {
      root.style.setProperty('--text-primary', '#ECEEF2');
      root.style.setProperty('--text-secondary', '#C5C9D1');
      root.style.setProperty('--text-muted', '#A7ADB8');
      root.style.setProperty('--surface-secondary', '#25272E');
      root.style.setProperty('--surface-hover', '#2C2E36');
      root.style.setProperty('--border', '#3A3D46');
    } else {
      root.style.setProperty('--text-primary', '#1C1824');
      root.style.setProperty('--text-secondary', '#4F485C');
      root.style.setProperty('--text-muted', '#5C5468');
    }
    document.querySelectorAll('[data-theme-opt]').forEach(btn => {
      const on = btn.dataset.themeOpt === pref;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    applyAccent(getAccent());
    if (typeof applySeasonEffects === 'function') applySeasonEffects();
  }

  function set(pref) {
    localStorage.setItem(KEY, pref);
    apply(pref);
  }

  let chosenTheme = null;
  let chosenAccent = null;
  let chosenBackground = null;
  let saveTicket = 0;

  function persistAppearance() {
    if (typeof Store === 'undefined' || !Store.getUser?.() || Store.isGuest() || typeof Store.updateAppearance !== 'function') {
      chosenTheme = null;
      chosenAccent = null;
      chosenBackground = null;
      return;
    }
    const ticket = ++saveTicket;
    const theme = chosenTheme || get();
    const accentColor = chosenAccent || getAccent();
    const backgroundColor = chosenBackground || getBackground();
    Store.updateAppearance({ theme, accentColor, backgroundColor }).then(profile => {
      if (ticket !== saveTicket) return;
      chosenTheme = null;
      chosenAccent = null;
      chosenBackground = null;
      if (typeof setCurrentProfile === 'function') setCurrentProfile(profile);
    }).catch(err => {
      if (typeof UI !== 'undefined') UI.toast(Store.errMsg(err), 'err');
    });
  }

  function chooseTheme(pref) {
    if (pref !== 'light' && pref !== 'dark' && pref !== 'system') return;
    chosenTheme = pref;
    set(pref);
    persistAppearance();
  }

  function chooseAccent(name) {
    if (!accents[name]) name = 'purple';
    chosenAccent = name;
    setAccent(name);
    persistAppearance();
  }

  function chooseBackground(name) {
    if (!isBackground(name)) name = 'accent';
    chosenBackground = name;
    setBackground(name);
    persistAppearance();
  }

  function bind() {
    document.addEventListener('click', e => {
      const themeBtn = e.target.closest('[data-theme-opt]');
      if (themeBtn) chooseTheme(themeBtn.dataset.themeOpt);
      const accentBtn = e.target.closest('[data-accent-opt]');
      if (accentBtn) chooseAccent(accentBtn.dataset.accentOpt);
      const bgBtn = e.target.closest('[data-bg-opt]');
      if (bgBtn) chooseBackground(bgBtn.dataset.bgOpt);
    });
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (get() === 'system') apply('system');
      });
    }
  }

  function applyPrefs(p = {}) {
    const theme = chosenTheme || p.theme;
    const accent = chosenAccent || p.accent_color || p.accentColor;
    const background = chosenBackground || p.background_color || p.backgroundColor;
    if (theme) set(theme);
    if (accent) setAccent(accent);
    if (background) setBackground(background);
    if (p.ui_language || p.uiLanguage) I18n.set(p.ui_language || p.uiLanguage, { refresh: false });
  }

  function reconcileProfile(p = {}) {
    const storedTheme = localStorage.getItem(KEY);
    const storedAccent = localStorage.getItem(ACCENT_KEY);
    const storedBackground = localStorage.getItem(BG_KEY);
    const profileTheme = p.theme || 'system';
    const profileAccent = p.accent_color || p.accentColor || 'purple';
    const profileBackground = p.background_color || p.backgroundColor || 'accent';
    const theme = chosenTheme || (
      profileTheme === 'system' && (storedTheme === 'light' || storedTheme === 'dark')
        ? storedTheme
        : profileTheme
    );
    const accent = chosenAccent || (
      profileAccent === 'purple' && storedAccent && accents[storedAccent] && storedAccent !== 'purple'
        ? storedAccent
        : profileAccent
    );
    const background = chosenBackground || (
      profileBackground === 'accent' && storedBackground && isBackground(storedBackground) && storedBackground !== 'accent'
        ? storedBackground
        : profileBackground
    );
    set(theme);
    setAccent(accent);
    setBackground(background);
    if (theme !== profileTheme || accent !== profileAccent || background !== profileBackground) {
      chosenTheme = theme;
      chosenAccent = accent;
      chosenBackground = background;
      persistAppearance();
    }
    if (p.ui_language || p.uiLanguage) I18n.set(p.ui_language || p.uiLanguage, { refresh: false });
  }

  apply(get());

  return {
    get, set, apply, bind, getAccent, setAccent, applyAccent, getBackground, setBackground,
    isAccent, isBackground, applyPrefs, chooseTheme, chooseAccent, chooseBackground, reconcileProfile
  };
})();
