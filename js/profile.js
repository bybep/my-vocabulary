/* Profile page — personal info, learning prefs, security, appearance */
const ProfilePage = (() => {
  const LANGS = ['English', 'Japanese', 'Vietnamese', 'Korean', 'Chinese', 'French', 'German', 'Spanish'];
  const COUNTRIES = ['Vietnam', 'Japan', 'United States', 'United Kingdom', 'Korea', 'China', 'Other'];

  let profile = null;
  let pendingAvatarFile = null;
  let speechVoicesHandler = null;

  function emailVerified() {
    const u = Store.getUser();
    return !!(u && (u.email_confirmed_at || u.confirmed_at));
  }

  function avatarHtml(url, name) {
    if (url) return `<img id="avatarPreview" class="avatar-img" src="${UI.esc(url)}" alt="Avatar">`;
    const initial = (name || 'U').trim().charAt(0).toUpperCase() || 'U';
    return `<div id="avatarPreview" class="avatar-fallback" aria-hidden="true">${UI.esc(initial)}</div>`;
  }

  function profileFormBusy() {
    const fm = document.querySelector('#profileForm');
    return !!(fm && fm.contains(document.activeElement));
  }

  async function refreshProfile() {
    try {
      const fresh = await Store.getProfile();
      if ((location.hash || '') !== '#/profile') return;
      if (profileFormBusy()) {
        profile = fresh;
        if (typeof setCurrentProfile === 'function') setCurrentProfile(fresh);
        return;
      }
      if (JSON.stringify(fresh) !== JSON.stringify(profile)) paintProfile(fresh);
    } catch (_) { /* keep the cached profile on screen */ }
  }

  async function render() {
    const V = () => document.querySelector('#view');
    const cached = typeof Store.peekProfile === 'function' ? Store.peekProfile() : null;
    if (cached) {
      paintProfile(cached);
      if (!Store.isGuest()) refreshProfile();
      return;
    }
    V().innerHTML = `<p class="muted">${I18n.t('loadingProfile')}</p>`;
    try {
      profile = await Store.getProfile();
    } catch (e) {
      V().innerHTML = `<div class="empty"><h2>${I18n.t('loadProfileFail')}</h2>
        <p class="muted">${UI.esc(Store.errMsg(e))}</p>
        <p class="muted">${I18n.t('runProfileHint')}</p></div>`;
      return;
    }
    paintProfile(profile);
  }

  function paintProfile(next) {
    const V = () => document.querySelector('#view');
    profile = next;
    if (typeof setCurrentProfile === 'function') setCurrentProfile(profile);
    // Theme/accent only — do NOT reset language from DB (would undo EN/JA selection)
    Theme.reconcileProfile({
      theme: profile.theme,
      accent_color: profile.accentColor,
      background_color: profile.backgroundColor
    });
    if (typeof reconcileSeasonProfile === 'function') reconcileSeasonProfile(profile);
    if (typeof Speech !== 'undefined') Speech.reconcile(profile);
    I18n.applyNav();

    const p = profile;
    const speech = typeof Speech !== 'undefined' ? Speech.prefs() : { voice: '', enAccent: 'en-US', rate: 1, autoRead: false };
    const learn = new Set(p.learningLanguages || []);
    const verified = emailVerified();
    const currentLang = I18n.get(); // UI language currently in use (localStorage)

    const t = (k) => I18n.t(k);
    const guest = Store.isGuest();
    const logoutIcon = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`;

    V().innerHTML = `
    <div class="welcome"><div>
      <h1>${t('profileTitle')}</h1>
      <p class="muted">${guest ? t('guestProfileHint') : t('profileHint')}</p>
    </div></div>

    <form id="profileForm" class="profile" novalidate>
      <section class="card profile-sec"${guest ? ' hidden' : ''}>
        <h2>${t('sectionPersonal')}</h2>
        <div class="avatar-row">
          ${avatarHtml(p.avatarUrl, p.fullName || p.username)}
          <div>
            <label class="btn ghost image-file-btn" id="pickAvatar">${t('uploadAvatar')}
              <input type="file" id="avatarFile" class="image-file-input" accept="image/*" aria-label="${t('uploadAvatar')}">
            </label>
            <p class="muted"><small>${t('avatarHint')}</small></p>
          </div>
        </div>
        <div class="form-grid">
          <label>${t('fullName')} *<input name="fullName" ${guest ? '' : 'required'} value="${UI.esc(p.fullName)}" placeholder="${UI.esc(t('fullName'))}"></label>
          <label>${t('username')} *<input name="username" ${guest ? '' : 'required'} value="${UI.esc(p.username)}" placeholder="unique_username" pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or _"></label>
          <label>${t('email')} *<input type="email" name="email" ${guest ? '' : 'required'} value="${UI.esc(p.email || Store.getUser()?.email || '')}" autocomplete="email"></label>
          <label>${t('country')}
            <select name="country">
              <option value="">${t('selectCountry')}</option>
              ${COUNTRIES.map(c => `<option value="${UI.esc(c)}"${p.country === c ? ' selected' : ''}>${UI.esc(c)}</option>`).join('')}
            </select>
          </label>
          <label class="full">${t('bio')}<textarea name="bio" rows="3" placeholder="${UI.esc(t('bioPlaceholder'))}">${UI.esc(p.bio)}</textarea></label>
        </div>
      </section>

      <section class="card profile-sec"${guest ? ' hidden' : ''}>
        <h2>${t('sectionLearning')}</h2>
        <div class="form-grid">
          <label>${t('nativeLang')}
            <select name="nativeLanguage">
              ${LANGS.map(l => `<option${p.nativeLanguage === l ? ' selected' : ''}>${l}</option>`).join('')}
            </select>
          </label>
          <label>${t('preferredMode')}
            <select name="preferredMode">
              <option value="flashcards"${p.preferredMode === 'flashcards' ? ' selected' : ''}>${t('flashcards')}</option>
              <option value="quiz"${p.preferredMode === 'quiz' ? ' selected' : ''}>${t('quiz')}</option>
            </select>
          </label>
          <fieldset class="full lang-multi">
            <legend>${t('learningLangs')}</legend>
            <div class="chip-grid">
              ${LANGS.map(l => `<label class="chip"><input type="checkbox" name="learningLanguages" value="${UI.esc(l)}"${learn.has(l) ? ' checked' : ''}> ${UI.esc(l)}</label>`).join('')}
            </div>
          </fieldset>
        </div>
      </section>

      <section class="card profile-sec">
        <h2>${t('sectionSecurity')}</h2>
        ${guest ? `<p class="muted">${t('guestProfileHint')}</p>
        <div class="row" style="margin-top:12px">
          <button type="button" class="btn" id="guestGoSignup">${t('signInToSave')}</button>
        </div>` : `
        <p>${t('emailVerification')}
          <span class="tag ${verified ? 'pub' : 'shared'}">${verified ? t('verified') : t('notVerified')}</span>
        </p>
        <div class="form-grid">
          <label>${t('newPassword')}
            <div class="pw-wrap">
              <input type="password" name="newPassword" id="newPassword" autocomplete="new-password" placeholder="${UI.esc(t('leaveBlankPw'))}">
              <button type="button" class="pw-toggle" data-pw="newPassword" aria-label="${I18n.t('showPassword')}" aria-pressed="false">${typeof iconEye !== 'undefined' ? iconEye : '👁'}</button>
            </div>
          </label>
          <label>${t('confirmNewPassword')}
            <div class="pw-wrap">
              <input type="password" name="confirmPassword" id="confirmPassword" autocomplete="new-password" placeholder="${UI.esc(t('confirmNewPwPh'))}">
              <button type="button" class="pw-toggle" data-pw="confirmPassword" aria-label="${I18n.t('showPassword')}" aria-pressed="false">${typeof iconEye !== 'undefined' ? iconEye : '👁'}</button>
            </div>
          </label>
        </div>
        <div id="pwRulesProfile" class="pw-rules muted"><small>${t('pwHintChange')}</small></div>
        <div class="row" style="margin-top:12px">
          <button type="button" class="btn danger" id="deleteAccount">${t('deleteAccount')}</button>
        </div>`}
      </section>

      <section class="card profile-sec mobile-only-tools">
        <h2>${t('quickTools')}</h2>
        <div class="acts mobile-tools-acts">
          <button class="btn ghost" data-act="seed" type="button">${t('sampleDecks')}</button>
          <button class="btn outline" data-act="export" type="button">${t('export')}</button>
          ${guest ? `<button class="btn" data-act="goAuth" type="button">${t('signInSignUp')}</button>` : ''}
        </div>
        <p class="muted" style="margin:10px 0 6px">${t('theme')}</p>
        <div class="theme-switch" role="group" aria-label="${t('theme')}">
          <button type="button" data-theme-opt="light" aria-pressed="${p.theme === 'light'}" title="${t('light')}">☀️ ${t('light')}</button>
          <button type="button" data-theme-opt="dark" aria-pressed="${p.theme === 'dark'}" title="${t('dark')}">🌙 ${t('dark')}</button>
          <button type="button" data-theme-opt="system" aria-pressed="${p.theme === 'system'}" title="${t('auto')}">💻 ${t('auto')}</button>
        </div>
      </section>

      <section class="card profile-sec">
        <h2>${t('sectionAppearance')}</h2>
        <div class="form-grid">
          <label>${t('theme')}
            <select name="theme">
              <option value="light"${p.theme === 'light' ? ' selected' : ''}>${t('light')}</option>
              <option value="dark"${p.theme === 'dark' ? ' selected' : ''}>${t('dark')}</option>
              <option value="system"${p.theme === 'system' ? ' selected' : ''}>${t('auto')}</option>
            </select>
          </label>
          <label>${t('accentColor')}
            <select name="accentColor">
              <option value="purple"${p.accentColor === 'purple' ? ' selected' : ''}>${t('purple')}</option>
              <option value="cyan"${p.accentColor === 'cyan' ? ' selected' : ''}>${t('cyan')}</option>
              <option value="blue"${p.accentColor === 'blue' ? ' selected' : ''}>${t('blue')}</option>
              <option value="peach"${p.accentColor === 'peach' ? ' selected' : ''}>${t('peach')}</option>
              <option value="matcha"${p.accentColor === 'matcha' ? ' selected' : ''}>${t('matcha')}</option>
              <option value="rose"${p.accentColor === 'rose' ? ' selected' : ''}>${t('rose')}</option>
              <option value="sky"${p.accentColor === 'sky' ? ' selected' : ''}>${t('sky')}</option>
              <option value="honey"${p.accentColor === 'honey' ? ' selected' : ''}>${t('honey')}</option>
              <option value="ink"${p.accentColor === 'ink' ? ' selected' : ''}>${t('ink')}</option>
              <option value="citrus"${p.accentColor === 'citrus' ? ' selected' : ''}>${t('citrus')}</option>
              <option value="momiji"${p.accentColor === 'momiji' ? ' selected' : ''}>${t('momiji')}</option>
              <option value="indigo"${p.accentColor === 'indigo' ? ' selected' : ''}>${t('indigo')}</option>
              <option value="sakura"${p.accentColor === 'sakura' ? ' selected' : ''}>${t('sakura')}</option>
              <option value="kurumi"${p.accentColor === 'kurumi' ? ' selected' : ''}>${t('kurumi')}</option>
              <option value="sumi"${p.accentColor === 'sumi' ? ' selected' : ''}>${t('sumi')}</option>
              <option value="beni"${p.accentColor === 'beni' ? ' selected' : ''}>${t('beni')}</option>
            </select>
          </label>
          <label>${t('backgroundColor')}
            <select name="backgroundColor">
              <option value="accent"${(p.backgroundColor || 'accent') === 'accent' ? ' selected' : ''}>${t('bgAccent')}</option>
              <option value="white"${p.backgroundColor === 'white' ? ' selected' : ''}>${t('bgWhite')}</option>
              <option value="cream"${p.backgroundColor === 'cream' ? ' selected' : ''}>${t('bgCream')}</option>
              <option value="sand"${p.backgroundColor === 'sand' ? ' selected' : ''}>${t('bgSand')}</option>
              <option value="sky"${p.backgroundColor === 'sky' ? ' selected' : ''}>${t('bgSky')}</option>
              <option value="mint"${p.backgroundColor === 'mint' ? ' selected' : ''}>${t('bgMint')}</option>
              <option value="lavender"${p.backgroundColor === 'lavender' ? ' selected' : ''}>${t('bgLavender')}</option>
              <option value="peach"${p.backgroundColor === 'peach' ? ' selected' : ''}>${t('bgPeach')}</option>
              <option value="gray"${p.backgroundColor === 'gray' ? ' selected' : ''}>${t('bgGray')}</option>
            </select>
          </label>
          <label>${t('uiLanguage')}
            <select name="uiLanguage" id="uiLanguage">
              <option value="en"${currentLang === 'en' ? ' selected' : ''}>${t('english')}</option>
              <option value="vi"${currentLang === 'vi' ? ' selected' : ''}>${t('vietnamese')}</option>
              <option value="ja"${currentLang === 'ja' ? ' selected' : ''}>${t('japanese')}</option>
            </select>
          </label>
        </div>
        <div class="season-switch-row">
          <label class="season-switch" for="seasonEffects">
            <span class="season-switch-copy">
              <strong>${t('seasonEffects')}</strong>
              <small>${t('seasonEffectsHint')}</small>
            </span>
            <input type="checkbox" role="switch" id="seasonEffects" ${(typeof seasonEffectsEnabled !== 'function' || seasonEffectsEnabled()) ? 'checked' : ''} aria-checked="${(typeof seasonEffectsEnabled !== 'function' || seasonEffectsEnabled()) ? 'true' : 'false'}">
          </label>
          <p class="muted season-reduced" id="seasonEffectsReduced"${window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? '' : ' hidden'}>${t('seasonEffectsReduced')}</p>
        </div>
        <div class="season-switch-row">
          <label class="season-switch" for="pitchAccentToggle">
            <span class="season-switch-copy">
              <strong>${t('pitchToggle')}</strong>
              <small>${t('pitchToggleHint')}</small>
            </span>
            <input type="checkbox" role="switch" id="pitchAccentToggle" ${(typeof Pitch === 'undefined' || Pitch.visible()) ? 'checked' : ''} aria-checked="${(typeof Pitch === 'undefined' || Pitch.visible()) ? 'true' : 'false'}">
          </label>
          <p class="muted pitch-credit">${t('pitchCredit')} <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a> · <a href="https://github.com/mifunetoshiro/kanjium" target="_blank" rel="noopener noreferrer">Kanjium</a></p>
          <p class="muted pitch-credit">${t('exampleDictCredit')} <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project" target="_blank" rel="noopener noreferrer">JMdict / EDRDG</a> (CC BY-SA 4.0) · <a href="https://tatoeba.org" target="_blank" rel="noopener noreferrer">Tatoeba</a> (CC BY 2.0 FR).</p>
        </div>
        <div class="form-grid speech-prefs">
          <label>${t('speechVoice')}
            <select name="speechVoice" id="speechVoice">
              <option value="">${t('speechVoiceAuto')}</option>
              ${speech.voice ? `<option value="${UI.esc(speech.voice)}" selected>${UI.esc(speech.voice)}</option>` : ''}
            </select>
            <small class="muted">${t('speechVoiceHint')}</small>
          </label>
          <label>${t('speechEnAccent')}
            <select name="speechEnAccent" id="speechEnAccent">
              <option value="en-US"${speech.enAccent !== 'en-GB' ? ' selected' : ''}>${t('speechEnUs')}</option>
              <option value="en-GB"${speech.enAccent === 'en-GB' ? ' selected' : ''}>${t('speechEnGb')}</option>
            </select>
            <small class="muted">${t('speechEnAccentHint')}</small>
          </label>
          <label>${t('speechRate')}
            <select name="speechRate" id="speechRate">
              <option value="0.75"${speech.rate === 0.75 ? ' selected' : ''}>${t('speechRate075')}</option>
              <option value="1"${speech.rate !== 0.75 ? ' selected' : ''}>${t('speechRate1')}</option>
            </select>
          </label>
        </div>
        <p class="muted" id="speechNoVoice" hidden>${t('speechNoVoice')}</p>
        <div class="season-switch-row">
          <label class="season-switch" for="speechAutoRead">
            <span class="season-switch-copy">
              <strong>${t('speechAutoRead')}</strong>
              <small>${t('speechAutoReadHint')}</small>
            </span>
            <input type="checkbox" role="switch" id="speechAutoRead" ${speech.autoRead ? 'checked' : ''} aria-checked="${speech.autoRead ? 'true' : 'false'}">
          </label>
        </div>
        <div class="accent-preview" role="group" aria-label="Accent preview">
          <button type="button" class="accent-dot purple" data-accent-opt="purple" aria-label="${t('purple')}" aria-pressed="${p.accentColor === 'purple'}"></button>
          <button type="button" class="accent-dot cyan" data-accent-opt="cyan" aria-label="${t('cyan')}" aria-pressed="${p.accentColor === 'cyan'}"></button>
          <button type="button" class="accent-dot blue" data-accent-opt="blue" aria-label="${t('blue')}" aria-pressed="${p.accentColor === 'blue'}"></button>
          <button type="button" class="accent-dot peach" data-accent-opt="peach" aria-label="${t('peach')}" aria-pressed="${p.accentColor === 'peach'}"></button>
          <button type="button" class="accent-dot matcha" data-accent-opt="matcha" aria-label="${t('matcha')}" aria-pressed="${p.accentColor === 'matcha'}"></button>
          <button type="button" class="accent-dot rose" data-accent-opt="rose" aria-label="${t('rose')}" aria-pressed="${p.accentColor === 'rose'}"></button>
          <button type="button" class="accent-dot sky" data-accent-opt="sky" aria-label="${t('sky')}" aria-pressed="${p.accentColor === 'sky'}"></button>
          <button type="button" class="accent-dot honey" data-accent-opt="honey" aria-label="${t('honey')}" aria-pressed="${p.accentColor === 'honey'}"></button>
          <button type="button" class="accent-dot ink" data-accent-opt="ink" aria-label="${t('ink')}" aria-pressed="${p.accentColor === 'ink'}"></button>
          <button type="button" class="accent-dot citrus" data-accent-opt="citrus" aria-label="${t('citrus')}" aria-pressed="${p.accentColor === 'citrus'}"></button>
          <button type="button" class="accent-dot momiji" data-accent-opt="momiji" aria-label="${t('momiji')}" aria-pressed="${p.accentColor === 'momiji'}"></button>
          <button type="button" class="accent-dot indigo" data-accent-opt="indigo" aria-label="${t('indigo')}" aria-pressed="${p.accentColor === 'indigo'}"></button>
          <button type="button" class="accent-dot sakura" data-accent-opt="sakura" aria-label="${t('sakura')}" aria-pressed="${p.accentColor === 'sakura'}"></button>
          <button type="button" class="accent-dot kurumi" data-accent-opt="kurumi" aria-label="${t('kurumi')}" aria-pressed="${p.accentColor === 'kurumi'}"></button>
          <button type="button" class="accent-dot sumi" data-accent-opt="sumi" aria-label="${t('sumi')}" aria-pressed="${p.accentColor === 'sumi'}"></button>
          <button type="button" class="accent-dot beni" data-accent-opt="beni" aria-label="${t('beni')}" aria-pressed="${p.accentColor === 'beni'}"></button>
        </div>
        <div class="bg-preview" role="group" aria-label="${t('backgroundColor')}">
          <button type="button" class="bg-dot accent" data-bg-opt="accent" aria-label="${t('bgAccent')}" aria-pressed="${(p.backgroundColor || 'accent') === 'accent'}"></button>
          <button type="button" class="bg-dot white" data-bg-opt="white" aria-label="${t('bgWhite')}" aria-pressed="${p.backgroundColor === 'white'}"></button>
          <button type="button" class="bg-dot cream" data-bg-opt="cream" aria-label="${t('bgCream')}" aria-pressed="${p.backgroundColor === 'cream'}"></button>
          <button type="button" class="bg-dot sand" data-bg-opt="sand" aria-label="${t('bgSand')}" aria-pressed="${p.backgroundColor === 'sand'}"></button>
          <button type="button" class="bg-dot sky" data-bg-opt="sky" aria-label="${t('bgSky')}" aria-pressed="${p.backgroundColor === 'sky'}"></button>
          <button type="button" class="bg-dot mint" data-bg-opt="mint" aria-label="${t('bgMint')}" aria-pressed="${p.backgroundColor === 'mint'}"></button>
          <button type="button" class="bg-dot lavender" data-bg-opt="lavender" aria-label="${t('bgLavender')}" aria-pressed="${p.backgroundColor === 'lavender'}"></button>
          <button type="button" class="bg-dot peach" data-bg-opt="peach" aria-label="${t('bgPeach')}" aria-pressed="${p.backgroundColor === 'peach'}"></button>
          <button type="button" class="bg-dot gray" data-bg-opt="gray" aria-label="${t('bgGray')}" aria-pressed="${p.backgroundColor === 'gray'}"></button>
        </div>
      </section>

      <p class="err" id="profileErr" role="alert"></p>
      <div class="profile-footer">
        <button type="button" class="profile-logout" data-act="logout">${logoutIcon}<span>${t('logout')}</span></button>
        <span class="profile-footer-sep" aria-hidden="true"></span>
        <button class="btn profile-save" type="submit">${t('save')}</button>
      </div>
    </form>`;

    bind();
  }

  function readForm(fm) {
    const fd = new FormData(fm);
    const learningLanguages = [...fm.querySelectorAll('input[name="learningLanguages"]:checked')].map(x => x.value);
    return {
      fullName: String(fd.get('fullName') || '').trim(),
      username: String(fd.get('username') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      bio: String(fd.get('bio') || '').trim(),
      country: String(fd.get('country') || '').trim(),
      nativeLanguage: String(fd.get('nativeLanguage') || 'Vietnamese'),
      learningLanguages,
      preferredMode: String(fd.get('preferredMode') || 'flashcards'),
      theme: String(fd.get('theme') || 'system'),
      accentColor: String(fd.get('accentColor') || 'purple'),
      backgroundColor: String(fd.get('backgroundColor') || 'accent'),
      uiLanguage: String(fd.get('uiLanguage') || 'en'),
      seasonEffects: typeof seasonEffectsEnabled === 'function' ? seasonEffectsEnabled() : true,
      showPitchAccent: typeof Pitch !== 'undefined' ? Pitch.visible() : true,
      speechVoice: typeof Speech !== 'undefined' ? Speech.prefs().voice : '',
      speechEnAccent: typeof Speech !== 'undefined' ? Speech.prefs().enAccent : 'en-US',
      speechRate: typeof Speech !== 'undefined' ? Speech.prefs().rate : 1,
      speechAutoRead: typeof Speech !== 'undefined' ? Speech.prefs().autoRead : false,
      newPassword: String(fd.get('newPassword') || ''),
      confirmPassword: String(fd.get('confirmPassword') || '')
    };
  }

  function validate(v) {
    if (Store.isGuest()) return null;
    if (!v.fullName) return I18n.t('fullNameRequired');
    if (!v.username || v.username.length < 3) return I18n.t('usernameMin');
    if (!/^[A-Za-z0-9_]+$/.test(v.username)) return I18n.t('usernameChars');
    if (!v.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return I18n.t('emailInvalid');
    if (v.newPassword) {
      if (typeof passwordValid === 'function' && !passwordValid(v.newPassword)) {
        return I18n.t('newPasswordWeak');
      }
      if (v.newPassword !== v.confirmPassword) return I18n.t('passwordMismatch');
    }
    return null;
  }

  function bind() {
    const fm = document.querySelector('#profileForm');
    const err = document.querySelector('#profileErr');
    if (typeof bindPasswordToggles === 'function') bindPasswordToggles(fm);

    const goSignup = document.querySelector('#guestGoSignup');
    if (goSignup) {
      goSignup.onclick = () => {
        if (typeof leaveGuestToAuth === 'function') leaveGuestToAuth('signup');
      };
    }

    const avatarFile = document.querySelector('#avatarFile');
    if (avatarFile) avatarFile.onchange = e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      pendingAvatarFile = file;
      const url = URL.createObjectURL(file);
      const box = document.querySelector('#avatarPreview');
      if (box) {
        const img = document.createElement('img');
        img.id = 'avatarPreview';
        img.className = 'avatar-img';
        img.alt = 'Avatar';
        img.src = url;
        box.replaceWith(img);
      }
      UI.toast(I18n.t('avatarReady'));
    };

    document.querySelectorAll('[data-accent-opt]').forEach(btn => {
      btn.onclick = () => {
        const sel = fm.querySelector('[name="accentColor"]');
        if (sel) sel.value = btn.dataset.accentOpt;
      };
    });
    document.querySelectorAll('[data-bg-opt]').forEach(btn => {
      btn.onclick = () => {
        const sel = fm.querySelector('[name="backgroundColor"]');
        if (sel) sel.value = btn.dataset.bgOpt;
      };
    });
    fm.querySelectorAll('[data-theme-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sel = fm.querySelector('[name="theme"]');
        if (sel) sel.value = btn.dataset.themeOpt;
      });
    });

    fm.querySelector('[name="theme"]').onchange = e => Theme.chooseTheme(e.target.value);
    fm.querySelector('[name="accentColor"]').onchange = e => Theme.chooseAccent(e.target.value);
    fm.querySelector('[name="backgroundColor"]').onchange = e => Theme.chooseBackground(e.target.value);
    const seasonSwitch = fm.querySelector('#seasonEffects');
    if (seasonSwitch) {
      seasonSwitch.onchange = () => {
        seasonSwitch.setAttribute('aria-checked', seasonSwitch.checked ? 'true' : 'false');
        if (typeof setSeasonEffects === 'function') setSeasonEffects(seasonSwitch.checked);
      };
      seasonSwitch.onkeydown = e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        seasonSwitch.checked = !seasonSwitch.checked;
        seasonSwitch.dispatchEvent(new Event('change'));
      };
    }
    const pitchSwitch = fm.querySelector('#pitchAccentToggle');
    if (pitchSwitch) {
      pitchSwitch.onchange = () => {
        pitchSwitch.setAttribute('aria-checked', pitchSwitch.checked ? 'true' : 'false');
        if (typeof Pitch !== 'undefined') Pitch.setVisible(pitchSwitch.checked);
        if (!Store.isGuest()) Store.updateAppearance({ showPitchAccent: pitchSwitch.checked }).catch(err => UI.toast(Store.errMsg(err), 'err'));
      };
      pitchSwitch.onkeydown = e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        pitchSwitch.checked = !pitchSwitch.checked;
        pitchSwitch.dispatchEvent(new Event('change'));
      };
    }
    const persistSpeech = patch => {
      if (typeof Speech === 'undefined') return;
      Speech.setPrefs(patch);
      if (!Store.isGuest()) {
        const p = Speech.prefs();
        Store.updateAppearance({ speechVoice: p.voice, speechEnAccent: p.enAccent, speechRate: p.rate, speechAutoRead: p.autoRead }).catch(err => UI.toast(Store.errMsg(err), 'err'));
      }
    };
    const fillSpeechVoices = async () => {
      const sel = fm.querySelector('#speechVoice');
      const hint = fm.querySelector('#speechNoVoice');
      if (!sel || typeof Speech === 'undefined') return;
      const voices = await Speech.jaVoices();
      const cur = Speech.prefs().voice;
      sel.innerHTML = `<option value="">${I18n.t('speechVoiceAuto')}</option>` + voices.map(v =>
        `<option value="${UI.esc(v.voiceURI)}"${v.voiceURI === cur || v.name === cur ? ' selected' : ''}>${UI.esc(v.name)}</option>`
      ).join('');
      if (hint) hint.hidden = voices.length > 0;
      sel.disabled = !voices.length;
    };
    fillSpeechVoices();
    if (speechVoicesHandler) window.removeEventListener('speech-voices', speechVoicesHandler);
    speechVoicesHandler = fillSpeechVoices;
    window.addEventListener('speech-voices', speechVoicesHandler);
    fm.querySelector('#speechVoice')?.addEventListener('change', e => persistSpeech({ voice: e.target.value }));
    fm.querySelector('#speechEnAccent')?.addEventListener('change', e => persistSpeech({ enAccent: e.target.value }));
    fm.querySelector('#speechRate')?.addEventListener('change', e => persistSpeech({ rate: Number(e.target.value) }));
    const speechAuto = fm.querySelector('#speechAutoRead');
    if (speechAuto) {
      speechAuto.onchange = () => {
        speechAuto.setAttribute('aria-checked', speechAuto.checked ? 'true' : 'false');
        persistSpeech({ autoRead: speechAuto.checked });
      };
      speechAuto.onkeydown = e => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        speechAuto.checked = !speechAuto.checked;
        speechAuto.dispatchEvent(new Event('change'));
      };
    }
    fm.querySelector('[name="uiLanguage"]').onchange = e => {
      const lang = e.target.value;
      // Keep in-memory profile in sync so a re-render won't fight the choice before Save
      if (profile) profile.uiLanguage = lang;
      I18n.set(lang, { refresh: true });
    };

    const pw = fm.querySelector('#newPassword');
    if (pw && typeof renderPwRules === 'function') {
      const box = document.querySelector('#pwRulesProfile');
      pw.addEventListener('input', () => {
        if (!pw.value) {
          box.innerHTML = `<small>${I18n.t('pwHintChange')}</small>`;
          return;
        }
        box.innerHTML = renderPwRules(pw.value);
      });
    }

    const save = async () => {
      err.textContent = '';
      const v = readForm(fm);
      const bad = validate(v);
      if (bad) { err.textContent = bad; UI.toast(bad, 'err'); return; }
      const btn2 = fm.querySelector('.profile-save, [type="submit"]');
      if (btn2) btn2.disabled = true;
      try {
        if (!Store.isGuest() && pendingAvatarFile) {
          profile = await Store.uploadAvatar(pendingAvatarFile);
          pendingAvatarFile = null;
        }
        profile = await Store.updateProfile({ ...v, avatarUrl: profile?.avatarUrl });
        if (!Store.isGuest() && v.newPassword) await Store.changePassword(v.newPassword);
        if (typeof setCurrentProfile === 'function') setCurrentProfile(profile);
        I18n.set(v.uiLanguage, { refresh: false });
        Theme.applyPrefs({ theme: v.theme, accent_color: v.accentColor, background_color: v.backgroundColor });
        I18n.applyNav();
        UI.toast(I18n.t('profileSaved'));
        // Refresh current page so all labels match saved language
        if (typeof route === 'function') route();
        const np = fm.querySelector('[name="newPassword"]');
        const cp = fm.querySelector('[name="confirmPassword"]');
        if (np) np.value = '';
        if (cp) cp.value = '';
      } catch (ex) {
        const msg = Store.errMsg(ex);
        err.textContent = msg;
        UI.toast(msg, 'err');
      } finally {
        if (btn2) btn2.disabled = false;
      }
    };

    fm.onsubmit = e => { e.preventDefault(); save(); };

    const delBtn = document.querySelector('#deleteAccount');
    if (delBtn) delBtn.onclick = async () => {
      if (!await UI.confirm(I18n.t('deleteAccountConfirm'), I18n.t('deleteAccount'))) return;
      if (!await UI.confirm(I18n.t('deleteAccountSure'), I18n.t('yesDelete'))) return;
      try {
        await Store.deleteAccount();
        D = { decks: [], cards: [], history: [] };
        updateAuthUI();
        location.hash = '#/login';
        authScreen('login');
        UI.toast(I18n.t('accountDeleted'));
      } catch (ex) {
        UI.toast(Store.errMsg(ex), 'err');
      }
    };
  }

  return { render };
})();
