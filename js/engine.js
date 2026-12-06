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
const ZOOM = !!(window.CSS && CSS.supports && CSS.supports('zoom', '1'));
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
  FX.resize();
}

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
const Audio2 = (() => {
  const st = Object.assign({ music: true, sound: true }, JSON.parse(localStorage.getItem('rl_settings') || '{}'));
  let cur = null, curName = null;
  const fade = (a, to, ms, done) => {
    const from = a.volume, t0 = performance.now(), id = (a._fadeId = (a._fadeId || 0) + 1);
    const f = now => {
      if (a._fadeId !== id) return; // запущено новое затухание
      const k = Math.min(1, (now - t0) / ms); a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(f); else done && done();
    };
    requestAnimationFrame(f);
  };
  function music(name) {
    if (name === curName) return; const old = cur; curName = name; cur = null;
    if (old) fade(old, 0, 1200, () => old.pause());
    if (!name || name === 'stop' || name === 'none') { curName = null; return; }
    const a = new Audio(P.audio + 'music_' + name + '.mp3'); a.loop = true; a.volume = 0; cur = a;
    a.addEventListener('error', () => console.info('[звук] нет файла музыки:', a.src.split('/').pop()));
    if (st.music) a.play().then(() => fade(a, .65, 1500)).catch(() => {});
  }
  function sfx(name) {
    if (!st.sound) return;
    const a = new Audio(P.audio + 'sfx_' + name + '.mp3'); a.volume = .9;
    a.addEventListener('error', () => console.info('[звук] нет файла звука:', a.src.split('/').pop()));
    a.play().catch(() => {});
  }
  function setOpt(k, v) {
    st[k] = v; localStorage.setItem('rl_settings', JSON.stringify(st));
    if (k === 'music' && cur) { if (v) { cur.play().then(() => fade(cur, .65, 800)).catch(() => {}); } else cur.pause(); }
  }
  function resume() { if (cur && st.music && cur.paused) cur.play().catch(() => {}); }
  return { music, sfx, setOpt, resume, st, get name() { return curName; } };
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
  notify({ icon: P.ui + info.icon, name: info.name, sub: id === C.fear.id ? (d > 0 ? 'Страх растёт' : 'Страх отступает') : (d > 0 ? 'Характеристика повысилась' : 'Характеристика понизилась'), val: (d > 0 ? '+' : '−') + Math.abs(d), minus: id === C.fear.id ? d < 0 : d < 0 });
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
  if (wasShown && Math.abs(from - to) > 2) { box.style.height = from + 'px'; box.offsetHeight; box.style.height = to + 'px'; }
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
  if (name === 'shake') { shaker.classList.remove('shake'); shaker.offsetWidth; shaker.classList.add('shake'); }
  if (name === 'flash' || name === 'redflash') {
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
function spend(p) { let v = currency - p; if (v < 0) v = C.currency.start; setCurrency(v, true); }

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
  Audio2.sfx('choice');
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
      view: { bg: view.bg, weather: FX.mode, music: Audio2.name, cg: view.cg,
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
    scr.classList.remove('show', 'leaving'); scr.classList.add('off'); // обложка выгружается из памяти
    $('.cover-img').style.backgroundImage = 'none';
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
  Audio2.music(null);
  const has = !!readSave();
  $('#btn-start span').textContent = has ? 'Продолжить' : 'Начать';
  $('#btn-restart').classList.toggle('on', has);
  const sl = $('#screen-loading'); sl.classList.remove('off'); $('.cover-img').style.backgroundImage = '';
  requestAnimationFrame(() => requestAnimationFrame(() => sl.classList.add('show')));
  FX.set('embers');
}
function endEpisode() {
  mode = 'end'; hideBoxes(); clearSave();
  const wrap = $('.end-stats'); wrap.innerHTML = '';
  const mini = document.createElement('div'); mini.className = 'mini';
  C.stats.forEach(s => { const d = document.createElement('div'); d.innerHTML = `<div class="medal xs"><img alt="" src="${P.ui + s.icon}"></div><div class="t"><b>${story.variablesState[s.id] || 0}</b><small></small></div>`; $('small', d).textContent = s.name; mini.appendChild(d); });
  wrap.appendChild(mini); wrap.appendChild(fearBlock());
  $('#screen-end').classList.add('show');
}

/* ---------------- Меню и панели ---------------- */
function openMenu() { if (mode !== 'play' && mode !== 'choice') return; app.classList.add('menu-open'); }
function closeMenu() { app.classList.remove('menu-open'); }
const PANEL = $('#panel');
let panelOpen = false;
function fearBlock() {
  const f = C.fear, v = story ? (story.variablesState[f.id] || 0) : 0;
  const pos = (Math.max(f.min, Math.min(f.max, v)) - f.min) / (f.max - f.min) * 100;
  const el = document.createElement('div'); el.className = 'fear-block';
  const fillL = v >= 0 ? 50 : pos, fillW = Math.abs(pos - 50);
  el.innerHTML = `<div class="fear-head"><div class="medal sm"><img alt="" src="${P.ui + f.icon}"></div><div class="f-name"></div><div class="f-val">${v > 0 ? '+' + v : (v < 0 ? '−' + Math.abs(v) : '0')}</div></div>
    <div class="fear-bar"><div class="fear-track"><div class="fear-fill ${v >= 0 ? 'plus' : 'minus'}" style="left:50%;width:0"></div><div class="fear-ticks"></div></div>
    <div class="fear-center"></div><div class="fear-knob" style="left:50%"><img alt="" src="${P.ui + f.icon}"></div></div>
    <div class="fear-legend"><span class="l"><b>−</b><span class="t"></span></span><span class="r"><span class="t"></span><b>+</b></span></div>`;
  $('.f-name', el).textContent = f.name;
  $('.l .t', el).textContent = f.minusLabel; $('.r .t', el).textContent = f.plusLabel;
  setTimeout(() => { $('.fear-fill', el).style.left = fillL + '%'; $('.fear-fill', el).style.width = fillW + '%'; $('.fear-knob', el).style.left = pos + '%'; }, 120);
  return el;
}
function openPanel(kind) {
  closeMenu();
  const titles = { stats: 'Характеристики', wardrobe: 'Гардероб', relations: 'Отношения', settings: 'Настройки', exit: 'Выход' };
  $('.panel-title', PANEL).textContent = titles[kind] || '';
  const body = $('.panel-body', PANEL); body.innerHTML = '';
  if (kind === 'stats') {
    const g = document.createElement('div'); g.className = 'stat-grid';
    C.stats.forEach(s => {
      const c = document.createElement('div'); c.className = 'stat-card';
      c.innerHTML = `<div class="medal"><img class="s-ic" alt="" src="${P.ui + s.icon}"></div><div class="s-name"></div><div class="s-val">${story.variablesState[s.id] || 0}</div>`;
      $('.s-name', c).textContent = s.name; g.appendChild(c);
    });
    body.appendChild(g); body.appendChild(fearBlock());
  } else if (kind === 'settings') {
    [['music', 'Музыка', 'ic-music'], ['sound', 'Звуки', 'ic-sound']].forEach(([k, n, ic]) => {
      const r = document.createElement('div'); r.className = 'set-row';
      r.innerHTML = `<i class="ic ${ic}"></i><div class="set-name">${n}</div><button class="toggle ${Audio2.st[k] ? 'on' : ''}" aria-label="${n}"></button>`;
      $('.toggle', r).addEventListener('click', e => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); Audio2.setOpt(k, on); });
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
  PANEL.classList.add('show'); panelOpen = true;
}
function closePanel() { PANEL.classList.remove('show'); panelOpen = false; }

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
$$('#menu button').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openPanel(b.dataset.panel); }));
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
function setupCover() {
  const m = C.cover && C.cover.moon, g = $('.moon-glow');
  if (m) g.style.cssText = `left:${m.x - m.r}px;top:${m.y - m.r}px;width:${m.r * 2}px;height:${m.r * 2}px`;
  setFog(C.cover && C.cover.fog, $('.cover-fog'));
}
const PX = { tx: 0, ty: 0, x: 0, y: 0 };
window.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; PX.tx = (e.clientX / innerWidth - .5) * 2; PX.ty = (e.clientY / innerHeight - .5) * 2; });
const pxEls = { bg: $$('.bg-img'), fog: [], cover: [$('.cover-img')] };
if (!LOW) (function pxTick(t) {
  const dx = PX.tx + Math.sin(t / 6100) * .45, dy = PX.ty + Math.cos(t / 8300) * .35;
  PX.x += (dx - PX.x) * .045; PX.y += (dy - PX.y) * .045;
  const tr = (k, s) => `translate(${(-PX.x * k).toFixed(2)}px,${(-PX.y * k * .6).toFixed(2)}px)` + (s ? ` scale(${s})` : '');
  pxEls.bg.forEach(e => { e.style.transform = tr(16, 1.05); });
  pxEls.cover.forEach(e => { e.style.transform = tr(18, 1.06); });
  pxEls.fog.forEach(e => { e.style.transform = tr(42); });
  requestAnimationFrame(pxTick);
})(0);

/* ---------------- Загрузка ---------------- */
async function boot() {
  layout();
  if (/[?&]reset\b/.test(location.search)) clearSave();
  setupCover();
  $('#screen-loading').classList.add('show');
  FX.set('embers');
  const tipEl = $('.loader-tip'); let tipI = 0;
  const showTip = () => { if (!C.tips || !C.tips.length) return; tipEl.classList.remove('on'); setTimeout(() => { tipEl.textContent = C.tips[tipI++ % C.tips.length]; tipEl.classList.add('on'); }, 350); };
  showTip(); const tipTimer = setInterval(showTip, 2600);
  const src = JSON.stringify(storyContent);
  const urls = new Set([P.ui + 'ui_title.png', 'assets/cover/ui_cover.jpg']);   // нужны сразу: грузим как картинки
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
  }
}

window.VN = { get story() { return story; }, get mode() { return mode; }, get typing() { return !!typing; }, advance, openPanel, closePanel, openMenu, closeMenu, startGame, toTitle, effect, notify, readSave, layout, fitChoices };
boot();
})();
