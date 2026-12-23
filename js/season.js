// Hiệu ứng rơi theo mùa. Dùng: startSeason() hoặc startSeason('autumn')
const SEASONS = {
  winter: { colors: ['#ffffff'], size: [2, 5], speed: [25, 60], count: 70 },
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

function startSeason(name = currentSeason()) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  const cfg = SEASONS[name] || SEASONS.winter;
  const canvas = document.createElement('canvas');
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
    } else if (name === 'winter') {
      ctx.shadowColor = 'rgba(120,120,128,.4)';
      ctx.shadowBlur = 3;
      ctx.strokeStyle = 'rgba(140,140,148,.55)';
      ctx.lineWidth = Math.max(0.6, p.r * 0.16);
      ctx.arc(0, 0, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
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
  };
}

startSeason();
