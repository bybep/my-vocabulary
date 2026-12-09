/* Dictionary / AI autofill helpers — API keys stay on Edge Functions only. */
const Autofill = (() => {
  function cfg() {
    const c = window.APP_CONFIG || {};
    return { url: c.SUPABASE_URL || '', key: c.SUPABASE_ANON_KEY || '' };
  }

  async function invoke(path, { method = 'GET', body } = {}) {
    const { url, key } = cfg();
    if (!url || !key) {
      const err = new Error('missing_config');
      err.code = 'config';
      throw err;
    }
    const endpoint = `${url.replace(/\/$/, '')}/functions/v1/${path}`;
    let res;
    try {
      res = await fetch(endpoint, {
        method,
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch (e) {
      const err = new Error(e?.message || 'network');
      err.code = 'network';
      err.cause = e;
      throw err;
    }

    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }

    if (res.status === 404) {
      const err = new Error('function_not_deployed');
      err.code = 'server';
      err.status = 404;
      err.data = data;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(data?.message || data?.error || `http_${res.status}`);
      err.code = res.status >= 500 ? 'server' : 'upstream';
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  /** Japanese reading / POS via Jisho (Edge proxy — avoids CORS). */
  async function jisho(term) {
    const data = await invoke(`jisho-proxy?q=${encodeURIComponent(term)}`);
    if (!data?.found) {
      const err = new Error('not_found');
      err.code = 'not_found';
      throw err;
    }
    return {
      reading: data.reading || '',
      pos: data.pos || '',
      english: Array.isArray(data.english) ? data.english : [],
      word: data.word || term
    };
  }

  /** VI meaning + EN term via Edge Function (OpenAI secret server-side). Soft failures return partial. */
  async function aiFill({ term, language, reading, englishHints }) {
    try {
      const data = await invoke('card-ai-fill', {
        method: 'POST',
        body: { term, language, reading, englishHints }
      });
      return {
        meaningVi: data?.meaning_vi || '',
        termEn: data?.term_en || '',
        reading: data?.reading || '',
        pos: data?.pos || '',
        exampleVi: data?.example_vi || '',
        source: data?.source || 'none',
        warning: data?.warning || data?.error || ''
      };
    } catch (e) {
      console.warn('[autofill] AI fill skipped:', e?.code || e?.message, e);
      return { meaningVi: '', termEn: englishHints?.[0] || '', reading: '', pos: '', exampleVi: '', source: 'none', warning: e?.code || 'ai_fail' };
    }
  }

  /** Free Dictionary (English) — CORS OK from browser. */
  async function freeDictionary(term) {
    let res;
    try {
      res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term)}`);
    } catch (e) {
      const err = new Error(e?.message || 'network');
      err.code = 'network';
      throw err;
    }
    if (res.status === 404) {
      const err = new Error('not_found');
      err.code = 'not_found';
      throw err;
    }
    if (!res.ok) {
      const err = new Error(`http_${res.status}`);
      err.code = 'server';
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const entry = data?.[0];
    if (!entry) {
      const err = new Error('not_found');
      err.code = 'not_found';
      throw err;
    }
    const phonetic = entry.phonetic || entry.phonetics?.find(p => p.text)?.text || '';
    const first = entry.meanings?.[0];
    const example = first?.definitions?.find(d => d.example)?.example || '';
    return {
      reading: String(phonetic).replace(/^\/|\/$/g, ''),
      pos: first?.partOfSpeech || '',
      example,
      definition: first?.definitions?.[0]?.definition || ''
    };
  }

  return { jisho, aiFill, freeDictionary };
})();
