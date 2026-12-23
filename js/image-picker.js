/* Shared image picker: Pixabay suggestions, local file, change/remove/skip. */
const ImagePicker = (() => {
  function t(k, vars) { return I18n.t(k, vars); }

  async function open({ term = '', lang = 'en', currentUrl = '', allowSkip = true } = {}) {
    return new Promise(resolve => {
      const o = UI.modal(`
        <div class="modal-head"><h2>${UI.esc(t('pickImageTitle'))}</h2></div>
        <div class="modal-body image-picker">
          <label>${UI.esc(t('imageKeyword'))}
            <div class="input-with-btn">
              <input type="search" id="imgKw" value="${UI.esc(term)}" maxlength="100">
              <button type="button" class="btn outline sm" id="imgSearch">${UI.esc(t('imageSearch'))}</button>
            </div>
          </label>
          <div class="image-picker-status muted" id="imgStatus">${UI.esc(t('imageSearchHint'))}</div>
          <div class="image-picker-grid" id="imgGrid" hidden></div>
          <p class="pixabay-credit muted" id="imgCredit" hidden>${UI.esc(t('pixabayCredit'))}</p>
          <div class="row image-picker-file">
            <label class="btn outline sm">${UI.esc(t('imageUpload'))}
              <input type="file" id="imgFile" accept="image/*" hidden>
            </label>
          </div>
          <div class="image-picker-current" id="imgCurrent" ${currentUrl ? '' : 'hidden'}>
            <img alt="" id="imgCurrentPic" src="${UI.esc(currentUrl)}">
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn ghost" id="imgSkip">${UI.esc(allowSkip ? t('imageSkip') : t('cancel'))}</button>
          <div class="footer-actions">
            <button type="button" class="btn outline" id="imgClear">${UI.esc(t('imageRemove'))}</button>
          </div>
        </div>`, { sheet: true, wide: true, sticky: true });

      const status = o.querySelector('#imgStatus');
      const grid = o.querySelector('#imgGrid');
      const credit = o.querySelector('#imgCredit');
      const kw = o.querySelector('#imgKw');
      let busy = false;

      const finish = (result) => { o.close(); resolve(result); };

      const setStatus = (msg, isErr) => {
        status.textContent = msg || '';
        status.classList.toggle('err', !!isErr);
      };

      async function runSearch() {
        const q = String(kw.value || '').trim();
        if (!q) { setStatus(t('imageNeedKeyword'), true); return; }
        if (busy) return;
        busy = true;
        grid.hidden = true;
        credit.hidden = true;
        setStatus(t('imageLoading'));
        try {
          const data = await CardImages.searchPixabay(q, lang);
          const hits = data?.hits || [];
          if (!hits.length) {
            setStatus(t('imageNoResults'));
            return;
          }
          grid.innerHTML = hits.map(h => `
            <button type="button" class="image-hit" data-id="${UI.esc(h.id)}" data-url="${UI.esc(h.downloadURL)}">
              <img src="${UI.esc(h.previewURL || h.downloadURL)}" alt="" loading="lazy">
            </button>`).join('');
          grid.hidden = false;
          credit.hidden = false;
          setStatus('');
          grid.querySelectorAll('.image-hit').forEach(btn => {
            btn.onclick = async () => {
              if (busy) return;
              busy = true;
              setStatus(t('imageLoading'));
              try {
                const raw = await CardImages.downloadPixabay(btn.dataset.url);
                const packed = await CardImages.compress(raw);
                packed.pixabayId = btn.dataset.id;
                packed.previewUrl = URL.createObjectURL(packed.blob);
                finish({ action: 'set', packed });
              } catch (e) {
                setStatus(e?.code === 'rate_limited' ? t('imageRateLimit') : t('imageError'), true);
              } finally { busy = false; }
            };
          });
        } catch (e) {
          if (e?.code === 'rate_limited') setStatus(t('imageRateLimit'), true);
          else if (e?.code === 'not_deployed' || /failed to fetch/i.test(String(e?.message || e))) setStatus(t('imageNotDeployed'), true);
          else setStatus(t('imageError'), true);
        } finally { busy = false; }
      }

      o.querySelector('#imgSearch').onclick = () => runSearch();
      kw.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); runSearch(); }
      });
      o.querySelector('#imgFile').onchange = async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setStatus(t('imageLoading'));
        try {
          const packed = await CardImages.compress(file);
          packed.previewUrl = URL.createObjectURL(packed.blob);
          finish({ action: 'set', packed });
        } catch (_) {
          setStatus(t('imageError'), true);
        }
      };
      o.querySelector('#imgSkip').onclick = () => finish({ action: 'skip' });
      o.querySelector('#imgClear').onclick = () => finish({ action: 'clear' });
      o.onclick = e => { if (e.target === o) finish({ action: 'skip' }); };
    });
  }

  return { open };
})();
