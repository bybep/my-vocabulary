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

  function imageError(code, message) {
    const err = new Error(message || code);
    err.code = code;
    return err;
  }

  function isHeic(file) {
    const type = String(file?.type || '');
    const name = String(file?.name || '');
    return /image\/hei[cf]/i.test(type) || /\.hei[cf]$/i.test(name);
  }

  function looksLikeImage(file) {
    const type = String(file?.type || '');
    const name = String(file?.name || '');
    if (type) return type.startsWith('image/');
    return /\.(jpe?g|png|webp|gif|bmp|hei[cf])$/i.test(name);
  }

  async function loadBitmap(src) {
    if (!(src instanceof Blob)) throw imageError('not_image');
    try {
      if (window.createImageBitmap) return await createImageBitmap(src);
    } catch (_) { /* fall through to HTML image decode */ }
    const url = URL.createObjectURL(src);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch (_) {
      throw imageError(isHeic(src) ? 'heic_unsupported' : 'not_image');
    } finally { URL.revokeObjectURL(url); }
  }

  async function encodeWithinLimit(canvas, mime, ext) {
    let quality = 0.82;
    let out = await canvasToBlob(canvas, mime, quality);
    while (out && out.size > MAX_BYTES && quality > 0.4) {
      quality -= 0.1;
      const next = await canvasToBlob(canvas, mime, quality);
      if (next) out = next;
    }
    return out;
  }

  async function compress(blob) {
    if (blob instanceof Blob && blob.size && !looksLikeImage(blob) && !isHeic(blob)) {
      throw imageError('not_image');
    }
    const bmp = await loadBitmap(blob);
    const w = bmp.width || bmp.naturalWidth;
    const h = bmp.height || bmp.naturalHeight;
    if (!w || !h) {
      if (bmp.close) bmp.close();
      throw imageError(isHeic(blob) ? 'heic_unsupported' : 'not_image');
    }
    let side = MAX_SIDE;
    let packed = null;
    while (side >= 120) {
      const scale = Math.min(1, side / Math.max(w, h, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      let out = await encodeWithinLimit(canvas, 'image/webp', 'webp');
      let mime = 'image/webp';
      let ext = 'webp';
      if (!out || out.type !== 'image/webp') {
        out = await encodeWithinLimit(canvas, 'image/jpeg', 'jpg');
        mime = 'image/jpeg';
        ext = 'jpg';
      }
      if (out && out.size <= MAX_BYTES) {
        packed = { blob: out, mime, ext };
        break;
      }
      side = Math.round(side * 0.8);
    }
    if (bmp.close) bmp.close();
    if (!packed) throw imageError('image_too_large');
    return packed;
  }

  async function prepareLocalFile(file) {
    if (!file) throw imageError('not_image');
    if (!looksLikeImage(file)) throw imageError('not_image');
    try {
      return await compress(file);
    } catch (err) {
      if (err?.code) throw err;
      throw imageError(isHeic(file) ? 'heic_unsupported' : 'not_image');
    }
  }

  function waitForUrl(url) {
    return new Promise((resolve, reject) => {
      if (!url) { reject(imageError('show_failed')); return; }
      const img = new Image();
      const timer = setTimeout(() => {
        img.onload = null;
        img.onerror = null;
        reject(imageError('show_failed'));
      }, 12000);
      img.onload = () => { clearTimeout(timer); resolve(url); };
      img.onerror = () => { clearTimeout(timer); reject(imageError('show_failed')); };
      img.src = url;
    });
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
        const cleared = await Store.updateCard(card.id, { ...cardToFields(card), imagePath: '', imageLocal: false });
        card.imagePath = '';
        card.imageLocal = false;
        return cleared || card;
      }
      if (!packed.blob || packed.blob.size > MAX_BYTES) throw imageError('image_too_large');
      await idbPut(card.id, packed);
      const stored = await Store.updateCard(card.id, { ...cardToFields(card), imagePath: '', imageLocal: true });
      card.imagePath = '';
      card.imageLocal = true;
      return stored || card;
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
    if (!path.startsWith(user.id + '/') || path.slice(user.id.length + 1).includes('/')) {
      throw imageError('bad_path');
    }
    if (!packed.blob || packed.blob.size > MAX_BYTES) throw imageError('image_too_large');
    const mime = packed.mime === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    await Store.uploadCardImage(path, packed.blob, mime);
    await Store.updateCard(card.id, { ...cardToFields(card), imagePath: path });
    const saved = Store.get().cards.find(c => c.id === card.id) || card;
    if (!saved.imagePath) throw imageError('upload_failed');
    if (prev && prev !== path) await Store.deleteImageIfUnused(prev);
    return saved;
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
    const pub = publicUrl(card.imagePath);
    try {
      await waitForUrl(pub);
      return pub;
    } catch (_) {
      if (typeof Store.signedCardImageUrl === 'function') {
        const signed = await Store.signedCardImageUrl(card.imagePath);
        if (signed) {
          await waitForUrl(signed);
          return signed;
        }
      }
      throw imageError('show_failed');
    }
  }

  async function hydrate(root = document) {
    const nodes = [...root.querySelectorAll('[data-card-image]')];
    for (const el of nodes) {
      const id = el.getAttribute('data-card-image');
      const card = (typeof D !== 'undefined' && D.cards) ? D.cards.find(c => c.id === id) : null;
      let url = '';
      try { url = await resolveUrl(card || { id, imagePath: el.getAttribute('data-image-path') || '' }); }
      catch (_) { url = ''; }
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
    compress, prepareLocalFile, waitForUrl, searchPixabay, downloadPixabay, saveForCard, resolveUrl, hydrate,
    publicUrl, guestRecord, idbDel, idbClear, cardToFields, isHeic, looksLikeImage
  };
})();
