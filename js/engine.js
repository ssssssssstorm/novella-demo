/* =====================================================================
   Движок визуальной новеллы. Читает сценарий Ink (story/story.js),
   показывает фоны, персонажей, реплики, выборы, статы, меню.
   Обычно править этот файл не нужно: настройки в js/config.js.
   ===================================================================== */
(function () {
'use strict';
const C = window.VN_CONFIG;
const P = { bg: 'assets/bg/', char: 'assets/char/', ui: 'assets/ui/', audio: 'assets/audio/', cg: 'assets/cg/' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const wait = ms => new Promise(r => setTimeout(r, ms));
const root = document.documentElement;
const app = $('#app'), vp = $('#viewport'), shaker = $('#shaker');
const boxes = { dialog: $('#dialog'), thought: $('#thought'), narration: $('#narration') };
const elChoices = $('#choices');
const NAME_TO_ID = {};
Object.entries(C.characters).forEach(([id, c]) => { NAME_TO_ID[c.name.toLowerCase()] = id; });

/* ---------------- Раскладка экрана ---------------- */
/* Режим «лёгкий» для телефонов и планшетов: меньше слоёв и эффектов (память iOS). ?low и ?full переопределяют. */
const UA = navigator.userAgent;
const LOW = /[?&]full\b/.test(location.search) ? false : (/[?&]low\b/.test(location.search) || /iPhone|iPad|iPod|Android/i.test(UA) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(UA)) || (window.matchMedia && matchMedia('(pointer:coarse)').matches));
document.documentElement.classList.toggle('low', LOW);
let ZOOM = !/[?&]nozoom\b/.test(location.search) && !!(window.CSS && CSS.supports && CSS.supports('zoom', '1'));
let sideSet = false;
const L = { s: 1, W: 1440, left: 0, top: 0, safeTop: 0, safeBot: 0 };
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
document.body.appendChild(probe);
function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  const s = Math.min(h / 2560, w / 1180);
  const W = Math.min(1440, Math.floor(w / s));
  const left = (w - W * s) / 2, top = (h - 2560 * s) / 2;
  Object.assign(L, { s, W, left, top });
  vp.style.width = W + 'px';
  if (ZOOM) { // реальный размер слоёв вместо гигантского масштабируемого блока 1440x2560
    vp.style.transform = 'none'; vp.style.zoom = s; vp.style.left = (left / s) + 'px'; vp.style.top = (top / s) + 'px';
  } else vp.style.transform = `translate(${left}px,${top}px) scale(${s})`;
  if (w > 700 && !sideSet) { sideSet = true; $('#side-bg').style.backgroundImage = 'url(assets/ui/ui_side_bg.jpg)'; }
  const cs = getComputedStyle(probe);
  const st = parseFloat(cs.paddingTop) || 0, sb = parseFloat(cs.paddingBottom) || 0;
  L.safeTop = Math.max(0, st - top) / s; L.safeBot = Math.max(0, sb - top) / s;
  root.style.setProperty('--uiw', W + 'px');
  root.style.setProperty('--vx0', (1440 - W) / 2 + 'px');
  root.style.setProperty('--vx1', (1440 + W) / 2 + 'px');
  root.style.setProperty('--safe-top', L.safeTop + 'px');
  root.style.setProperty('--safe-bot', L.safeBot + 'px');
  const LY = C.layout || {};
  root.style.setProperty('--dlg-top', (LY.dialogTop || 1640) + 'px');
  root.style.setProperty('--narr-y', (LY.narrationY || 1280) + 'px');
  FX.resize(); if (window.TitleFXReady) TitleFX.resize();
  // размеры окон пересчитываются заново (никаких «залипших» высот после смены размера экрана)
  Object.values(boxes).forEach(b => { b.style.height = ''; });
  if (typeof fitBoxes === 'function') fitBoxes();
  scheduleTextFix();
}

/* ---------------- Защита размера текста ----------------
   Safari на iPhone умеет сам увеличивать текст (настройка aA, автоподгонка размера текста),
   из-за чего буквы становятся огромными и вылезают из рамок. Мы измеряем, во сколько раз реально
   растянут текст относительно блока известной ширины (так не важно, как браузер считает zoom),
   и если ответ не 1, гасим растяжку через text-size-adjust. Если не помогло, переключаем сцену
   с CSS zoom на transform: scale. */
const TF = { tsa: 100, tries: 0, timer: 0, probe: null, ref: null, w0: 0 };
function textRatio() {
  if (!TF.probe) {
    TF.ref = document.createElement('div'); TF.probe = document.createElement('span');
    TF.ref.style.cssText = 'position:absolute;left:0;top:0;width:1000px;height:2px;visibility:hidden;pointer-events:none';
    TF.probe.style.cssText = "position:absolute;left:0;top:10px;white-space:nowrap;visibility:hidden;pointer-events:none;font:400 100px/1 'Lora',Georgia,serif;letter-spacing:0";
    TF.probe.textContent = 'MMMMMMMMMM'; vp.appendChild(TF.ref); vp.appendChild(TF.probe);
  }
  try {
    const cx = document.createElement('canvas').getContext('2d'); cx.font = "400 100px 'Lora',Georgia,serif";
    const w0 = cx.measureText('MMMMMMMMMM').width, rw = TF.ref.getBoundingClientRect().width, pw = TF.probe.getBoundingClientRect().width;
    if (!w0 || !rw || !pw) return 1;
    return (pw / rw) / (w0 / 1000);
  } catch (e) { return 1; }
}
function setTsa(v) { TF.tsa = v; root.style.webkitTextSizeAdjust = root.style.textSizeAdjust = v + '%'; }
function scheduleTextFix() { clearTimeout(TF.timer); TF.timer = setTimeout(fixTextScale, 120); }
function fixTextScale() {
  const r = textRatio(); VN_DBG.textRatio = r;
  if (Math.abs(r - 1) <= .04) { TF.tries = 0; return; }
  if (TF.tries >= 3) return;
  TF.tries++;
  if (TF.tries === 1 || TF.tsa !== 100) { setTsa(Math.max(20, Math.min(100, Math.round(TF.tsa / r)))); }
  else if (ZOOM) { ZOOM = false; vp.style.zoom = ''; vp.style.left = vp.style.top = '0px'; }
  layout();
}
const VN_DBG = { textRatio: 1 };

/* ---------------- Частицы (пыль, искры) ---------------- */
const FX = (() => {
  const cv = $('#particles'), ctx = cv.getContext('2d');
  let parts = [], mode = 'none', k = 1, last = 0, running = false;
  const sprite = (r, g, b) => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(.25, `rgba(${r},${g},${b},.55)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c;
  };
  const SP = { dust: sprite(235, 225, 245), ember: sprite(255, 110, 80), blood: sprite(255, 60, 90) };
  function spawn(kind, init) {
    const W = L.W, H = 2560;
    const p = { kind, x: Math.random() * W, y: init ? Math.random() * H : H + 40, ph: Math.random() * 6.28 };
    if (kind === 'dust') { p.r = 2.5 + Math.random() * 6; p.vy = -(8 + Math.random() * 22); p.vx = (Math.random() - .5) * 10; p.a = .15 + Math.random() * .45; }
    else { p.r = 5 + Math.random() * 9; p.vy = -(40 + Math.random() * 80); p.vx = (Math.random() - .2) * 30; p.a = .35 + Math.random() * .55; }
    return p;
  }
  function set(m) {
    if (m === mode) return; mode = m; parts = [];
    if (m === 'dust') for (let i = 0; i < (LOW ? 26 : 48); i++) parts.push(spawn('dust', true));
    if (m === 'embers') { for (let i = 0; i < (LOW ? 14 : 26); i++) parts.push(spawn('ember', true)); for (let i = 0; i < (LOW ? 12 : 24); i++) parts.push(spawn('dust', true)); }
    if (!running && m !== 'none') { running = true; last = performance.now(); requestAnimationFrame(tick); }
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2);
    cv.width = Math.round(L.W * L.s * dpr); cv.height = Math.round(2560 * L.s * dpr); k = L.s * dpr;
  }
  function tick(now) {
    if (mode === 'none') { ctx.clearRect(0, 0, cv.width, cv.height); running = false; return; }
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!document.hidden) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]; p.ph += dt * .8;
        p.x += (p.vx + Math.sin(p.ph) * 12) * dt; p.y += p.vy * dt;
        if (p.y < -60 || p.x < -60 || p.x > L.W + 60) { parts[i] = spawn(p.kind, false); continue; }
        const tw = p.kind === 'ember' ? .6 + .4 * Math.sin(p.ph * 3) : .75 + .25 * Math.sin(p.ph * 1.7);
        ctx.globalAlpha = p.a * tw * Math.min(1, (2560 - p.y) / 300 + .2);
        const s = p.r * 2.6; ctx.drawImage(p.kind === 'ember' ? SP.ember : SP.dust, p.x - s, p.y - s, s * 2, s * 2);
      }
    }
    requestAnimationFrame(tick);
  }
  return { set, resize, get mode() { return mode; } };
})();

/* ---------------- Звук ---------------- */
/* ---------------- Частицы главного меню: один canvas, пауза когда экран скрыт ---------------- */
const TitleFX = (() => {
  const cv = $('#title-fx'), ctx = cv.getContext('2d'), scr = $('#screen-loading');
  const N = LOW ? { ember: 12, dust: 16, petal: 5 } : { ember: 22, dust: 30, petal: 9 };
  let parts = [], glints = [], k = 1, last = 0, running = false, nextGlint = 0, H = 2560;
  const sprite = (r, g, b, soft) => {
    const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d');
    const gr = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(soft, `rgba(${r},${g},${b},.5)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 48, 48); return c;
  };
  const SP = { ember: sprite(255, 96, 70, .22), dust: sprite(240, 214, 228, .3) };
  const petal = (() => { const c = document.createElement('canvas'); c.width = 40; c.height = 56; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 40, 56); g.addColorStop(0, '#d0203f'); g.addColorStop(.6, '#7a0c24'); g.addColorStop(1, '#3a0612');
    x.fillStyle = g; x.beginPath(); x.moveTo(20, 2); x.bezierCurveTo(44, 14, 40, 44, 20, 54); x.bezierCurveTo(0, 44, -4, 14, 20, 2); x.fill();
    x.strokeStyle = 'rgba(255,170,190,.35)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(20, 6); x.quadraticCurveTo(22, 28, 20, 50); x.stroke(); return c; })();
  const star = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(235,240,255,1)'); gr.addColorStop(.12, 'rgba(210,220,245,.55)'); gr.addColorStop(1, 'rgba(210,220,245,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    x.fillStyle = 'rgba(245,248,255,.95)'; x.beginPath(); x.moveTo(32, 0); x.lineTo(35, 29); x.lineTo(64, 32); x.lineTo(35, 35); x.lineTo(32, 64); x.lineTo(29, 35); x.lineTo(0, 32); x.lineTo(29, 29); x.fill(); return c; })();
  function spawn(kind, init) {
    const W = L.W, p = { kind, x: Math.random() * W, y: init ? Math.random() * H : (kind === 'petal' ? -80 : H + 40), ph: Math.random() * 6.28 };
    if (kind === 'ember') { p.r = 4 + Math.random() * 7; p.vy = -(26 + Math.random() * 46); p.vx = (Math.random() - .3) * 22; p.a = .35 + Math.random() * .5; }
    else if (kind === 'dust') { p.r = 2 + Math.random() * 5; p.vy = -(6 + Math.random() * 16); p.vx = (Math.random() - .5) * 12; p.a = .12 + Math.random() * .32; }
    else { p.r = 26 + Math.random() * 22; p.vy = 40 + Math.random() * 46; p.vx = (Math.random() - .6) * 36; p.a = .45 + Math.random() * .4; p.rot = Math.random() * 6.28; p.vr = (Math.random() - .5) * 1.1; p.flip = Math.random() * 6.28; }
    return p;
  }
  function fill() { parts = []; ['ember', 'dust', 'petal'].forEach(kd => { for (let i = 0; i < N[kd]; i++) parts.push(spawn(kd, true)); }); glints = []; }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, LOW ? 1.25 : 1.5);
    cv.width = Math.round(L.W * L.s * dpr); cv.height = Math.round(H * L.s * dpr); k = L.s * dpr;
  }
  function tick(now) {
    if (scr.classList.contains('off')) { running = false; ctx.clearRect(0, 0, cv.width, cv.height); return; }
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!document.hidden) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, 0, 0);
      const W = L.W;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]; p.ph += dt * .8;
        p.x += (p.vx + Math.sin(p.ph) * (p.kind === 'petal' ? 26 : 10)) * dt; p.y += p.vy * dt;
        if (p.kind === 'petal') { p.rot += p.vr * dt; p.flip += dt * 1.6; }
        if (p.y < -90 || p.y > H + 90 || p.x < -90 || p.x > W + 90) { parts[i] = spawn(p.kind, false); continue; }
        const edge = Math.min(1, p.y / 260 + .1, (H - p.y) / 300 + .1);
        if (p.kind === 'petal') {
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = p.a * edge * .85;
          const sx = Math.cos(p.flip), sc = p.r / 40; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(sc * (.35 + .65 * Math.abs(sx)), sc); ctx.drawImage(petal, -20, -28); ctx.restore();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          const tw = p.kind === 'ember' ? .55 + .45 * Math.sin(p.ph * 3.1) : .7 + .3 * Math.sin(p.ph * 1.7);
          ctx.globalAlpha = p.a * tw * edge; const s = p.r * 2.6; ctx.drawImage(SP[p.kind], p.x - s, p.y - s, s * 2, s * 2);
        }
      }
      // редкие серебряные блики
      ctx.globalCompositeOperation = 'lighter';
      if (now > nextGlint) { nextGlint = now + (LOW ? 1900 : 1200) + Math.random() * 1800; glints.push({ x: 60 + Math.random() * (W - 120), y: 120 + Math.random() * (H * .7), t: 0, d: 1.3 + Math.random() * .9, r: 26 + Math.random() * 30 }); if (glints.length > 4) glints.shift(); }
      glints = glints.filter(g => (g.t += dt) < g.d);
      glints.forEach(g => { const u = g.t / g.d, e = Math.sin(Math.PI * u); ctx.globalAlpha = .85 * e * e; const s = g.r * (.6 + .5 * e); ctx.drawImage(star, g.x - s, g.y - s, s * 2, s * 2); });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
    requestAnimationFrame(tick);
  }
  function start() { if (!parts.length) fill(); if (running) return; running = true; last = performance.now(); requestAnimationFrame(tick); }
  function stop() { running = false; }
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  window.TitleFXReady = true;
  return { start, stop, resize };
})();

const Audio2 = (() => {
  /* Музыка и эмбиент: HTMLAudio (потоковое воспроизведение, в памяти не держим) через WebAudio-громкость;
     короткие звуки: WebAudio-буферы. iOS не даёт менять audio.volume, поэтому вся громкость идёт через GainNode. */
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('rl_settings') || '{}') || {}; } catch (e) { }
  const st = Object.assign({ music: true, sound: true, mv: .85, sv: .85 }, saved);
  const AC = window.AudioContext || window.webkitAudioContext;
  const ua = navigator.userAgent;
  const useOgg = !!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') && !/iPhone|iPad|iPod/.test(ua) &&
    !(/Safari\//.test(ua) && !/Chrome|Chromium|Android|Edg|OPR|Firefox/.test(ua));
  const EXT = useOgg ? 'ogg' : 'mp3';
  const FADE = 1500;
  const BASE = { music: .9, amb: 1 };                 // файлы выровнены: музыка ≈ −16 LUFS, эмбиент ≈ −30 LUFS
  const SFXV = { tap: 1, menu_open: 1, menu_close: 1, choice: 1, paid: 1, notify: 1, spend: 1, shake: 1, flash: 1, heartbeat: 1, steps: 1, thunder: .9, sting_end: 1 };
  const DUCK = { paid: [.6, 900], notify: [.78, 700], thunder: [.5, 2400], heartbeat: [.7, 900], shake: [.7, 700], sting_end: [.35, 5600] };
  const PRELOAD = ['tap', 'menu_open', 'menu_close', 'choice', 'notify', 'spend', 'paid', 'shake'];
  let ctx = null, busM, busA, busS, duckG, unlocked = false, hidden = false, wasPlaying = [];
  const log = { music: [], sfx: [], errors: [], ev: [] };
  const mkSlot = () => { const el = new Audio(); el.preload = 'none'; el.loop = true; el.setAttribute('playsinline', ''); return { el, g: null, name: null, tok: 0 }; };
  const L = { music: { slots: [mkSlot(), mkSlot()], want: null, curName: null, cur: null, kind: 'music' },
              amb: { slots: [mkSlot(), mkSlot()], want: null, curName: null, cur: null, kind: 'amb' } };
  const allSlots = () => L.music.slots.concat(L.amb.slots);
  const silentUrl = (() => { try { const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); } catch (e) { return ''; } })();

  function ensureCtx() {
    if (ctx || !AC) return;
    try {
      ctx = new AC(); const mk = () => ctx.createGain();
      duckG = mk(); busM = mk(); busA = mk(); busS = mk();
      busM.connect(duckG); duckG.connect(ctx.destination); busA.connect(ctx.destination); busS.connect(ctx.destination);
      Object.values(L).forEach(l => l.slots.forEach(s => { const src = ctx.createMediaElementSource(s.el); s.g = mk(); s.g.gain.value = 0; src.connect(s.g); s.g.connect(l.kind === 'music' ? busM : busA); }));
      ctx.onstatechange = () => { if (ctx.state === 'interrupted') unlockedOk = false; };
      updateBuses(true);
    } catch (e) { ctx = null; log.errors.push('ctx ' + e); }
  }
  let unlockedOk = false;
  function ramp(param, v, ms) {
    const t = ctx.currentTime; try { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(v, t + Math.max(.005, ms / 1000)); } catch (e) { param.value = v; }
  }
  function updateBuses(now) {
    if (!ctx) return;
    ramp(busM.gain, st.music ? st.mv * BASE.music : 0, now ? 5 : 120);
    ramp(busA.gain, st.sound ? st.sv * BASE.amb : 0, now ? 5 : 120);
    ramp(busS.gain, st.sound ? st.sv : 0, now ? 5 : 60);
  }
  // без WebAudio: громкость через audio.volume (на iOS не работает, но там WebAudio есть)
  function fadeEl(s, to, ms) {
    const a = s.el, from = a.volume, t0 = performance.now(), id = (s.fid = (s.fid || 0) + 1);
    const f = now => { if (s.fid !== id) return; const k = Math.min(1, (now - t0) / ms); a.volume = Math.max(0, Math.min(1, from + (to - from) * k)); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  function setGain(s, to, ms, l) {
    if (ctx && s.g) ramp(s.g.gain, to, ms);
    else fadeEl(s, to * (l.kind === 'music' ? st.mv * BASE.music : st.sv * BASE.amb), ms);
  }
  function stopSlot(s, ms, l) {
    const tok = ++s.tok; setGain(s, 0, ms, l);
    setTimeout(() => { if (s.tok !== tok) return; try { s.el.pause(); s.el.removeAttribute('src'); s.el.load(); } catch (e) { } s.name = null; }, ms + 80);
  }
  function apply(l, ms) {
    const enabled = l.kind === 'music' ? st.music : st.sound;
    const target = (enabled && l.want) ? l.want : null;
    if (target && target === l.curName) { if (l.cur && l.cur.el.paused && !hidden && unlocked) l.cur.el.play().catch(() => { }); return; }
    const old = l.cur; if (old) stopSlot(old, ms == null ? FADE : ms, l);
    l.cur = null; l.curName = target;
    if (!target) { log.ev.push([Date.now(), l.kind, null]); return; }
    const s = l.slots.find(x => x !== old) || l.slots[0];
    const tok = ++s.tok; s.name = target;
    const url = P.audio + (l.kind === 'music' ? 'music_' : 'amb_') + target + '.' + EXT;
    try {
      s.el.loop = true; s.el.src = url;
      if (ctx && s.g) { s.g.gain.cancelScheduledValues(ctx.currentTime); s.g.gain.value = 0; } else s.el.volume = 0;
      const p = s.el.play();
      const ok = () => { if (s.tok !== tok) return; setGain(s, 1, ms == null ? FADE : ms, l); if (l.kind === 'music') log.music.push(target); log.ev.push([Date.now(), l.kind, target]); };
      if (p && p.then) p.then(ok).catch(e => { if (s.tok === tok) { log.errors.push('play ' + target + ' ' + (e && e.name)); } });
      else ok();
    } catch (e) { log.errors.push('apply ' + e); }
    l.cur = s;
  }
  function music(name) { name = (!name || name === 'stop' || name === 'none') ? null : name; L.music.want = name; if (unlocked) apply(L.music); }
  function amb(name) { name = (!name || name === 'stop' || name === 'none') ? null : name; L.amb.want = name; if (unlocked) apply(L.amb); }

  /* короткие звуки */
  const bufs = {}, loading = {};
  function getBuf(name) {
    if (bufs[name]) return Promise.resolve(bufs[name]);
    if (loading[name]) return loading[name];
    return loading[name] = fetch(P.audio + 'sfx_' + name + '.' + EXT).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); }))
      .then(b => bufs[name] = b).catch(e => { delete loading[name]; log.errors.push('sfx ' + name + ' ' + e); return null; });
  }
  function duck(name) {
    const d = DUCK[name]; if (!d || !ctx) return;
    ramp(duckG.gain, d[0], 90); clearTimeout(duck.t); duck.t = setTimeout(() => ramp(duckG.gain, 1, 900), d[1]);
  }
  function sfx(name) {
    if (!st.sound || !unlocked) return;
    log.sfx.push(name);
    if (!ctx) { try { const a = new Audio(P.audio + 'sfx_' + name + '.' + EXT); a.volume = Math.min(1, .8 * st.sv); a.play().catch(() => { }); } catch (e) { } return; }
    getBuf(name).then(b => {
      if (!b || ctx.state !== 'running') return;
      const src = ctx.createBufferSource(); src.buffer = b; const g = ctx.createGain(); g.gain.value = SFXV[name] == null ? 1 : SFXV[name];
      src.connect(g); g.connect(busS); src.start(); duck(name); log.ev.push([Date.now(), 'sfx', name]);
    });
  }
  function setOpt(k, v) {
    st[k] = v; try { localStorage.setItem('rl_settings', JSON.stringify(st)); } catch (e) { }
    if (k === 'music' || k === 'sound') { apply(L.music, 700); apply(L.amb, 700); }
    updateBuses();
    if (!ctx) { const l = L.music.cur; if (l) l.el.volume = st.mv * BASE.music; const a = L.amb.cur; if (a) a.el.volume = st.sv * BASE.amb; }
  }
  function toggleAll() { const on = !(st.music || st.sound); st.music = st.sound = on; setOpt('music', on); setOpt('sound', on); return on; }

  /* разблокировка по жесту (iOS/Safari): контекст, слоты audio-элементов, затем музыка */
  function unlock() {
    ensureCtx();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
    if (ctx) {
      if (ctx.state !== 'running') ctx.resume().catch(() => { });
      try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) { }
    }
    const first = !unlocked; unlocked = true;
    apply(L.music); apply(L.amb);
    if (first) {
      // «прогреваем» свободные элементы тишиной внутри жеста, чтобы потом они играли без жестов
      allSlots().forEach(s => { if (s.name || !silentUrl) return; try { s.el.loop = false; s.el.src = silentUrl; const p = s.el.play(); p && p.catch && p.catch(() => { }); } catch (e) { } });
      if (ctx) setTimeout(() => PRELOAD.forEach((n, i) => setTimeout(() => getBuf(n), i * 120)), 600);
    }
  }
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, () => {
    if (!unlocked || (ctx && ctx.state !== 'running') || allSlots().some(s => s.name && s.el.paused && !hidden)) unlock();
  }, true));

  /* вкладка скрыта: ставим всё на паузу, при возврате продолжаем */
  function onHide() { if (hidden) return; hidden = true; wasPlaying = allSlots().filter(s => s.name && !s.el.paused); wasPlaying.forEach(s => s.el.pause()); if (ctx && ctx.state === 'running') ctx.suspend().catch(() => { }); }
  function onShow() { if (!hidden) return; hidden = false; if (ctx) ctx.resume().catch(() => { }); wasPlaying.forEach(s => { if (s.name) s.el.play().catch(() => { }); }); wasPlaying = []; }
  document.addEventListener('visibilitychange', () => document.hidden ? onHide() : onShow());
  window.addEventListener('pagehide', onHide); window.addEventListener('pageshow', onShow);

  return { music, amb, sfx, sting: n => sfx(n || 'sting_end'), setOpt, toggleAll, unlock, resume: unlock, st, log, ext: EXT,
    get name() { return L.music.want; }, get ambName() { return L.amb.want; },
    get debug() { return { ctx: ctx && ctx.state, unlocked, hidden, ext: EXT, music: L.music.curName, amb: L.amb.curName, musicT: L.music.cur && L.music.cur.el.currentTime, ambT: L.amb.cur && L.amb.cur.el.currentTime,
      musicPaused: L.music.cur && L.music.cur.el.paused, mg: L.music.cur && L.music.cur.g && L.music.cur.g.gain.value, buses: ctx && [busM.gain.value, busA.gain.value, busS.gain.value], bufs: Object.keys(bufs) }; } };
})();

/* ---------------- Готовое оформление (если файлы есть) ---------------- */
const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const SKIN = {};
async function detectSkins() {
  const jobs = Object.entries(C.skins).filter(([, sk]) => sk.on).map(async ([key, sk]) => {
    const img = await loadImg(P.ui + sk.file); if (!img) { console.warn('Нет файла оформления', sk.file); return; }
    SKIN[key] = sk;
    $$('.skin-' + key).forEach(el => applySkin(el, key));
  });
  if (C.currency.icon) jobs.push(loadImg(P.ui + C.currency.icon).then(img => { if (img) { SKIN.currencyIcon = true; $$('.gem').forEach(g => markGem(g)); } }));
  await Promise.all(jobs);
}
function markGem(g) { if (SKIN.currencyIcon) { g.classList.add('custom'); g.style.backgroundImage = `url(${P.ui + C.currency.icon})`; } }
function applySkin(el, key) {
  const sk = SKIN[key]; if (!sk) return;
  el.classList.add('skinned');
  if (sk.slice) { el.style.borderWidth = sk.slice + 'px'; el.style.borderImage = `url(${P.ui + sk.file}) ${sk.slice} fill / ${sk.slice}px stretch`; }
  else { el.classList.add('custom'); el.style.background = `url(${P.ui + sk.file}) center/contain no-repeat`; }
  if (sk.pressed) {
    const on = () => { el.style.borderImageSource = `url(${P.ui + sk.pressed})`; };
    const off = () => { el.style.borderImageSource = `url(${P.ui + sk.file})`; };
    el.addEventListener('pointerdown', on); ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => el.addEventListener(e, off));
  }
}

/* ---------------- Сюжет (Ink) ---------------- */
let story = null;
const lastVals = {};
const STAT_IDS = C.stats.map(s => s.id).concat([C.fear.id]);
function newStory() {
  story = new inkjs.Story(storyContent);
  story.onError = (msg) => console.error('[Ink]', msg);
  STAT_IDS.forEach(id => {
    lastVals[id] = story.variablesState[id] || 0;
    try { story.ObserveVariable(id, (name, val) => onStatChange(name, val)); } catch (e) { console.warn('В сценарии нет переменной стата', id); }
  });
}
function statInfo(id) { return id === C.fear.id ? C.fear : C.stats.find(s => s.id === id); }
function onStatChange(id, val) {
  const prev = lastVals[id] || 0; lastVals[id] = val;
  const d = val - prev; if (!d) return;
  const info = statInfo(id); if (!info) return;
  notify({ icon: P.ui + info.icon, name: (d > 0 ? '+' : '\u2212') + Math.abs(d) + ' ' + info.name, sub: '', val: '', minus: d < 0 });
}

/* ---------------- Фон ---------------- */
const view = { bg: null, chars: {}, cg: null };
let bgFront = $('#bgA'), bgBack = $('#bgB');
function buildSceneFx(layer, name) {
  const fx = $('.bg-fx', layer); fx.innerHTML = '';
  const sc = (C.scenes || {})[name]; if (!sc) return;
  (sc.rays || []).forEach(r => {
    const el = document.createElement('div'); el.className = 'ray';
    const W = Math.max(r.w, r.w2), a = (W - r.w) / 2 / W * 100, b = (W - r.w2) / 2 / W * 100;
    el.style.cssText = `left:${r.x - W / 2}px;top:${r.y}px;width:${W}px;height:${r.h}px;--c:${r.color};--o:${r.opacity}`;
    el.style.clipPath = `polygon(${a}% 0,${100 - a}% 0,${100 - b}% 100%,${b}% 100%)`;
    fx.appendChild(el);
  });
  (sc.glows || []).forEach((g, i) => {
    const el = document.createElement('div'); el.className = 'glow' + (g.flicker ? ' flicker' : '') + (g.pulse ? ' pulse' : '');
    el.style.cssText = `left:${g.x - g.r}px;top:${g.y - g.r}px;width:${g.r * 2}px;height:${g.r * 2}px;--c:${g.color};animation-delay:${-i * 0.73}s`;
    fx.appendChild(el);
  });
}
function setFog(f, el) {
  el = el || $('#fog');
  if (!f) { el.style.opacity = 0; return; }
  el.style.top = f.y + 'px'; el.style.height = f.h + 'px'; el.style.opacity = Math.min(1, f.opacity * 1.5);
}
function setBg(name, instant) {
  if (!name || name === view.bg) return;
  view.bg = name;
  const url = P.bg + 'bg_' + name + '.jpg';
  const next = bgBack; bgBack = bgFront; bgFront = next;
  const sc = (C.scenes || {})[name] || {};
  const go = (u) => {
    $('.bg-img', next).style.backgroundImage = `url(${u})`;
    buildSceneFx(next, name); setFog(sc.fog);
    if (sc.weather) { FX.set(sc.weather); view.weather = sc.weather; }
    if (instant) { next.style.transition = 'none'; bgBack.style.transition = 'none'; }
    next.classList.add('on'); if (!LOW) next.classList.add('kb'); bgBack.classList.remove('on');
    if (instant) requestAnimationFrame(() => { next.style.transition = ''; bgBack.style.transition = ''; });
    const old = bgBack; // старый фон выгружаем из памяти, когда он уже невидим
    setTimeout(() => { if (!old.classList.contains('on')) { old.classList.remove('kb'); $('.bg-img', old).style.backgroundImage = ''; $('.bg-fx', old).innerHTML = ''; } }, 1800);
  };
  loadImg(url).then(img => { if (!img) { // png тоже подойдёт
      const u2 = P.bg + 'bg_' + name + '.png'; loadImg(u2).then(i2 => { if (!i2) console.warn('Нет фона', url); go(i2 ? u2 : url); }); return; }
    go(url); });
}
function setCg(name) {
  const el = $('#cg');
  if (!name || name === 'off' || name === 'none') { el.classList.remove('on'); view.cg = null; return; }
  view.cg = name; el.style.backgroundImage = `url(${P.cg}cg_${name}.jpg)`; el.classList.add('on');
}

/* ---------------- Персонажи ---------------- */
const chars = {};
function charDef(id) { return C.characters[id]; }
function ensureChar(id) {
  if (chars[id]) return chars[id];
  const d = charDef(id); if (!d) { console.warn('Неизвестный персонаж', id); return null; }
  if (d.art === false) { // картинок пока нет: только запоминаем состояние, ничего не рисуем
    return (chars[id] = { id, el: document.createElement('div'), faceSlot: document.createElement('div'), face: null, emo: null, shown: false, noArt: true });
  }
  const el = document.createElement('div'); el.className = 'char ' + (d.side === 'left' ? 'left' : 'right');
  const br = document.createElement('div'); br.className = 'breath'; el.appendChild(br);
  const layer = (file) => { const i = new Image(); i.alt = ''; i.draggable = false; i.src = P.char + file; i.onerror = () => { i.style.display = 'none'; }; br.appendChild(i); return i; };
  const L2 = {};
  if (d.heroine && d.hairBack) L2.hairBack = layer(`${d.file}_hair_${d.hairBack}_back.png`);
  L2.body = layer(`${d.file}_body.png`);
  if (d.outfit) L2.outfit = layer(`${d.file}_outfit_${d.outfit}.png`);
  const faceSlot = document.createElement('div'); faceSlot.style.cssText = 'position:absolute;inset:0'; br.appendChild(faceSlot);
  if (d.heroine && d.makeup) L2.makeup = layer(`${d.file}_makeup_${d.makeup}.png`);
  if (d.heroine && d.hairFront) L2.hairFront = layer(`${d.file}_hair_${d.hairFront}_front.png`);
  $('#chars').appendChild(el);
  return (chars[id] = { id, el, faceSlot, face: null, emo: null, shown: false });
}
function setEmo(id, emo, instant) {
  const c = ensureChar(id); if (!c || !emo || emo === c.emo) return; c.emo = emo;
  const d = charDef(id);
  if (c.noArt) return;
  const img = new Image(); img.alt = ''; img.draggable = false;
  img.onerror = () => { img.remove(); console.warn('Нет эмоции', id, emo); };
  const old = c.face; c.face = img;
  if (!instant && old) img.classList.add('out');
  img.src = P.char + `${d.file}_face_${emo}.png`;
  c.faceSlot.appendChild(img);
  const swap = () => { requestAnimationFrame(() => { img.classList.remove('out'); if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 350); } }); };
  if (instant) { if (old) old.remove(); } else if (img.decode) img.decode().then(swap, swap); else swap();
}
function showChar(id, emo, instant) {
  const c = ensureChar(id); if (!c) return;
  setEmo(id, emo || c.emo || charDef(id).face || 'neutral', true);
  c.shown = true;
  if (instant) { c.el.style.transition = 'none'; c.el.classList.add('on'); c.el.offsetWidth; c.el.style.transition = ''; }
  else requestAnimationFrame(() => requestAnimationFrame(() => c.el.classList.add('on')));
}
function hideChar(id) {
  const ids = id === 'all' ? Object.keys(chars) : [id];
  ids.forEach(i => { const c = chars[i]; if (c) { c.shown = false; c.el.classList.remove('on', 'dim', 'front'); } });
}
function setSpeaker(id, kind) {
  Object.values(chars).forEach(c => {
    if (!c.shown) return;
    const active = kind === 'narration' ? true : (kind === 'thought' ? !!charDef(c.id).heroine : c.id === id);
    const anyOnStage = kind === 'dialog' && id && chars[id] && chars[id].shown;
    c.el.classList.toggle('dim', (kind === 'thought' || anyOnStage) && !active);
    c.el.classList.toggle('front', active && kind !== 'narration');
  });
}

/* ---------------- Текст ---------------- */
let typing = null;
function parseLine(raw) {
  const text = raw.trim();
  const m = text.match(/^([^:.!?«»"]{1,24}):\s+([\s\S]+)$/);
  if (m) {
    const who = m[1].trim();
    if (who.toLowerCase() === C.thoughtWord.toLowerCase()) return { kind: 'thought', text: m[2] };
    const id = NAME_TO_ID[who.toLowerCase()];
    if (id || (/^[A-ZА-ЯЁ]/.test(who) && who.split(/\s+/).length <= 3)) return { kind: 'dialog', name: who, id: id || null, text: m[2] };
  }
  return { kind: 'narration', text };
}
function showLine(line) {
  hideChoices();
  const box = boxes[line.kind];
  Object.entries(boxes).forEach(([k, b]) => { if (k !== line.kind) b.classList.remove('show', 'done'); });
  if (line.kind === 'dialog') {
    const np = $('.nameplate', box);
    if ($('.name', box).textContent !== line.name || !box.classList.contains('show')) { np.classList.remove('pop'); np.offsetWidth; np.classList.add('pop'); }
    $('.name', box).textContent = line.name;
    const side = line.id ? charDef(line.id).side : 'right';
    box.classList.toggle('right', side === 'right');
    box.classList.toggle('minor', !line.id);
  }
  setSpeaker(line.id, line.kind);
  const wasShown = box.classList.contains('show');
  const from = wasShown ? box.offsetHeight : 0;
  const tEl = $('.text', box); tEl.innerHTML = '';
  const frag = document.createDocumentFragment(); const spans = []; const times = []; let t = 0;
  const speed = C.textSpeed || 70;
  for (const ch of line.text) {
    const sp = document.createElement('span'); sp.textContent = ch; frag.appendChild(sp); spans.push(sp);
    times.push(t); t += 1000 / speed;
    if ('.!?…'.includes(ch)) t += 160; else if (',;—'.includes(ch)) t += 60;
  }
  tEl.appendChild(frag);
  box.style.height = 'auto';
  const to = box.offsetHeight;
  placeBox(box, to);
  if (wasShown && Math.abs(from - to) > 2) {
    box.style.height = from + 'px'; box.offsetHeight; box.style.height = to + 'px';
    clearTimeout(box._ht); box._ht = setTimeout(() => { box.style.height = ''; }, 420);
  } else box.style.height = '';
  box.classList.add('show'); box.classList.remove('done');
  if (typing) cancelAnimationFrame(typing.raf);
  const t0 = performance.now() + (wasShown ? 60 : 260); let i = 0;
  typing = { spans, raf: 0, box };
  const tick = now => {
    const el = now - t0;
    while (i < spans.length && times[i] <= el) spans[i++].classList.add('v');
    if (i < spans.length) typing.raf = requestAnimationFrame(tick); else { box.classList.add('done'); typing = null; }
  };
  typing.raf = requestAnimationFrame(tick);
}
/* Окно реплики и мыслей стоит верхним краем на уровне пояса и растёт вниз, поэтому плашка с именем
   не прыгает от реплики к реплике. Очень длинный текст сдвигает окно вверх ровно настолько, чтобы влезть. */
function placeBox(box, h) {
  if (box.id === 'narration') return;
  const top = (C.layout && C.layout.dialogTop) || 1640;
  const maxTop = 2560 - L.safeBot - 70 - h;
  box.style.top = Math.max(300, Math.min(top, maxTop)) + 'px';
}
function fitBoxes() { Object.values(boxes).forEach(b => { if (b.classList.contains('show')) placeBox(b, b.offsetHeight); }); }
function completeTyping() { if (!typing) return; cancelAnimationFrame(typing.raf); typing.spans.forEach(s => s.classList.add('v')); typing.box.classList.add('done'); typing = null; }
function hideBoxes() { Object.values(boxes).forEach(b => b.classList.remove('show', 'done')); }

/* ---------------- Метки (теги) ---------------- */
function parseTag(t) {
  const m = t.trim().match(/^([a-zA-Zа-яА-ЯёЁ_]+)\s*:?\s*(.*)$/); if (!m) return null;
  return { key: m[1].toLowerCase(), val: m[2].trim(), args: m[2].trim().split(/\s+/).filter(Boolean) };
}
async function applyTags(tags, instant) {
  const list = tags.map(parseTag).filter(Boolean);
  const fade = !instant && list.some(t => t.key === 'effect' && t.args[0] === 'fade');
  if (fade) { $('#fx-fade').classList.add('on'); hideBoxes(); await wait(650); }
  for (const t of list) {
    switch (t.key) {
      case 'bg': setBg(t.args[0], instant || fade); break;
      case 'cg': setCg(t.args[0]); break;
      case 'show': showChar(t.args[0], t.args[1], instant || fade); break;
      case 'hide': hideChar(t.args[0]); break;
      case 'emo': if (chars[t.args[0]] && chars[t.args[0]].shown) setEmo(t.args[0], t.args[1], instant); else { const c = ensureChar(t.args[0]); if (c) c.emo = null, setEmo(t.args[0], t.args[1], true); } break;
      case 'music': Audio2.music(t.args[0]); break;
      case 'ambient': Audio2.amb(t.args[0]); break;
      case 'sfx': if (!instant) Audio2.sfx(t.args[0]); break;
      case 'weather': FX.set(t.args[0] || 'none'); view.weather = t.args[0]; break;
      case 'effect': if (!instant) effect(t.args[0]); break;
      case 'stat': if (!instant) statTag(t.args[0], t.args[1]); break;
      case 'notify': if (!instant) notify({ name: t.val, sub: '', val: '', icon: null }); break;
      case 'paid': case 'hint': break;
      default: console.warn('Неизвестная метка:', t.key);
    }
  }
  if (fade) { await wait(250); $('#fx-fade').classList.remove('on'); await wait(450); }
}
function statTag(id, delta) {
  if (!(id in lastVals)) { console.warn('Нет стата', id); return; }
  const d = parseInt(String(delta).replace('−', '-'), 10) || 0;
  story.variablesState[id] = (story.variablesState[id] || 0) + d;
  onStatChange(id, story.variablesState[id]);
}
function effect(name) {
  if (name === 'shake') { shaker.classList.remove('shake'); shaker.offsetWidth; shaker.classList.add('shake'); Audio2.sfx('shake'); }
  if (name === 'flash' || name === 'redflash') {
    Audio2.sfx(name === 'redflash' ? 'heartbeat' : 'flash');
    const f = $('#fx-flash'); f.classList.toggle('red', name === 'redflash'); f.classList.remove('go'); f.offsetWidth; f.classList.add('go');
  }
}

/* ---------------- Уведомления ---------------- */
const nq = []; let nBusy = false;
function notify(n) { nq.push(n); if (!nBusy) runNotify(); }
async function runNotify() {
  nBusy = true;
  while (nq.length) {
    const n = nq.shift();
    const el = document.createElement('div'); el.className = 'notify skin-notify' + (n.minus ? ' minus' : '');
    el.innerHTML = `<i class="n-shine"></i>` + (n.icon ? `<div class="n-ic"><img alt="" src="${n.icon}"></div>` : '') +
      `<div class="n-txt"><div class="n-sub"></div><div class="n-name"></div></div><div class="n-val"></div>`;
    $('.n-name', el).textContent = n.name; $('.n-sub', el).textContent = n.sub || ''; $('.n-val', el).textContent = n.val || '';
    if (!n.icon) el.classList.add('noicon');
    applySkin(el, 'notify');
    $('#notify-wrap').appendChild(el);
    Audio2.sfx('notify');
    await wait(30); el.classList.add('in');
    await wait(2600);
    el.classList.add('out'); await wait(350);
    setTimeout(() => el.remove(), 400);
  }
  nBusy = false;
}

/* ---------------- Валюта ---------------- */
let currency = C.currency.start;
function setCurrency(v, anim) {
  const el = $('#currency-val'), from = currency; currency = v;
  if (!anim) { el.textContent = v; return; }
  $('#currency').classList.remove('bump'); $('#currency').offsetWidth; $('#currency').classList.add('bump');
  const t0 = performance.now();
  const f = now => { const k = Math.min(1, (now - t0) / 700); el.textContent = Math.round(from + (v - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}
function spend(p) { let v = currency - p; if (v < 0) v = C.currency.start; setCurrency(v, true); setTimeout(() => Audio2.sfx('spend'), 320); }

/* ---------------- Выборы ---------------- */
let mode = 'loading', busy = false;
function showChoices() {
  mode = 'choice'; hideBoxes(); setSpeaker(null, 'narration');
  $('#art-shade').classList.add('deep');
  const list = $('.list', elChoices); list.innerHTML = '';
  let hint = null;
  story.currentChoices.forEach((ch, i) => {
    const tags = (ch.tags || []).map(parseTag).filter(Boolean);
    const paid = tags.find(t => t.key === 'paid'); const h = tags.find(t => t.key === 'hint');
    if (h && !hint) hint = h.val || 'Этот выбор повлияет на историю';
    const b = document.createElement('button'); b.className = 'choice' + (paid ? ' paid skin-choicePaid' : ' skin-choice');
    b.style.transitionDelay = (0.08 + i * 0.09) + 's';
    b.innerHTML = `<span class="ctext"></span>` + (paid ? `<span class="price"><span class="gem"></span><span>${parseInt(paid.val, 10) || 0}</span></span><span class="shine"></span>` : '');
    $('.ctext', b).textContent = ch.text;
    if (paid) markGem($('.gem', b));
    applySkin(b, paid ? 'choicePaid' : 'choice');
    b.addEventListener('click', e => { e.stopPropagation(); pick(i, b, paid ? parseInt(paid.val, 10) || 0 : 0); });
    list.appendChild(b);
  });
  const hEl = $('.hint', elChoices);
  if (hint) { hEl.innerHTML = '<span></span>'; hEl.lastChild.textContent = hint; hEl.classList.add('on'); } else hEl.classList.remove('on');
  fitChoices();
  elChoices.classList.remove('leaving');
  requestAnimationFrame(() => requestAnimationFrame(() => elChoices.classList.add('show')));
  save(true);
}
// длинный выбор в две строки получает высокую рамку (острия не искажаются)
function fitChoices() {
  $$('.choice', elChoices).forEach(b => { b.classList.remove('two'); if (b.offsetHeight > 185) b.classList.add('two'); });
}
async function pick(i, btn, price) {
  if (mode !== 'choice' || busy) return; busy = true;
  btn.classList.add('picked'); elChoices.classList.add('leaving');
  $$('.choice', elChoices).forEach(b => { b.style.transitionDelay = '0s'; });
  Audio2.sfx(price ? 'paid' : 'choice');
  if (price) spend(price);
  await wait(520);
  hideChoices();
  story.ChooseChoiceIndex(i);
  mode = 'play'; busy = false;
  step();
}
function hideChoices() { elChoices.classList.remove('show'); $('#art-shade').classList.remove('deep'); }

/* ---------------- Ход истории ---------------- */
let lastLine = null;
async function step() {
  if (busy) return;
  if (story.canContinue) {
    busy = true;
    const text = story.Continue();
    const tags = story.currentTags || [];
    await applyTags(tags);
    busy = false;
    if (!text.trim()) return step();
    lastLine = Object.assign(parseLine(text), { tags });
    showLine(lastLine);
    save(false);
  } else if (story.currentChoices.length) {
    showChoices();
  } else {
    endEpisode();
  }
}
function advance() {
  if (mode !== 'play' || busy) return;
  if (typing) { completeTyping(); return; }
  step();
}

/* ---------------- Сохранение ---------------- */
function save(atChoice) {
  try {
    const data = {
      v: 1, ink: story.state.ToJson(), atChoice, line: lastLine, currency,
      view: { bg: view.bg, weather: FX.mode, music: Audio2.name, amb: Audio2.ambName, cg: view.cg,
        chars: Object.fromEntries(Object.values(chars).map(c => [c.id, { shown: c.shown, emo: c.emo }])) },
    };
    localStorage.setItem(C.saveKey, JSON.stringify(data));
  } catch (e) { console.warn('Не удалось сохранить', e); }
}
function readSave() { try { const d = JSON.parse(localStorage.getItem(C.saveKey)); return d && d.ink ? d : null; } catch (e) { return null; } }
function clearSave() { localStorage.removeItem(C.saveKey); }
function resetView() {
  Object.keys(chars).forEach(id => { chars[id].el.remove(); delete chars[id]; });
  view.bg = null; view.cg = null; $$('.bg-layer').forEach(b => { b.classList.remove('on', 'kb'); $('.bg-img', b).style.backgroundImage = ''; $('.bg-fx', b).innerHTML = ''; }); setFog(null);
  $('#cg').classList.remove('on'); hideBoxes(); hideChoices(); FX.set(C.weather || 'none');
}
function restore(d) {
  newStory(); story.state.LoadJson(d.ink);
  STAT_IDS.forEach(id => { lastVals[id] = story.variablesState[id] || 0; });
  resetView(); setCurrency(d.currency != null ? d.currency : C.currency.start);
  const v = d.view || {};
  if (v.bg) setBg(v.bg, true);
  if (v.cg) setCg(v.cg);
  FX.set(v.weather || 'none');
  if (v.music) Audio2.music(v.music);
  if (v.amb) Audio2.amb(v.amb);
  Object.entries(v.chars || {}).forEach(([id, c]) => { if (c.shown) showChar(id, c.emo, true); else if (c.emo) { const cc = ensureChar(id); if (cc) setEmo(id, c.emo, true); } });
  lastLine = d.line;
  if (d.atChoice && story.currentChoices.length) showChoices();
  else if (d.line) showLine(d.line);
  else step();
}

/* ---------------- Экраны ---------------- */
async function startGame(fromSave) {
  if (mode === 'starting') return;
  const d = fromSave ? readSave() : null;
  mode = 'starting';
  const scr = $('#screen-loading'), fade = $('#fx-fade');
  if (scr.classList.contains('show')) {
    scr.classList.add('leaving'); fade.classList.add('on');
    await wait(900);
    scr.classList.remove('show', 'leaving'); scr.classList.add('off'); TitleFX.stop(); // обложка выгружается из памяти
    setTimeout(() => fade.classList.remove('on'), 250);
  }
  app.classList.add('playing');
  Audio2.resume();
  mode = 'play'; busy = false;
  if (d) restore(d);
  else { clearSave(); newStory(); resetView(); setCurrency(C.currency.start); setTimeout(step, 700); }
}
function toTitle() {
  closeMenu(); closePanel(); hideBoxes(); hideChoices();
  app.classList.remove('playing'); mode = 'title';
  $('#screen-end').classList.remove('show');
  Audio2.amb(null); Audio2.music('title');
  const has = !!readSave();
  $('#btn-start span').textContent = has ? 'Продолжить' : 'Начать';
  $('#btn-restart').classList.toggle('on', has);
  const sl = $('#screen-loading'); sl.classList.remove('off'); TitleFX.start();
  requestAnimationFrame(() => requestAnimationFrame(() => sl.classList.add('show')));
  FX.set('none');
}
function endEpisode() {
  mode = 'end'; hideBoxes(); clearSave();
  const wrap = $('.end-stats'); wrap.innerHTML = '';
  wrap.appendChild(statsRow(true));
  $('#screen-end').classList.add('show');
  Audio2.sting('sting_end');
}

/* ---------------- Меню и панели ---------------- */
function openMenu() { if (mode !== 'play' && mode !== 'choice') return; if (!app.classList.contains('menu-open')) Audio2.sfx('menu_open'); app.classList.add('menu-open'); }
function closeMenu() { if (app.classList.contains('menu-open')) Audio2.sfx('menu_close'); app.classList.remove('menu-open'); }
const PANEL = $('#panel');
let panelOpen = false;
/* Все 5 статов одинаково: значок и число. Название одно, показывается по нажатию на значок. */
function statsRow(compact) {
  const row = document.createElement('div'); row.className = 'stat-row' + (compact ? ' compact' : '');
  const cap = document.createElement('div'); cap.className = 'stat-cap'; cap.innerHTML = '&nbsp;';
  let capT = 0;
  C.stats.concat([C.fear]).forEach(info => {
    const v = story ? (story.variablesState[info.id] || 0) : 0;
    const c = document.createElement('div'); c.className = 'stat-item';
    c.innerHTML = `<div class="medal"><img alt="" src="${P.ui + info.icon}"></div><div class="s-val">${v < 0 ? '\u2212' + Math.abs(v) : v}</div>`;
    c.addEventListener('click', e => {
      e.stopPropagation(); cap.textContent = info.name; cap.classList.add('on'); clearTimeout(capT);
      capT = setTimeout(() => { cap.classList.remove('on'); }, 2200);
    });
    row.appendChild(c);
  });
  const box = document.createElement('div'); box.className = 'stats-wrap'; box.appendChild(row); box.appendChild(cap);
  return box;
}
function openPanel(kind) {
  closeMenu();
  const titles = { stats: 'Характеристики', wardrobe: 'Гардероб', relations: 'Отношения', settings: 'Настройки', exit: 'Выход' };
  $('.panel-title', PANEL).textContent = titles[kind] || '';
  const body = $('.panel-body', PANEL); body.innerHTML = '';
  if (kind === 'stats') {
    body.appendChild(statsRow(false));
  } else if (kind === 'settings') {
    [['music', 'Музыка', 'ic-music'], ['sound', 'Звуки', 'ic-sound']].forEach(([k, n, ic]) => {
      const r = document.createElement('div'); r.className = 'set-row';
      const vk = k === 'music' ? 'mv' : 'sv';
      r.innerHTML = `<i class="ic ${ic}"></i><div class="set-name">${n}</div><button class="toggle ${Audio2.st[k] ? 'on' : ''}" aria-label="${n}"></button><input class="vol" type="range" min="0" max="100" step="1" value="${Math.round(Audio2.st[vk] * 100)}" aria-label="${n}: громкость">`;
      $('.toggle', r).addEventListener('click', e => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); Audio2.setOpt(k, on); syncSoundBtn(); });
      const rg = $('.vol', r); const paint = () => rg.style.setProperty('--p', rg.value + '%'); paint();
      rg.addEventListener('input', () => { paint(); Audio2.setOpt(vk, rg.value / 100); });
      rg.addEventListener('change', () => { if (k === 'sound') Audio2.sfx('choice'); });
      rg.addEventListener('click', e => e.stopPropagation());
      body.appendChild(r);
    });
  } else if (kind === 'exit') {
    body.innerHTML = `<div class="confirm"><p>Выйти в главное меню?<br>Прогресс сохранится автоматически.</p><div class="btn-row"><button class="btn" data-a="stay">Остаться</button><button class="btn primary" data-a="exit">Выйти</button></div></div>`;
    $('[data-a=stay]', body).addEventListener('click', closePanel);
    $('[data-a=exit]', body).addEventListener('click', () => { save(mode === 'choice'); toTitle(); });
  } else {
    const ic = { wardrobe: 'ic-wardrobe', relations: 'ic-relations' }[kind];
    body.innerHTML = `<div class="soon"><div class="medal lg"><i class="ic ${ic}"></i></div><h3>Скоро</h3><p>${kind === 'wardrobe' ? 'Здесь можно будет менять причёску, макияж и наряд героини.' : 'Здесь появятся фавориты и шкала ваших отношений с каждым из них.'}</p></div>`;
  }
  if (!panelOpen) Audio2.sfx('menu_open');
  PANEL.classList.add('show'); panelOpen = true;
}
function closePanel() { if (panelOpen) Audio2.sfx('menu_close'); PANEL.classList.remove('show'); panelOpen = false; }

/* ---------------- Ввод ---------------- */
function logicalPoint(e) { return { x: (e.clientX - L.left) / L.s, y: (e.clientY - L.top) / L.s }; }
$('#ui').addEventListener('click', e => {
  if (app.classList.contains('menu-open') && !e.target.closest('#menu, #menu-btn')) { closeMenu(); return; }
  if (panelOpen || mode !== 'play') return;
  if (e.target.closest('button, #menu, .panel, #choices.show')) return;
  const p = logicalPoint(e);
  if (p.x > L.W - 280 && p.y < L.safeTop + 280) return; // правый верхний угол - зона меню
  advance();
});
$('#menu-btn').addEventListener('click', e => { e.stopPropagation(); if (app.classList.contains('menu-open')) closeMenu(); else openMenu(); });
const soundBtn = $('#menu [data-act=sound]');
const syncSoundBtn = () => { const on = Audio2.st.music || Audio2.st.sound; $('span', soundBtn).textContent = on ? 'Звук: включён' : 'Звук: выключен'; soundBtn.classList.toggle('muted', !on); };
syncSoundBtn();
soundBtn.addEventListener('click', e => { e.stopPropagation(); const on = Audio2.toggleAll(); syncSoundBtn(); if (on) Audio2.sfx('tap'); });
$$('#menu button[data-panel]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openPanel(b.dataset.panel); }));
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.btn-start, .btn, .toggle'); if (b) Audio2.sfx('tap'); }, true);
$('.panel-close').addEventListener('click', e => { e.stopPropagation(); closePanel(); });
PANEL.addEventListener('click', e => { if (e.target === PANEL) closePanel(); });
$('#btn-start').addEventListener('click', e => { e.stopPropagation(); startGame(!!readSave()); });
$('#btn-restart').addEventListener('click', e => { e.stopPropagation(); clearSave(); startGame(false); });
$('#btn-finish').addEventListener('click', e => { e.stopPropagation(); toTitle(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (panelOpen) closePanel(); else if (app.classList.contains('menu-open')) closeMenu(); else if (mode === 'play') openMenu(); return; }
  if ((e.key === ' ' || e.key === 'Enter') && !panelOpen && !app.classList.contains('menu-open')) { e.preventDefault(); advance(); }
});
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && story && mode === 'play') save(false); });
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 300));
if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);

/* ---------------- Параллакс и обложка ---------------- */
const PX = { tx: 0, ty: 0, x: 0, y: 0 };
window.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; PX.tx = (e.clientX / innerWidth - .5) * 2; PX.ty = (e.clientY / innerHeight - .5) * 2; });
const pxEls = { bg: $$('.bg-img'), fog: [] };
if (!LOW) (function pxTick(t) {
  const dx = PX.tx + Math.sin(t / 6100) * .45, dy = PX.ty + Math.cos(t / 8300) * .35;
  PX.x += (dx - PX.x) * .045; PX.y += (dy - PX.y) * .045;
  const tr = (k, s) => `translate(${(-PX.x * k).toFixed(2)}px,${(-PX.y * k * .6).toFixed(2)}px)` + (s ? ` scale(${s})` : '');
  pxEls.bg.forEach(e => { e.style.transform = tr(16, 1.05); });
  pxEls.fog.forEach(e => { e.style.transform = tr(42); });
  requestAnimationFrame(pxTick);
})(0);

/* ---------------- Загрузка ---------------- */
async function boot() {
  layout();
  if (/[?&]reset\b/.test(location.search)) clearSave();
  $('#screen-loading').classList.add('show');
  TitleFX.start();
  const tipEl = $('.loader-tip'); let tipI = 0;
  const showTip = () => { if (!C.tips || !C.tips.length) return; tipEl.classList.remove('on'); setTimeout(() => { tipEl.textContent = C.tips[tipI++ % C.tips.length]; tipEl.classList.add('on'); }, 350); };
  showTip(); const tipTimer = setInterval(showTip, 2600);
  const src = JSON.stringify(storyContent);
  const urls = new Set([P.ui + 'ui_logo.png']);   // нужны сразу: грузим как картинки
  const warmUrls = new Set();                                                       // остальное только прогреваем в кеш, без декодирования
  C.stats.concat([C.fear]).forEach(s => urls.add(P.ui + s.icon));
  ['assets/fx/fogc_a.png', ...['dialog', 'thought', 'narration', 'nameplate', 'nameplate_minor', 'choice', 'choice_paid', 'choice2', 'choice_paid2', 'currency', 'menu', 'panel', 'menu_item', 'menu_item_on', 'card', 'medal', 'fear_track', 'toggle_off', 'toggle_on', 'knob', 'btn', 'btn_primary', 'btn_cta', 'bar_track', 'bar_fill', 'notify', 'gem'].map(n => P.ui + 'frame/' + n + '.png')].forEach(u => warmUrls.add(u));
  for (const m of src.matchAll(/\^(bg|show|emo|cg):\s*([a-z0-9_]+)(?:\s+([a-z0-9_]+))?/g)) {
    if (m[1] === 'bg') warmUrls.add(P.bg + 'bg_' + m[2] + '.jpg');
    else if (m[1] === 'cg') { if (m[2] !== 'off') warmUrls.add(P.cg + 'cg_' + m[2] + '.jpg'); }
    else { const d = charDef(m[2]); if (d && d.art !== false) { warmUrls.add(P.char + d.file + '_body.png'); warmUrls.add(P.char + `${d.file}_face_${m[3] || d.face || 'neutral'}.png`); } }
  }
  const list = [...urls], warm = [...warmUrls]; let done = 0; const total = list.length + warm.length + 2;
  const fill = $('.loader .fill'), pct = $('.loader .pct');
  let shown = 0; const t0 = performance.now(); const MIN = 2200;
  const paint = () => {
    const real = done / total, timeK = Math.min(1, (performance.now() - t0) / MIN);
    const target = Math.min(real, timeK); shown += (target - shown) * .18;
    fill.style.width = (shown * 100).toFixed(1) + '%'; pct.textContent = Math.round(shown * 100) + '%';
    if (shown < .995) requestAnimationFrame(paint); else { fill.style.width = '100%'; pct.textContent = '100%'; finished(); }
  };
  requestAnimationFrame(paint);
  const fonts = document.fonts ? Promise.all(['600 60px Cormorant', 'italic 500 60px Cormorant', '400 50px Lora'].map(f => document.fonts.load(f, 'Аа'))).catch(() => {}) : Promise.resolve();
  fonts.then(() => done++);
  detectSkins().then(() => done++);
  list.forEach(u => loadImg(u).then(img => { done++; if (!img) console.warn('Не найден файл', u); }));
  warm.forEach(u => (window.fetch ? fetch(u).then(r => { if (!r.ok) console.warn('Не найден файл', u); return r.blob(); }).catch(() => loadImg(u)) : loadImg(u)).then(() => { done++; }));
  let fin = false;
  function finished() {
    if (fin) return; fin = true; clearInterval(tipTimer);
    $('.loader').classList.add('done');
    const has = !!readSave();
    $('#btn-start span').textContent = has ? 'Продолжить' : 'Начать';
    $('#btn-restart').classList.toggle('on', has);
    setTimeout(() => $('.start-wrap').classList.add('show'), 300);
    mode = 'title';
    Audio2.music('title');   // сыграет после первого касания (ограничение браузеров)
  }
}

window.VN = { get textRatio() { return VN_DBG.textRatio; }, get tsa() { return TF.tsa; }, get zoomMode() { return ZOOM; }, fixTextScale, audio: Audio2, get story() { return story; }, get mode() { return mode; }, get typing() { return !!typing; }, advance, openPanel, closePanel, openMenu, closeMenu, startGame, toTitle, effect, notify, readSave, layout, fitChoices };
boot();
})();
