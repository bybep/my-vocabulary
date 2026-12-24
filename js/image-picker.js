/* Shared image picker: Pixabay suggestions, local file, preview, then save. */
const ImagePicker = (() => {
  function t(k, vars) { return I18n.t(k, vars); }

  function reason(err) {
    const code = err?.code || '';
    const msg = String(err?.message || err || '');
    if (code === 'not_image') return t('imageNotImage');
    if (code === 'heic_unsupported') return t('imageHeic');
    if (code === 'image_too_large') return t('imageTooLarge');
    if (code === 'bad_path') return t('imageBadPath');
    if (code === 'show_failed') return t('imageShowFailed');
    if (code === 'rate_limited') return t('imageRateLimit');
    if (code === 'not_deployed') return t('imageNotDeployed');
    if (!navigator.onLine || /failed to fetch|network|load failed/i.test(msg)) return t('imageNetwork');
    if (/row-level security|not authorized|403|401/i.test(msg)) return t('imageDenied');
    if (/mime|content type|not supported/i.test(msg)) return t('imageBadType');
    if (/payload|too large|maximum|100/i.test(msg)) return t('imageTooLarge');
    return t('imageUploadFailed');
  }

  async function open({ term = '', lang = 'en', currentUrl = '', allowSkip = true, commit = null } = {}) {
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
            <label class="btn outline sm image-file-btn">${UI.esc(t('imageUpload'))}
              <input type="file" id="imgFile" class="image-file-input" accept="image/*" aria-label="${UI.esc(t('imageUpload'))}">
            </label>
          </div>
          <div class="image-picker-current" id="imgCurrent" ${currentUrl ? '' : 'hidden'}>
            <img alt="" id="imgCurrentPic" src="${UI.esc(currentUrl)}">
          </div>
          <div class="image-picker-preview" id="imgPreview" hidden>
            <img alt="" id="imgPreviewPic">
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn ghost" id="imgSkip">${UI.esc(allowSkip ? t('imageSkip') : t('cancel'))}</button>
          <div class="footer-actions" id="imgIdleActions">
            <button type="button" class="btn outline" id="imgClear">${UI.esc(t('imageRemove'))}</button>
          </div>
          <div class="footer-actions" id="imgPickActions" hidden>
            <button type="button" class="btn ghost" id="imgCancel">${UI.esc(t('cancel'))}</button>
            <button type="button" class="btn outline" id="imgAnother">${UI.esc(t('imageChooseAnother'))}</button>
            <button type="button" class="btn" id="imgSave">${UI.esc(t('imageSave'))}</button>
            <button type="button" class="btn" id="imgRetry" hidden>${UI.esc(t('imageRetry'))}</button>
          </div>
        </div>`, { sheet: true, wide: true, sticky: true });

      const status = o.querySelector('#imgStatus');
      const grid = o.querySelector('#imgGrid');
      const credit = o.querySelector('#imgCredit');
      const kw = o.querySelector('#imgKw');
      const fileInput = o.querySelector('#imgFile');
      const preview = o.querySelector('#imgPreview');
      const previewPic = o.querySelector('#imgPreviewPic');
      const idleActions = o.querySelector('#imgIdleActions');
      const pickActions = o.querySelector('#imgPickActions');
      const saveBtn = o.querySelector('#imgSave');
      const retryBtn = o.querySelector('#imgRetry');
      const anotherBtn = o.querySelector('#imgAnother');
      const cancelBtn = o.querySelector('#imgCancel');
      const skipBtn = o.querySelector('#imgSkip');
      let busy = false;
      let saving = false;
      let pending = null;
      let previewUrl = '';
      let settled = false;

      const setStatus = (msg, isErr) => {
        status.textContent = msg || '';
        status.classList.toggle('err', !!isErr);
      };

      const revokePreview = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = '';
      };

      const finish = (result, keepPreview) => {
        if (settled) return;
        settled = true;
        if (!keepPreview) revokePreview();
        o.close();
        resolve(result);
      };

      const showPending = packed => {
        revokePreview();
        pending = packed;
        previewUrl = URL.createObjectURL(packed.blob);
        packed.previewUrl = previewUrl;
        previewPic.src = previewUrl;
        preview.hidden = false;
        o.querySelector('#imgCurrent').hidden = true;
        idleActions.hidden = true;
        pickActions.hidden = false;
        skipBtn.hidden = true;
        retryBtn.hidden = true;
        saveBtn.hidden = false;
        saveBtn.disabled = false;
        anotherBtn.disabled = false;
        cancelBtn.disabled = false;
        saveBtn.textContent = t('imageSave');
        setStatus(t('imagePreviewReady'));
      };

      const setSaving = on => {
        saving = on;
        saveBtn.disabled = on;
        retryBtn.disabled = on;
        anotherBtn.disabled = on;
        cancelBtn.disabled = on;
        fileInput.disabled = on;
        saveBtn.textContent = on ? t('imageUploading') : t('imageSave');
        if (on) setStatus(t('imageUploading'));
      };

      async function savePending() {
        if (!pending || saving) return;
        setSaving(true);
        retryBtn.hidden = true;
        try {
          if (typeof commit === 'function') await commit(pending);
          const kept = pending;
          finish({ action: 'set', packed: kept }, typeof commit !== 'function');
        } catch (err) {
          setSaving(false);
          saveBtn.hidden = true;
          retryBtn.hidden = false;
          setStatus(reason(err), true);
        }
      }

      async function runSearch() {
        const q = String(kw.value || '').trim();
        if (!q) { setStatus(t('imageNeedKeyword'), true); return; }
        if (busy || saving) return;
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
          setStatus(pending ? t('imagePreviewReady') : '');
          grid.querySelectorAll('.image-hit').forEach(btn => {
            btn.onclick = async () => {
              if (busy || saving) return;
              busy = true;
              setStatus(t('imageLoading'));
              try {
                const raw = await CardImages.downloadPixabay(btn.dataset.url);
                const packed = await CardImages.compress(raw);
                packed.pixabayId = btn.dataset.id;
                showPending(packed);
              } catch (e) {
                setStatus(reason(e), true);
              } finally { busy = false; }
            };
          });
        } catch (e) {
          setStatus(reason(e), true);
        } finally { busy = false; }
      }

      async function takeFile(file) {
        if (!file || saving) return;
        setStatus(t('imageLoading'));
        try {
          const packed = await CardImages.prepareLocalFile(file);
          showPending(packed);
        } catch (e) {
          setStatus(reason(e), true);
        }
      }

      o.querySelector('#imgSearch').onclick = () => runSearch();
      kw.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); runSearch(); }
      });
      fileInput.onchange = async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        await takeFile(file);
      };
      anotherBtn.onclick = () => {
        if (saving) return;
        fileInput.click();
      };
      saveBtn.onclick = () => savePending();
      retryBtn.onclick = () => savePending();
      cancelBtn.onclick = () => { if (!saving) finish({ action: 'skip' }); };
      skipBtn.onclick = () => { if (!saving) finish({ action: 'skip' }); };
      o.querySelector('#imgClear').onclick = () => { if (!saving) finish({ action: 'clear' }); };
      let overlayPointer = false;
      o.addEventListener('pointerdown', e => { overlayPointer = e.target === o; });
      o.onclick = e => {
        if (e.target === o && overlayPointer && !saving) finish({ action: 'skip' });
        overlayPointer = false;
      };
    });
  }

  return { open };
})();
