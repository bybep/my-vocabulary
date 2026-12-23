/* Compress, store, and resolve flashcard images (Supabase Storage or guest IndexedDB). */
const CardImages = (() => {
  const MAX_SIDE = 400;
  const MAX_BYTES = 100 * 1024;
  const DB_NAME = 'myVocabularyImages';
  const STORE = 'images';
  const blobUrls = new Map();

  function cfg() {
    const c = window.APP_CONFIG || {};
    return { url: String(c.SUPABASE_URL || '').replace(/\/$/, ''), key: c.SUPABASE_ANON_KEY || '' };
  }

  function publicUrl(path) {
    const { url } = cfg();
    if (!url || !path) return '';
    return `${url}/storage/v1/object/public/card-images/${String(path).split('/').map(encodeURIComponent).join('/')}`;
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(id, rec) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(rec, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  async function idbGet(id) {
    const db = await openDb();
    const rec = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec;
  }

  async function idbDel(id) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const prev = blobUrls.get(id);
    if (prev) { URL.revokeObjectURL(prev); blobUrls.delete(id); }
  }

  async function idbClear() {
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (_) {}
    blobUrls.forEach(u => URL.revokeObjectURL(u));
    blobUrls.clear();
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(resolve => canvas.toBlob(b => resolve(b), type, quality));
  }

  async function loadBitmap(src) {
    if (src instanceof Blob) {
      if (window.createImageBitmap) return createImageBitmap(src);
      const url = URL.createObjectURL(src);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      } finally { URL.revokeObjectURL(url); }
    }
    throw new Error('bad_image');
  }

  async function compress(blob) {
    const bmp = await loadBitmap(blob);
    const w = bmp.width || bmp.naturalWidth;
    const h = bmp.height || bmp.naturalHeight;
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    if (bmp.close) bmp.close();

    let out = await canvasToBlob(canvas, 'image/webp', 0.7);
    let mime = 'image/webp';
    let ext = 'webp';
    if (!out || out.type !== 'image/webp') {
      out = await canvasToBlob(canvas, 'image/jpeg', 0.7);
      mime = 'image/jpeg';
      ext = 'jpg';
    }
    let q = 0.62;
    while (out && out.size > MAX_BYTES && q >= 0.4) {
      const next = await canvasToBlob(canvas, mime, q);
      if (next) out = next;
      q -= 0.08;
    }
    if (!out) throw new Error('compress_failed');
    if (out.size > MAX_BYTES) throw new Error('image_too_large');
    return { blob: out, mime, ext };
  }

  async function fetchFunctionBlob(path, { method = 'GET', body } = {}) {
    const { url, key } = cfg();
    if (!url || !key) throw new Error('missing_config');
    const res = await fetch(`${url}/functions/v1/${path}`, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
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
    if (!res.ok) {
      const err = new Error('download_failed');
      err.code = 'server';
      err.status = res.status;
      throw err;
    }
    const type = res.headers.get('content-type') || '';
    if (!/^image\//i.test(type)) {
      const err = new Error('download_failed');
      err.code = 'server';
      throw err;
    }
    return res.blob();
  }

  async function searchPixabay(q, lang) {
    const { url, key } = cfg();
    if (!url || !key) throw new Error('missing_config');
    const endpoint = `${url}/functions/v1/pixabay-search?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(lang || 'en')}`;
    const res = await fetch(endpoint, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }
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
    if (!res.ok) {
      const err = new Error(data?.message || 'search_failed');
      err.code = data?.error || 'server';
      throw err;
    }
    return data;
  }

  async function downloadPixabay(downloadURL) {
    return fetchFunctionBlob('pixabay-image', { method: 'POST', body: { url: downloadURL } });
  }

  function storagePath({ userId, pixabayId, ext }) {
    if (pixabayId) return `${userId}/pixabay-${pixabayId}.${ext}`;
    return `${userId}/${crypto.randomUUID()}.${ext}`;
  }

  async function saveForCard(card, packed) {
    if (!card) return card;
    if (Store.isGuest()) {
      if (!packed) {
        await idbDel(card.id);
        card.imagePath = '';
        card.imageLocal = false;
        return card;
      }
      await idbPut(card.id, packed);
      card.imagePath = '';
      card.imageLocal = true;
      return card;
    }
    const user = Store.getUser();
    if (!user) throw new Error('not_signed_in');
    const prev = card.imagePath || '';
    if (!packed) {
      await Store.updateCard(card.id, { ...cardToFields(card), imagePath: '' });
      if (prev) await Store.deleteImageIfUnused(prev);
      return Store.get().cards.find(c => c.id === card.id) || card;
    }
    const path = storagePath({ userId: user.id, pixabayId: packed.pixabayId, ext: packed.ext });
    await Store.uploadCardImage(path, packed.blob, packed.mime);
    await Store.updateCard(card.id, { ...cardToFields(card), imagePath: path });
    if (prev && prev !== path) await Store.deleteImageIfUnused(prev);
    return Store.get().cards.find(c => c.id === card.id) || card;
  }

  function cardToFields(card) {
    return {
      term: card.term || card.front,
      front: card.front,
      back: card.back,
      reading: card.reading || card.pronunciation,
      meaningVi: card.meaningVi,
      termEn: card.termEn,
      pos: card.pos || card.partOfSpeech,
      example: card.example,
      exampleVi: card.exampleVi || card.exampleTranslation,
      note: card.note || card.notes,
      exampleReading: card.exampleReading || '',
      exampleSource: card.exampleSource || '',
      exampleSourceId: card.exampleSourceId || '',
      exampleSourceUrl: card.exampleSourceUrl || '',
      exampleLicense: card.exampleLicense || '',
      exampleOwner: card.exampleOwner || '',
      exampleTranslationAi: !!card.exampleTranslationAi,
      imagePath: card.imagePath || ''
    };
  }

  async function resolveUrl(card) {
    if (!card) return '';
    if (Store.isGuest() || card.imageLocal) {
      const rec = await idbGet(card.id);
      if (!rec?.blob) return '';
      if (blobUrls.has(card.id)) return blobUrls.get(card.id);
      const u = URL.createObjectURL(rec.blob);
      blobUrls.set(card.id, u);
      return u;
    }
    return publicUrl(card.imagePath);
  }

  async function hydrate(root = document) {
    const nodes = [...root.querySelectorAll('[data-card-image]')];
    for (const el of nodes) {
      const id = el.getAttribute('data-card-image');
      const card = (typeof D !== 'undefined' && D.cards) ? D.cards.find(c => c.id === id) : null;
      const url = await resolveUrl(card || { id, imagePath: el.getAttribute('data-image-path') || '' });
      if (el.tagName === 'IMG') {
        if (url) { el.src = url; el.hidden = false; }
        else el.hidden = true;
      } else if (url) {
        el.style.backgroundImage = `url("${url}")`;
      }
    }
  }

  async function guestRecord(cardId) {
    return idbGet(cardId);
  }

  return {
    compress, searchPixabay, downloadPixabay, saveForCard, resolveUrl, hydrate,
    publicUrl, guestRecord, idbDel, idbClear, cardToFields
  };
})();
