// Hiệu ứng rơi theo mùa. Dùng: startSeason() hoặc startSeason('autumn')
const SEASONS = {
  winter: { colors: ['#ffffff'], size: [5, 11], speed: [25, 55], count: 45 },
  spring: { colors: ['#f7a8c4', '#fbc4d8', '#f48fb1'], size: [5, 9], speed: [30, 60], count: 35 },
  summer: { colors: ['#ffd54a', '#ffe98a'], size: [2, 4], speed: [-30, -10], count: 30 }, // đom đóm bay lên
  autumn: { colors: ['#e9a23b', '#d9702b', '#c9a227'], size: [7, 12], speed: [35, 75], count: 28 },
};

function currentSeason(date = new Date()) {
  const m = date.getMonth() + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

// Biểu tượng đứng yên: [góc dưới trái, góc dưới phải]
const DECOR = {
  winter: ['⛄', '🎄'],
  newyear: ['🗻', '🎍'], // tháng 1
  spring: ['🌸', '🎏'],
  summer: ['🎐', '🎆'],
  autumn: ['🎑', '🍁'],
};

function addDecor(name) {
  const key = name === 'winter' && new Date().getMonth() === 0 ? 'newyear' : name;
  const nodes = (DECOR[key] || DECOR.winter).map((icon, i) => {
    const el = document.createElement('div');
    el.textContent = icon;
    el.className = 'season-decor';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:fixed;bottom:calc(12px + env(safe-area-inset-bottom,0px));` +
      `${i ? 'right' : 'left'}:12px;font-size:clamp(32px,6vw,56px);pointer-events:none;z-index:65`;
    document.body.appendChild(el);
    return el;
  });
  return () => nodes.forEach(el => el.remove());
}

function startSeason(name = currentSeason()) {
  const removeDecor = addDecor(name);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return removeDecor;

  const cfg = SEASONS[name] || SEASONS.winter;
  const canvas = document.createElement('canvas');
  canvas.className = 'season-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let w, h, frame, last = performance.now();

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    w = innerWidth;
    h = innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  addEventListener('resize', resize);

  const rand = (a, b) => a + Math.random() * (b - a);
  const count = Math.round(cfg.count * (innerWidth < 600 ? 0.5 : 1));
  const items = Array.from({ length: count }, () => ({
    x: rand(0, w),
    y: rand(0, h),
    r: rand(...cfg.size),
    v: rand(...cfg.speed),
    a: rand(0, Math.PI * 2),
    spin: rand(-1.2, 1.2),
    color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
  }));

  function draw(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    if (name === 'autumn') {
      // chiếc lá nhọn hai đầu, có gân giữa
      ctx.rotate(p.a);
      ctx.moveTo(-p.r, 0);
      ctx.quadraticCurveTo(0, -p.r * 0.85, p.r, 0);
      ctx.quadraticCurveTo(0, p.r * 0.85, -p.r, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,10,.45)';
      ctx.beginPath();
      ctx.moveTo(-p.r * 1.3, 0);
      ctx.lineTo(p.r * 0.7, 0);
      ctx.stroke();
    } else if (name === 'spring') {
      // cánh hoa anh đào
      ctx.rotate(p.a);
      ctx.moveTo(0, p.r);
      ctx.bezierCurveTo(-p.r, p.r * 0.2, -p.r * 0.7, -p.r, 0, -p.r * 0.5);
      ctx.bezierCurveTo(p.r * 0.7, -p.r, p.r, p.r * 0.2, 0, p.r);
      ctx.fill();
    } else if (name !== 'summer') {
      // bông tuyết 6 cánh, mỗi cánh có 2 nhánh
      ctx.rotate(p.a * 0.5);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1, p.r * 0.18);
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(0,0,0,.25)';
      ctx.shadowBlur = 3;
      for (let i = 0; i < 6; i++) {
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -p.r);
        ctx.moveTo(-p.r * 0.3, -p.r * 0.85);
        ctx.lineTo(0, -p.r * 0.55);
        ctx.lineTo(p.r * 0.3, -p.r * 0.85);
        ctx.rotate(Math.PI / 3);
      }
      ctx.stroke();
    } else {
      // đom đóm
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.5 + Math.sin(p.a * 2) * 0.4;
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.clearRect(0, 0, w, h);
    for (const p of items) {
      p.a += p.spin * dt;
      p.y += p.v * dt;
      p.x += Math.sin(p.a) * 20 * dt;
      if (p.y > h + 20) { p.y = -20; p.x = rand(0, w); }
      if (p.y < -20) { p.y = h + 20; p.x = rand(0, w); }
      draw(p);
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  // hàm dừng và xóa hiệu ứng
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener('resize', resize);
    canvas.remove();
    removeDecor();
  };
}

const SEASON_KEY = 'myVocabulary.seasonEffects';
let stopCurrent = null;
let chosenSeasonEffects = null;
let seasonSaveTicket = 0;

function seasonEffectsEnabled() {
  if (chosenSeasonEffects != null) return chosenSeasonEffects;
  try { return localStorage.getItem(SEASON_KEY) !== '0'; } catch (_) { return true; }
}

function clearSeasonLayers() {
  document.querySelectorAll('.season-decor, canvas.season-canvas').forEach(el => el.remove());
  // Old snow layers were full-screen canvases on body, without the season class.
  document.querySelectorAll('body > canvas').forEach(el => {
    const style = el.getAttribute('style') || '';
    if (/position:\s*fixed/.test(style) && /inset:\s*0/.test(style)) el.remove();
  });
}

function stopSeasonEffects() {
  if (typeof stopCurrent === 'function') {
    try { stopCurrent(); } catch (_) {}
  }
  stopCurrent = null;
  clearSeasonLayers();
}

function applySeasonEffects() {
  stopSeasonEffects();
  if (seasonEffectsEnabled()) stopCurrent = startSeason();
  syncSeasonSwitch();
}

function syncSeasonSwitch() {
  const sw = document.querySelector('#seasonEffects');
  if (!sw) return;
  const on = seasonEffectsEnabled();
  sw.checked = on;
  sw.setAttribute('aria-checked', on ? 'true' : 'false');
  const note = document.querySelector('#seasonEffectsReduced');
  if (note) note.hidden = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function persistSeasonEffects(on) {
  if (typeof Store === 'undefined' || !Store.getUser?.() || Store.isGuest?.() || typeof Store.updateAppearance !== 'function') {
    chosenSeasonEffects = null;
    return;
  }
  const ticket = ++seasonSaveTicket;
  Store.updateAppearance({ seasonEffects: on }).then(profile => {
    if (ticket !== seasonSaveTicket) return;
    chosenSeasonEffects = null;
    if (typeof setCurrentProfile === 'function') setCurrentProfile(profile);
  }).catch(err => {
    if (typeof UI !== 'undefined') UI.toast(Store.errMsg(err), 'err');
  });
}

function setSeasonEffects(on) {
  const enabled = !!on;
  chosenSeasonEffects = enabled;
  try { localStorage.setItem(SEASON_KEY, enabled ? '1' : '0'); } catch (_) {}
  applySeasonEffects();
  persistSeasonEffects(enabled);
}

function reconcileSeasonProfile(p = {}) {
  if (!p || p.isGuest || typeof p.seasonEffects !== 'boolean') {
    applySeasonEffects();
    return;
  }
  const on = chosenSeasonEffects != null ? chosenSeasonEffects : p.seasonEffects;
  try { localStorage.setItem(SEASON_KEY, on ? '1' : '0'); } catch (_) {}
  applySeasonEffects();
  if (chosenSeasonEffects != null && p.seasonEffects !== chosenSeasonEffects) persistSeasonEffects(chosenSeasonEffects);
}

if (window.matchMedia) {
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => applySeasonEffects());
}

applySeasonEffects();
