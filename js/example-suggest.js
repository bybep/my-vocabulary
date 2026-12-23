/* Example-sentence suggestions: JMdict → Tatoeba → Gemini, via Edge Functions. */
const ExampleSuggest = (() => {
  function cfg() {
    const c = window.APP_CONFIG || {};
    return { url: String(c.SUPABASE_URL || '').replace(/\/$/, ''), key: c.SUPABASE_ANON_KEY || '' };
  }

  async function authHeader() {
    const { key } = cfg();
    try {
      const session = await Store.getSession();
      if (session?.access_token) return session.access_token;
    } catch (_) {}
    return key;
  }

  async function request(path, opts = {}) {
    const { url, key } = cfg();
    if (!url || !key) throw new Error('missing_config');
    const token = await authHeader();
    const res = await fetch(`${url}/functions/v1/${path}`, {
      method: opts.method || 'GET',
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
        ...(opts.body ? { 'Content-Type': 'application/json' } : {})
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (res.status === 404) {
      const err = new Error('function_not_deployed');
      err.code = 'not_deployed';
      throw err;
    }
    if (res.status === 429) {
      const err = new Error('rate_limited');
      err.code = 'rate_limited';
      throw err;
    }
    if (res.status === 503 || data?.error === 'ai_not_configured') {
      const err = new Error('ai_not_configured');
      err.code = 'ai_not_configured';
      throw err;
    }
    if (!res.ok) {
      const err = new Error(data?.message || 'search_failed');
      err.code = data?.error || 'server';
      throw err;
    }
    return data;
  }

  function creditLine(h) {
    if (h.source === 'ai' || h.aiGenerated) return I18n.t('exampleAiLabel');
    let line = '';
    if (h.source === 'jmdict') {
      line = h.tatoebaId
        ? I18n.t('jmdictByTatoeba', { id: h.tatoebaId })
        : I18n.t('jmdictCredit');
    } else {
      line = I18n.t('tatoebaBy', { owner: h.owner || 'Tatoeba', license: h.license || 'CC BY 2.0 FR' })
        + (h.isNative ? ' · ' + I18n.t('exampleNative') : '');
    }
    if (h.translationAi) line += ' · ' + I18n.t('exampleAiLabel');
    return line;
  }

  function renderHits(list, hits, onPick, onTranslate) {
    list.innerHTML = hits.map((h, i) => `
      <div class="example-hit-wrap">
        <button type="button" class="example-hit" data-i="${i}">
          <strong>${UI.esc(h.text)}</strong>
          ${h.reading ? `<small class="muted">${UI.esc(h.reading)}</small>` : ''}
          ${h.translation ? `<span>${UI.esc(h.translation)}</span>` : `<span class="muted">${UI.esc(I18n.t('exampleNoTranslation'))}</span>`}
          ${!h.translation && h.translationEn ? `<small class="muted">${UI.esc(h.translationEn)}</small>` : ''}
          <small class="muted">${UI.esc(creditLine(h))}</small>
        </button>
        ${!h.translation && h.source !== 'ai' ? `<button type="button" class="btn ghost sm" data-translate="${i}">${UI.esc(I18n.t('exampleTranslateAi'))}</button>` : ''}
      </div>`).join('');
    list.querySelectorAll('.example-hit').forEach(btn => {
      btn.onclick = () => onPick(hits[Number(btn.dataset.i)]);
    });
    list.querySelectorAll('[data-translate]').forEach(btn => {
      btn.onclick = () => onTranslate(Number(btn.dataset.translate), btn);
    });
  }

  async function open({ term = '', lang = 'en', reading = '', pos = '', meaningVi = '', meaningEn = '' } = {}) {
    return new Promise(resolve => {
      const japanese = String(lang || '').toLowerCase().startsWith('ja');
      const o = UI.modal(`
        <div class="modal-head"><h2>${UI.esc(I18n.t('suggestExampleTitle'))}</h2></div>
        <div class="modal-body example-suggest">
          <p class="muted" id="exStatus">${UI.esc(I18n.t('exampleLoading'))}</p>
          <div id="exList" class="example-suggest-list"></div>
          <p class="muted tatoeba-credit">${UI.esc(japanese ? I18n.t('exampleSourcesJa') : I18n.t('tatoebaCredit'))}</p>
        </div>
        <div class="modal-footer">
          ${japanese ? `<button type="button" class="btn outline" id="exAi">${UI.esc(I18n.t('exampleMakeAi'))}</button>` : ''}
          <button type="button" class="btn ghost" id="exSkip">${UI.esc(I18n.t('cancel'))}</button>
        </div>`, { sheet: true, wide: true, sticky: true });

      const status = o.querySelector('#exStatus');
      const list = o.querySelector('#exList');
      let hits = [];
      const finish = (v) => { o.close(); resolve(v); };
      o.querySelector('#exSkip').onclick = () => finish(null);
      o.onclick = e => { if (e.target === o) finish(null); };

      const fail = (e) => {
        if (e?.code === 'rate_limited') status.textContent = I18n.t('exampleRateLimit');
        else if (e?.code === 'not_deployed' || /failed to fetch/i.test(String(e?.message || e))) status.textContent = I18n.t('exampleNotDeployed');
        else if (e?.code === 'unsupported_lang') status.textContent = I18n.t('exampleUnsupportedLang');
        else if (e?.code === 'ai_not_configured') status.textContent = I18n.t('exampleAiMissing');
        else status.textContent = I18n.t('exampleError');
      };

      const show = () => {
        status.textContent = hits.length ? '' : I18n.t('exampleNoResults');
        renderHits(list, hits, finish, async (i, btn) => {
          const hit = hits[i];
          if (!hit) return;
          btn.disabled = true;
          status.textContent = I18n.t('exampleAiLoading');
          try {
            const data = await request('example-ai', {
              method: 'POST',
              body: { mode: 'translate', sentence: hit.text, term, reading, pos, meaningVi, meaningEn }
            });
            hit.translation = data.translation || '';
            hit.translationAi = true;
            status.textContent = '';
            show();
          } catch (e) {
            fail(e);
            btn.disabled = false;
          }
        });
      };

      const aiBtn = o.querySelector('#exAi');
      if (aiBtn) {
        aiBtn.onclick = async () => {
          const q = String(term || '').trim();
          if (!q) { status.textContent = I18n.t('exampleNeedTerm'); return; }
          aiBtn.disabled = true;
          status.textContent = I18n.t('exampleAiLoading');
          try {
            const data = await request('example-ai', {
              method: 'POST',
              body: { mode: 'generate', term: q, reading, pos, meaningVi, meaningEn }
            });
            hits = data?.hits || [];
            show();
          } catch (e) {
            fail(e);
          } finally {
            aiBtn.disabled = false;
          }
        };
      }

      (async () => {
        const q = String(term || '').trim();
        if (!q) { status.textContent = I18n.t('exampleNeedTerm'); return; }
        try {
          const params = new URLSearchParams({ q, lang: lang || '', reading, pos, meaningEn });
          const data = await request(`example-search?${params.toString()}`);
          hits = data?.hits || [];
          if (!hits.length) {
            status.textContent = japanese ? I18n.t('exampleNoResultsAi') : I18n.t('exampleNoResults');
            return;
          }
          show();
        } catch (e) {
          fail(e);
        }
      })();
    });
  }

  return { open };
})();
