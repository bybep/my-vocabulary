/* Theme: light | dark | system + accent palettes */
const Theme = (() => {
  const KEY = 'myVocabulary.theme';
  const ACCENT_KEY = 'myVocabulary.accent';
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
    citrus: { primary: '#8BB04A', hover: '#729438', soft: '#F5FAE8', brand: '#C5E07A', bg: '#F8FBF2', wash2: '#FDE68A' }
  };
  const accentsDark = {
    purple: { primary: '#BBA7FF', hover: '#CBBEFF', soft: '#38304E', brand: '#C4B5FD', bg: '#171522', wash2: '#3B82F6' },
    cyan: { primary: '#67E8F9', hover: '#A5F3FC', soft: '#1E3A3F', brand: '#22D3EE', bg: '#121A1C', wash2: '#34D399' },
    blue: { primary: '#91CBFF', hover: '#BFDBFE', soft: '#233650', brand: '#60A5FA', bg: '#141824', wash2: '#C4B5FD' },
    peach: { primary: '#F0B89A', hover: '#F7CDB8', soft: '#3D302C', brand: '#E8A17A', bg: '#1C1714', wash2: '#FDE68A' },
    matcha: { primary: '#A3C9AD', hover: '#B8D8C0', soft: '#2A3830', brand: '#7FAF8A', bg: '#141A16', wash2: '#A7F3D0' },
    rose: { primary: '#D9A3B5', hover: '#E6BCC9', soft: '#3A2C34', brand: '#C48B9F', bg: '#1A1418', wash2: '#F9A8D4' },
    sky: { primary: '#9BC4D8', hover: '#B5D6E6', soft: '#243640', brand: '#7AAFC8', bg: '#12181C', wash2: '#A5D8FF' },
    honey: { primary: '#E0C06A', hover: '#EBD48A', soft: '#3A3220', brand: '#F0D48A', bg: '#1A1710', wash2: '#FDE68A' },
    ink: { primary: '#C9C2D6', hover: '#DED8E8', soft: '#3A2C34', brand: '#E8B0C0', bg: '#16141A', wash2: '#F9A8D4' },
    citrus: { primary: '#B8D66A', hover: '#CBE68A', soft: '#2C3420', brand: '#C5E07A', bg: '#151810', wash2: '#FDE68A' }
  };

  function systemDark() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function resolved(pref) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return systemDark() ? 'dark' : 'light';
  }

  function get() {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  }

  function getAccent() {
    const v = localStorage.getItem(ACCENT_KEY);
    return accents[v] ? v : 'purple';
  }

  function applyAccent(name = getAccent()) {
    const mode = resolved(get());
    const a = (mode === 'dark' ? accentsDark : accents)[name] || accents.purple;
    root.dataset.accent = name;
    root.style.setProperty('--primary', a.primary);
    root.style.setProperty('--primary-hover', a.hover);
    root.style.setProperty('--primary-soft', a.soft);
    root.style.setProperty('--lavender', a.brand);
    root.style.setProperty('--border-focus', a.primary);
    root.style.setProperty('--background', a.bg);
    root.style.setProperty('--wash-1', a.brand);
    root.style.setProperty('--wash-2', a.wash2);
    root.style.setProperty('--wash-3', a.soft);
    document.querySelectorAll('[data-accent-opt]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.accentOpt === name ? 'true' : 'false');
    });
  }

  function setAccent(name) {
    if (!accents[name]) name = 'purple';
    localStorage.setItem(ACCENT_KEY, name);
    applyAccent(name);
  }

  function apply(pref = get()) {
    const mode = resolved(pref);
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    document.querySelectorAll('[data-theme-opt]').forEach(btn => {
      const on = btn.dataset.themeOpt === pref;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    applyAccent(getAccent());
  }

  function set(pref) {
    localStorage.setItem(KEY, pref);
    apply(pref);
  }

  let chosenTheme = null;
  let chosenAccent = null;
  let saveTicket = 0;

  function persistAppearance() {
    if (typeof Store === 'undefined' || !Store.getUser?.() || Store.isGuest() || typeof Store.updateAppearance !== 'function') {
      chosenTheme = null;
      chosenAccent = null;
      return;
    }
    const ticket = ++saveTicket;
    const theme = chosenTheme || get();
    const accentColor = chosenAccent || getAccent();
    Store.updateAppearance({ theme, accentColor }).then(profile => {
      if (ticket !== saveTicket) return;
      chosenTheme = null;
      chosenAccent = null;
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

  function bind() {
    document.addEventListener('click', e => {
      const themeBtn = e.target.closest('[data-theme-opt]');
      if (themeBtn) chooseTheme(themeBtn.dataset.themeOpt);
      const accentBtn = e.target.closest('[data-accent-opt]');
      if (accentBtn) chooseAccent(accentBtn.dataset.accentOpt);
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
    if (theme) set(theme);
    if (accent) setAccent(accent);
    // Do not refresh whole app here — Profile render already applies language
    if (p.ui_language || p.uiLanguage) I18n.set(p.ui_language || p.uiLanguage, { refresh: false });
  }

  function reconcileProfile(p = {}) {
    const storedTheme = localStorage.getItem(KEY);
    const storedAccent = localStorage.getItem(ACCENT_KEY);
    const profileTheme = p.theme || 'system';
    const profileAccent = p.accent_color || p.accentColor || 'purple';
    // Sidebar used to save only on this device. If the account is still the default,
    // keep the local choice and write it back so reload does not flip to light.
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
    set(theme);
    setAccent(accent);
    if (theme !== profileTheme || accent !== profileAccent) {
      chosenTheme = theme;
      chosenAccent = accent;
      persistAppearance();
    }
    if (p.ui_language || p.uiLanguage) I18n.set(p.ui_language || p.uiLanguage, { refresh: false });
  }

  return { get, set, apply, bind, getAccent, setAccent, applyAccent, applyPrefs, chooseTheme, chooseAccent, reconcileProfile };
})();
