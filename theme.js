const root = document.documentElement;
const store = LastWave.storage(pluginId);
const offs = [];
const DEF = { a:'#fcee0a', b:'#00f0ff', c:'#ff2a4d', cut:12, glow:10, scan:18, bg:'city', dim:35, glitch:'on', hud:'right', bars:24, react:100, wave:'on', height:100, speed:100, viz:'blocks', vizh:60 };
const PRESETS = {
  'Street yellow': { a:'#fcee0a', b:'#00f0ff', c:'#ff2a4d' },
  'Red firewall':  { a:'#ff3b47', b:'#ff9a9f', c:'#8f0f1f' },
  'Night market':  { a:'#ff4fd8', b:'#5ef2ff', c:'#8b5cff' },
  'Toxic rain':    { a:'#b6ff00', b:'#00ffa3', c:'#ff7a00' },
};
let cfg = { ...DEF, ...store.get('cfg', {}) };
const VARS = ['a','b','c','cut','glow','scan','bass','city','dim'];
const FLAGS = ['cdWave', 'cdBg','cdGlitch','cdHud'];

// Accept only known keys with sane values (also guards imported codes)
function clean(input) {
  const out = { ...DEF };
  for (const k in DEF) {
    const v = input[k];
    if (typeof DEF[k] === 'number' ? Number.isFinite(v) : typeof v === 'string' && (DEF[k][0] !== '#' || /^#[0-9a-f]{6}$/i.test(v))) out[k] = v;
  }
  out.bars = Math.min(48, Math.max(8, out.bars));
  return out;
}
// Original skyline drawn in your neon colours; seeded so it never reshuffles
function skyline() {
  let seed = 7;
  const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">`
    + `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="#05050a"/><stop offset=".75" stop-color="${cfg.c}" stop-opacity=".55"/><stop offset="1" stop-color="${cfg.a}" stop-opacity=".5"/></linearGradient></defs>`
    + `<rect width="1600" height="900" fill="#08080c"/><rect width="1600" height="900" fill="url(#s)"/>`
    + `<circle cx="1180" cy="360" r="170" fill="${cfg.a}" opacity=".85"/>`;
  for (let y = 370; y < 540; y += 26) s += `<rect x="1000" y="${y}" width="360" height="${(y - 340) / 14}" fill="#2a0c18"/>`;
  [['#1b1024', 330, 0], ['#05050a', 180, 1]].forEach(([fill, base, near]) => {
    for (let x = 0, w; x < 1600; x += w + 6) {
      w = 60 + rnd(90);
      const y = 900 - base - rnd(330), neon = rnd(2) ? cfg.a : cfg.b;
      s += `<path d="M${x} 900V${y + 18}l18-18H${x + w}V900z" fill="${fill}"/>`;
      if (!near) continue;
      for (let wy = y + 30; wy < 880; wy += 22)
        for (let wx = x + 10; wx < x + w - 12; wx += 18)
          if (!rnd(6)) s += `<rect x="${wx}" y="${wy}" width="7" height="9" fill="${neon}" opacity=".8"/>`;
      if (!rnd(3)) s += `<rect x="${x + w - 16}" y="${y + 30}" width="9" height="${70 + rnd(90)}" fill="${cfg.c}"/>`;
    }
  });
  return `url("data:image/svg+xml,${encodeURIComponent(s + '</svg>')}")`;
}
function apply() {
  ['a','b','c'].forEach(k => root.style.setProperty('--cd-' + k, cfg[k]));
  root.style.setProperty('--cd-cut', cfg.cut + 'px');
  root.style.setProperty('--cd-glow', cfg.glow + 'px');
  root.style.setProperty('--cd-scan', cfg.scan / 100);
  root.dataset.cdBg = cfg.bg;
  root.dataset.cdWave = cfg.wave;
  root.style.setProperty('--cd-dim', cfg.dim / 100);
  root.style.setProperty('--cd-city', skyline());
  root.dataset.cdGlitch = cfg.glitch;
  root.dataset.cdHud = cfg.hud;
  store.set('cfg', cfg);
}
cfg = clean(cfg);
apply();

const scan = document.createElement('div');
scan.className = 'cd-scan';
const hud = document.createElement('div');
hud.className = 'cd-hud';
hud.innerHTML = '<div></div><div></div><canvas width="206" height="34"></canvas>';
document.body.append(scan, hud);
const [title, time] = hud.querySelectorAll('div');
const ctx = hud.querySelector('canvas').getContext('2d');

const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
let last = 0;
function draw(bins) {
  ctx.clearRect(0, 0, 206, 34);
  ctx.fillStyle = cfg.a;
  const w = 206 / cfg.bars;
  for (let i = 0; i < cfg.bars; i++) {
    const h = Math.max(2, (bins[Math.floor(i * 48 / cfg.bars)] || 0) * 34);
    ctx.fillRect(i * w, 34 - h, Math.max(1, w - 2), h);
  }
}
function refresh() {
  const t = LastWave.player.getCurrentTrack();
  title.textContent = t ? t.title + ' / ' + t.artist : 'No signal. Play a track.';
  time.textContent = t ? fmt(LastWave.player.getPosition()) + ' of ' + fmt(LastWave.player.getDuration()) : '';
  const mini = LastWave.window.isMiniPlayer();
  hud.style.visibility = scan.style.visibility = mini ? 'hidden' : '';
  // Spectrum frames stop when paused: settle to idle
  if (Date.now() - last > 500) { draw([]); root.style.setProperty('--cd-bass', 0); }
}
const timer = setInterval(refresh, 500);
refresh();
// Waveform drawn inside the app's own slider, so clicking and dragging still work
let rms = 0, level = 0, phase = 0, raf = 0, prev = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const viz = document.createElement('canvas');
viz.className = 'cd-viz';
document.body.append(viz);
offs.push(() => { viz.remove(); hud.style.marginBottom = ''; });
let latest = [];
const levels = new Array(48).fill(0);
function blocks(playing) {
  const bar = document.querySelector('[data-lw="player-bar"]');
  const off = cfg.viz === 'off' || !bar || root.dataset.performance === 'true' || LastWave.window.isMiniPlayer();
  viz.style.display = off ? 'none' : '';
  hud.style.marginBottom = off ? '' : cfg.vizh + 'px';
  if (off) return;
  const h = cfg.vizh, w = root.clientWidth;
  if (viz.width !== w || viz.height !== h) { viz.width = w; viz.height = h; viz.style.height = h + 'px'; }
  viz.style.top = bar.getBoundingClientRect().top - h + 'px';
  const g = viz.getContext('2d'), col = w / 48;
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 48; i++) {
    levels[i] = Math.max(playing ? latest[i] || 0 : 0, levels[i] - 0.05);
    g.fillStyle = i % 6 ? cfg.a : cfg.b;
    const n = Math.max(1, Math.round(levels[i] * h / 9));
    for (let k = 1; k <= n; k++) g.fillRect(i * col, h - k * 9, col - 4, 7);
  }
}
function wave(now) {
  raf = requestAnimationFrame(wave);
  if (now - prev < 33) return;
  prev = now;
  const playing = LastWave.player.isPlaying();
  blocks(playing);
  level += ((playing ? rms : 0) - level) * 0.3;
  if (playing && !calm.matches) phase += 0.25 * cfg.speed / 100;
  const off = cfg.wave === 'off' || root.dataset.performance === 'true';
  document.querySelectorAll('[data-lw="player-seekbar"]').forEach(bar => {
    const host = bar.querySelector('.dock-slider') || bar;
    let c = host.querySelector('.cd-wave');
    if (off) { c?.remove(); return; }
    if (!c) {
      c = document.createElement('canvas');
      c.className = 'cd-wave';
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.append(c);
    }
    const w = c.clientWidth, h = 26, dpr = devicePixelRatio || 1;
    if (!w) return;
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const dur = LastWave.player.getDuration();
    const done = dur ? w * LastWave.player.getPosition() / dur : 0;
    const amp = Math.min(12, (2 + level * 22 * cfg.react / 100) * cfg.height / 100);
    for (let x = 0; x < w; x += 3) {
      const shape = Math.sin(x * 0.09 - phase) * 0.7 + Math.sin(x * 0.23 + phase * 1.7) * 0.3;
      const y = h / 2 + shape * amp;
      g.fillStyle = x <= done ? cfg.a : cfg.b;
      g.globalAlpha = x <= done ? 1 : 0.3;
      g.fillRect(x, Math.min(y, h / 2), 2, Math.max(2, Math.abs(y - h / 2)));
    }
  });
}
raf = requestAnimationFrame(wave);
offs.push(() => {
  cancelAnimationFrame(raf);
  document.querySelectorAll('.cd-wave').forEach(c => c.remove());
});

offs.push(LastWave.player.onSpectrum(f => {
  last = Date.now();
  rms = f.rms;
  latest = f.bins;
  draw(f.bins);
  const bass = (f.bins[2] + f.bins[4] + f.bins[6]) / 3;
  root.style.setProperty('--cd-bass', (bass * cfg.react / 100).toFixed(3));
}));

offs.push(LastWave.ui.registerSidebarItem({ id:'cd-nav', label:'Tune the District', route:'/app/chrome-district', icon:'wand' }, pluginId));
offs.push(LastWave.ui.registerCustomApp({ id:'cd-page', route:'/app/chrome-district', title:'Chrome District', mount(box) {
  const page = document.createElement('div');
  page.className = 'cd-page';
  box.append(page);
  const color = (k, n) => `<label>${n}<input type="color" data-k="${k}" value="${cfg[k]}"></label>`;
  const range = (k, n, min, max) => `<label>${n}<input type="range" data-k="${k}" min="${min}" max="${max}" value="${cfg[k]}"></label>`;
  const pick = (k, n, list) => `<label>${n}<select data-k="${k}">${list.map(o => `<option ${cfg[k] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  const render = () => {
    page.innerHTML = '<h1 class="cd-title">Chrome District</h1>'
      + Object.keys(PRESETS).map(n => `<button data-preset="${n}">${n}</button>`).join('')
      + color('a','Main neon') + color('b','Second neon') + color('c','Warning neon')
      + range('cut','Corner cut',0,28) + range('glow','Glow',0,30) + range('scan','Scanlines',0,50)
      + range('react','Bass reaction',0,200) + range('bars','HUD bars',8,48)
      + pick('wave','Waveform seek bar',['on','off']) + range('height','Wave height',30,200) + range('speed','Wave speed',0,300)
      + pick('viz','Visualiser',['blocks','off']) + range('vizh','Visualiser height',30,180)
      + pick('bg','Background',['city','grid','off']) + range('dim','Background dimming',0,85) + pick('glitch','Glitch text',['on','off'])
      + pick('hud','Now-playing HUD',['right','left','off'])
      + '<textarea aria-label="Setup code" placeholder="Paste a setup code here, then load it"></textarea>'
      + '<button data-act="copy">Show my code</button><button data-act="load">Load code</button><button data-act="reset">Reset all</button>';
  };
  page.oninput = e => {
    const k = e.target.dataset.k;
    if (!k) return;
    cfg[k] = typeof DEF[k] === 'number' ? Number(e.target.value) : e.target.value;
    apply();
  };
  page.onclick = e => {
    const { preset, act } = e.target.dataset;
    const area = page.querySelector('textarea');
    if (preset) Object.assign(cfg, PRESETS[preset]);
    else if (act === 'reset') cfg = { ...DEF };
    else if (act === 'copy') { area.value = JSON.stringify(cfg); area.select(); return; }
    else if (act === 'load') {
      try { cfg = clean(JSON.parse(area.value)); }
      catch { LastWave.ui.showToast('That code didn’t load', 'Paste the whole code and try again.', 'error'); return; }
    } else return;
    apply();
    render();
  };
  render();
  return () => page.remove();
}}, pluginId));

return () => {
  offs.forEach(off => off());
  clearInterval(timer);
  scan.remove();
  hud.remove();
  VARS.forEach(k => root.style.removeProperty('--cd-' + k));
  FLAGS.forEach(k => delete root.dataset[k]);
};
