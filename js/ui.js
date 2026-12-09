/* UI helpers: escaping, toasts, modal dialogs, confirmation, generic form. */
const UI = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg, type = '', opts = {}) {
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    const text = document.createElement('span');
    text.textContent = msg;
    t.append(text);
    if (opts?.action?.label && typeof opts.action.onClick === 'function') {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-action';
      b.textContent = opts.action.label;
      b.onclick = () => { try { opts.action.onClick(); } catch (_) {} t.remove(); };
      t.append(b);
    }
    document.getElementById('toasts').append(t);
    setTimeout(() => t.remove(), opts.duration || (opts.action ? 5200 : 2800));
    return t;
  }

  function modal(html, opts = {}) {
    const o = document.createElement('div');
    const cls = ['overlay'];
    if (opts.sheet) cls.push('sheet-overlay');
    if (opts.sticky) cls.push('sticky-overlay');
    o.className = cls.join(' ');
    const mcls = ['modal'];
    if (opts.sheet) mcls.push('modal-sheet');
    if (opts.wide) mcls.push('modal-wide');
    if (opts.sticky) mcls.push('modal-sticky');
    o.innerHTML = `<div class="${mcls.join(' ')}">${html}</div>`;
    document.body.append(o);
    o.close = () => o.remove();
    return o;
  }

  function confirm(msg, label) {
    label = label || (typeof I18n !== 'undefined' ? I18n.t('delete') : 'Delete');
    const cancel = typeof I18n !== 'undefined' ? I18n.t('cancel') : 'Cancel';
    return new Promise(res => {
      const o = modal(`<p>${esc(msg)}</p><div class="row end modal-actions"><button class="btn ghost" data-r="0">${esc(cancel)}</button><button class="btn danger" data-r="1">${esc(label)}</button></div>`);
      o.onclick = e => {
        const r = e.target.dataset.r;
        if (r !== undefined || e.target === o) { o.close(); res(r === '1'); }
      };
    });
  }

  const field = (f, v) => {
    const val = esc(v ?? ''), n = `name="${f.name}"`;
    let ctl;
    if (f.type === 'textarea') ctl = `<textarea ${n} rows="2">${val}</textarea>`;
    else if (f.type === 'lang') ctl = `<input ${n} value="${val}" list="dl-${f.name}"><datalist id="dl-${f.name}">${f.options.map(o => `<option value="${esc(o)}">`).join('')}</datalist>`;
    else if (f.type === 'select') ctl = `<select ${n}>${f.options.map(o => {
      const value = typeof o === 'string' ? o : o.value;
      const label = typeof o === 'string' ? o : o.label;
      return `<option value="${esc(value)}"${String(v) === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('')}</select>`;
    else if (f.type === 'password') ctl = `<input type="password" ${n} value="${val}" autocomplete="${f.autocomplete || 'current-password'}">`;
    else if (f.type === 'email') ctl = `<input type="email" ${n} value="${val}" autocomplete="email">`;
    else ctl = `<input ${n} value="${val}">`;
    return `<label>${esc(f.label)}${f.required ? ' *' : ''}${ctl}${f.hint ? `<small class="muted">${esc(f.hint)}</small>` : ''}</label>`;
  };

  // onSave may be async; return error string or nothing.
  function form(title, fields, vals, onSave) {
    const cancel = typeof I18n !== 'undefined' ? I18n.t('cancel') : 'Cancel';
    const saveLabel = typeof I18n !== 'undefined' ? I18n.t('saveBtn') : 'Save';
    const o = modal(`<h2>${esc(title)}</h2><form novalidate>${fields.map(f => field(f, vals[f.name])).join('')}<p class="err"></p><div class="row end modal-actions"><button type="button" class="btn ghost" data-x>${esc(cancel)}</button><button class="btn" data-save>${esc(saveLabel)}</button></div></form>`);
    const fm = o.querySelector('form'), err = fm.querySelector('.err'), saveBtn = fm.querySelector('[data-save]');
    fm.querySelector('[data-x]').onclick = o.close;
    fm.onsubmit = async e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(fm));
      for (const k in v) if (typeof v[k] === 'string') v[k] = v[k].trim();
      const bad = fields.find(f => f.required && !v[f.name]);
      if (bad) {
        err.textContent = typeof I18n !== 'undefined' ? I18n.t('fieldRequired', { label: bad.label }) : (bad.label + ' is required.');
        return;
      }
      saveBtn.disabled = true;
      try {
        const msg = await onSave(v);
        if (msg) { err.textContent = msg; saveBtn.disabled = false; }
        else o.close();
      } catch (ex) {
        err.textContent = Store.errMsg(ex);
        saveBtn.disabled = false;
      }
    };
    fm.querySelector('input,select,textarea')?.focus();
  }

  return { esc, toast, modal, confirm, form };
})();
