'use strict';
/* Marcador Paintball: partidas, marcador en vivo, estadísticas y ranking de jugadores.
   Todo se guarda en el dispositivo (localStorage). */

const KEY = 'marcador-paintball-v1';

const MODES = {
  elim: {
    name: 'Eliminación', icon: '🎯', kind: 'rounds',
    desc: 'Gana la ronda el equipo que elimina a todos los rivales. Si se acaba el tiempo, gana el que tenga más jugadores en juego. Se juega al mejor de N rondas.',
    defaults: { minutes: 5, rounds: 3 },
  },
  ctf: {
    name: 'Captura la bandera', icon: '🚩', kind: 'points',
    desc: 'Cada bandera llevada a tu base es un punto y los eliminados reaparecen. Gana quien llegue a la meta o tenga más capturas al final del tiempo.',
    defaults: { minutes: 15, target: 3 },
  },
  koth: {
    name: 'Rey de la colina', icon: '⛰️', kind: 'zone',
    desc: 'Marca qué equipo controla la zona; su reloj corre mientras la tenga. Gana el equipo que la controle más tiempo.',
    defaults: { minutes: 10 },
  },
  vip: {
    name: 'Escolta VIP', icon: '👑', kind: 'rounds',
    desc: 'Un equipo escolta al VIP hasta el punto de extracción y el otro intenta eliminarlo. Los papeles se alternan cada ronda. Si se acaba el tiempo, gana el equipo que defiende.',
    defaults: { minutes: 6, rounds: 4 },
  },
};

const COLORS = [
  { name: 'Rojo', hex: '#ef4444' }, { name: 'Azul', hex: '#3b82f6' }, { name: 'Verde', hex: '#22c55e' },
  { name: 'Amarillo', hex: '#eab308' }, { name: 'Naranja', hex: '#f97316' }, { name: 'Morado', hex: '#a855f7' },
  { name: 'Rosa', hex: '#ec4899' }, { name: 'Gris', hex: '#94a3b8' },
];

// Puntos de ranking
const POINTS = { play: 1, win: 3, draw: 1, elim: 1, flag: 3, mvp: 2 };

let S = load();
let view = 'play';
let viewArg = null;
let setup = null;          // borrador de la partida nueva
let undoStack = [];        // instantáneas de la partida en vivo
let dlgHandlers = {};
let tickTimer = null;
let lastSave = 0;
let wakeLock = null;
let audio = null;

/* ---------- Datos ---------- */
function defaults() {
  return { players: [], matches: [], settings: { sound: true, vibrate: true, field: '', reloadMin: 5 }, current: null, reload: null, lastSetup: null,
    profile: { playerId: null }, markers: [], tanks: [], loadouts: [] };
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.players)) { const base = defaults(); return { ...base, ...d, settings: { ...base.settings, ...d.settings } }; }
  } catch (e) { /* datos dañados: empieza de cero */ }
  return defaults();
}
function save() { lastSave = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); }

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pname = (id) => (S.players.find((p) => p.id === id) || {}).name || 'Jugador eliminado';
const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const clockUp = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fdate = (t) => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const short = (s) => (s.length > 8 ? s.slice(0, 7) + '…' : s);

function playerStats() {
  const st = {};
  S.players.forEach((p) => { st[p.id] = { id: p.id, name: p.name, played: 0, wins: 0, draws: 0, elims: 0, outs: 0, flags: 0, mvp: 0, pts: 0 }; });
  for (const m of S.matches) {
    m.teams.forEach((t, i) => t.players.forEach((pid) => {
      const s = st[pid]; if (!s) return;
      const ps = m.stats[pid] || {};
      s.played++; s.elims += ps.elims || 0; s.outs += ps.outs || 0; s.flags += ps.flags || 0;
      if (m.winner === i) s.wins++; else if (m.winner === -1) s.draws++;
      if (m.mvp === pid) s.mvp++;
    }));
  }
  Object.values(st).forEach((s) => {
    s.pts = s.played * POINTS.play + s.wins * POINTS.win + s.draws * POINTS.draw + s.elims * POINTS.elim + s.flags * POINTS.flag + s.mvp * POINTS.mvp;
  });
  return st;
}
const kd = (s) => (s.outs ? (s.elims / s.outs).toFixed(1) : s.elims ? s.elims.toFixed(1) : '–');

/* ---------- Sonido, vibración y pantalla encendida ---------- */
function ac() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (audio.state === 'suspended') audio.resume();
  return audio;
}
function tone(f, d, type = 'square', vol = 0.2, when = 0) {
  if (!S.settings.sound) return;
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + when;
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + d + 0.05);
}
function vib(p) { if (S.settings.vibrate && navigator.vibrate) navigator.vibrate(p); }
function horn() { tone(440, 1, 'sawtooth', 0.25); tone(554, 1, 'sawtooth', 0.18); vib([400]); }
function beep() { tone(880, 0.12); vib(60); }
function warnBeep() { tone(660, 0.15); tone(660, 0.15, 'square', 0.2, 0.25); vib([120, 80, 120]); }
async function requestWake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* no disponible */ }
}
function releaseWake() { if (wakeLock) { wakeLock.release(); wakeLock = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.current) requestWake(); });
document.addEventListener('pointerdown', () => ac(), { once: true });

/* ---------- Diálogos y avisos ---------- */
function dialog(html, handlers = {}) {
  dlgHandlers = handlers;
  $('#dialog').innerHTML = html;
  $('#dialog').classList.add('show'); $('#overlay').classList.add('show');
}
function closeDialog() { $('#dialog').classList.remove('show'); $('#overlay').classList.remove('show'); }
function confirmDlg(title, text, yes, fn, danger) {
  dialog(`<h3>${title}</h3><p>${text}</p><div class="opts"><button class="btn ${danger ? 'danger' : 'primary'}" data-dlg="yes">${yes}</button><button class="btn ghost" data-dlg="no">Cancelar</button></div>`, { yes: fn });
}
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- Navegación ---------- */
const TAB = { play: 'play', players: 'players', player: 'players', ranking: 'ranking', history: 'history', match: 'history', more: 'more', profile: 'profile', marker: 'profile', loadout: 'profile' };
function go(v, arg) { view = v; viewArg = arg; render(); window.scrollTo(0, 0); }
function render() {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.go === TAB[view]));
  $('nav .dot').classList.toggle('live', !!S.current);
  $('nav .pdot').classList.toggle('live', typeof dueCount === 'function' && dueCount() > 0);
  const views = { play: S.current ? viewLive : viewSetup, players: viewPlayers, player: viewPlayer, ranking: viewRanking, history: viewHistory, match: viewMatch, more: viewMore, profile: viewProfile, marker: viewMarker, loadout: viewLoadout };
  $('#app').innerHTML = (views[view] || viewSetup)();
  if (view === 'play' && S.current) { updateLive(); requestWake(); }
  renderReload();
}

/* ---------- Nueva partida ---------- */
function newSetup(from) {
  const last = from || S.lastSetup || {};
  const mode = MODES[last.mode] ? last.mode : 'elim';
  const assign = {};
  Object.entries(last.assign || {}).forEach(([id, t]) => { if (S.players.some((p) => p.id === id)) assign[id] = t; });
  return {
    mode,
    cfg: { ...MODES[mode].defaults, ...(last.mode === mode ? last.cfg : {}) },
    teams: last.teams ? last.teams.map((t) => ({ name: t.name, color: t.color })) : [{ name: 'Rojo', color: '#ef4444' }, { name: 'Azul', color: '#3b82f6' }],
    assign,
  };
}
const countTeam = (i) => S.players.filter((p) => setup.assign[p.id] === i).length;

function viewSetup() {
  if (!setup) setup = newSetup();
  const m = MODES[setup.mode];
  return `
  <header class="top"><div><small>${esc(S.settings.field || 'Campo de paintball')}</small><h1>Nueva partida</h1></div>
    <button class="btn small" data-act="reload">⛽ Recarga</button></header>
  <section><h2>Modo de juego</h2>
    <div class="modes">${Object.entries(MODES).map(([k, md]) => `<button class="mode ${k === setup.mode ? 'on' : ''}" data-act="mode" data-k="${k}"><span>${md.icon}</span><b>${md.name}</b></button>`).join('')}</div>
    <p class="muted small">${m.desc}</p>
    <div class="cfg">
      <label>Minutos${m.kind === 'rounds' ? ' por ronda' : ''}<input type="number" inputmode="numeric" min="1" max="120" data-cfg="minutes" value="${setup.cfg.minutes}"></label>
      ${m.kind === 'rounds' ? `<label>Rondas<input type="number" inputmode="numeric" min="1" max="15" data-cfg="rounds" value="${setup.cfg.rounds}"></label>` : ''}
      ${m.kind === 'points' ? `<label>Capturas para ganar<input type="number" inputmode="numeric" min="1" max="20" data-cfg="target" value="${setup.cfg.target}"></label>` : ''}
    </div>
  </section>
  <section><h2>Equipos</h2>
    <div class="teams-setup">${setup.teams.map((t, i) => `
      <div class="team-card" style="--c:${t.color}">
        <input class="tname" data-tname="${i}" value="${esc(t.name)}" maxlength="20" aria-label="Nombre del equipo ${i + 1}">
        <div class="swatches">${COLORS.map((c) => `<button class="sw ${c.hex === t.color ? 'on' : ''}" style="background:${c.hex}" data-act="color" data-i="${i}" data-c="${c.hex}" aria-label="${c.name}"></button>`).join('')}</div>
        <div class="count">${countTeam(i)} jugador${countTeam(i) === 1 ? '' : 'es'}</div>
      </div>`).join('')}</div>
  </section>
  <section>
    <div class="row-between"><h2>Jugadores</h2>${S.players.length > 1 ? '<button class="btn small" data-act="balance">⚖️ Equilibrar</button>' : ''}</div>
    <form class="add" data-form="addplayer"><input name="name" placeholder="Nombre o alias" maxlength="24" autocomplete="off"><button class="btn">Agregar</button></form>
    ${S.players.length ? `<ul class="assign">${[...S.players].sort((a, b) => a.name.localeCompare(b.name)).map((p) => {
      const a = setup.assign[p.id];
      return `<li><span>${esc(p.name)}</span><div class="seg">${setup.teams.map((t, i) => `<button class="${a === i ? 'on' : ''}" style="--c:${t.color}" data-act="assign" data-id="${p.id}" data-t="${i}">${esc(short(t.name))}</button>`).join('')}</div></li>`;
    }).join('')}</ul>` : '<p class="muted small">Agrega a los jugadores para llevar sus estadísticas y el ranking. También puedes jugar sin registrarlos: solo se cuenta el marcador de los equipos.</p>'}
  </section>
  <div class="sticky-cta"><button class="btn big primary" data-act="start">▶ Comenzar partida</button></div>`;
}

function addPlayer(name) {
  name = name.trim().replace(/\s+/g, ' ');
  if (!name) return null;
  if (S.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) { toast('Ya existe un jugador con ese nombre'); return null; }
  const p = { id: uid(), name, created: Date.now() };
  S.players.push(p); save();
  return p;
}

function balanceTeams() {
  const st = playerStats();
  let pool = S.players.filter((p) => setup.assign[p.id] !== undefined);
  if (pool.length < 2) pool = [...S.players];
  pool.sort((a, b) => (st[b.id].pts - st[a.id].pts) || (Math.random() - 0.5));
  // Reparto en serpiente: A B B A A B B A…
  pool.forEach((p, i) => { setup.assign[p.id] = (i % 4 === 0 || i % 4 === 3) ? 0 : 1; });
  render(); toast('Equipos equilibrados por puntos de ranking');
}

function startMatch() {
  const md = MODES[setup.mode];
  const cfg = { minutes: clamp(setup.cfg.minutes, 1, 120, md.defaults.minutes) };
  if (md.kind === 'rounds') cfg.rounds = clamp(setup.cfg.rounds, 1, 15, md.defaults.rounds);
  if (md.kind === 'points') cfg.target = clamp(setup.cfg.target, 1, 20, md.defaults.target);
  const teams = setup.teams.map((t, i) => ({
    name: t.name.trim() || `Equipo ${i + 1}`, color: t.color,
    players: S.players.filter((p) => setup.assign[p.id] === i).map((p) => p.id),
  }));
  if (teams[0].name === teams[1].name) teams[1].name += ' 2';
  S.lastSetup = JSON.parse(JSON.stringify({ ...setup, cfg }));
  S.current = {
    id: uid(), mode: setup.mode, cfg, teams, score: [0, 0], round: 1, rounds: [], out: {}, stats: {}, events: [],
    zone: { holder: null, acc: [0, 0] }, timer: freshTimer(cfg), totalMs: 0, started: Date.now(),
  };
  undoStack = []; setup = null; save(); render();
}
function freshTimer(cfg) { return { running: false, elapsed: 0, last: null, pre: null, dur: cfg.minutes * 60000, warned: false, lastBeep: null, done: false }; }
function clamp(v, lo, hi, def) { v = Math.round(+v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; }

/* ---------- Partida en vivo ---------- */
const escortTeam = (c) => (c.round - 1) % 2;

function viewLive() {
  const c = S.current, md = MODES[c.mode];
  const sub = md.kind === 'rounds' ? `Ronda ${c.round} de ${c.cfg.rounds}` : md.kind === 'points' ? `Meta: ${c.cfg.target} capturas` : 'Control de zona';
  const esc0 = escortTeam(c);
  return `
  <header class="top"><div><small>${md.icon} ${md.name}</small><h1>${sub}</h1></div>
    <div class="hbtns"><button class="icon" data-act="undo" ${undoStack.length ? '' : 'disabled'} aria-label="Deshacer">↶</button></div></header>
  ${c.mode === 'vip' ? `<p class="vip-role">👑 Escolta al VIP: <b style="color:${c.teams[esc0].color}">${esc(c.teams[esc0].name)}</b> · Defiende: <b style="color:${c.teams[1 - esc0].color}">${esc(c.teams[1 - esc0].name)}</b></p>` : ''}
  <section class="timer-box">
    <div id="clock" class="clock">0:00</div>
    <div class="bar"><i id="bar"></i></div>
    <div class="tctrl">
      <button class="btn" data-act="addmin" aria-label="Agregar un minuto">+1 min</button>
      <button id="playbtn" class="btn big primary" data-act="toggle">▶ Iniciar</button>
      <button class="btn" data-act="resettimer" aria-label="Reiniciar reloj">↺</button>
    </div>
  </section>
  <section class="board">${c.teams.map((t, i) => teamPanel(c, t, i)).join('')}</section>
  ${md.kind === 'rounds' ? '<button class="btn ghost wide" data-act="drawround">Ronda empatada</button>' : ''}
  <section class="rosters">${c.teams.map((t, i) => `<div class="roster" style="--c:${t.color}"><h3>${esc(t.name)}</h3>${t.players.length ? t.players.map((pid) => chip(c, pid, i)).join('') : '<p class="muted small">Sin jugadores registrados</p>'}</div>`).join('')}</section>
  ${c.events.length ? `<section><h2>Bitácora</h2><ul class="log">${c.events.slice(-10).reverse().map((e) => `<li><span>${clockUp(e.ms)}</span>${esc(e.text)}</li>`).join('')}</ul></section>` : ''}
  <button class="btn danger wide" data-act="endmatch">Terminar partida</button>`;
}
function teamPanel(c, t, i) {
  const md = MODES[c.mode];
  let big, act;
  if (md.kind === 'zone') {
    big = `<span id="zone${i}">${clockUp(c.zone.acc[i])}</span>`;
    act = `<button class="btn take ${c.zone.holder === i ? 'on' : ''}" data-act="zone" data-t="${i}">${c.zone.holder === i ? '⛳ Controla' : 'Tomó la zona'}</button>`;
  } else if (md.kind === 'points') {
    big = c.score[i];
    act = `<button class="btn take" data-act="point" data-t="${i}">🚩 +1 captura</button>`;
  } else {
    big = c.score[i];
    act = `<button class="btn take" data-act="winround" data-t="${i}">🏆 Gana ronda</button>`;
  }
  const alive = md.kind === 'rounds' && t.players.length ? `<small>${t.players.filter((p) => !c.out[p]).length}/${t.players.length} en juego</small>` : '';
  return `<div class="team" style="--c:${t.color}"><div class="tn">${esc(t.name)}</div><div class="score">${big}</div>${alive}${act}</div>`;
}
function chip(c, pid, i) {
  const s = c.stats[pid] || {};
  const bits = [s.elims ? `🎯${s.elims}` : '', s.flags ? `🚩${s.flags}` : '', s.outs ? `💀${s.outs}` : ''].filter(Boolean).join(' ');
  return `<button class="chip ${c.out[pid] ? 'out' : ''}" style="--c:${c.teams[i].color}" data-act="player" data-id="${pid}" data-t="${i}"><b>${esc(pname(pid))}</b><span>${bits}</span></button>`;
}

function updateLive() {
  const c = S.current; if (!c || view !== 'play') return;
  const t = c.timer, now = Date.now(), el = $('#clock'); if (!el) return;
  const rem = t.dur - t.elapsed;
  if (t.pre) { el.textContent = Math.max(1, Math.ceil((t.pre - now) / 1000)); el.className = 'clock pre'; }
  else { el.textContent = clock(rem); el.className = 'clock' + (rem <= 0 ? ' end' : rem <= 60000 && t.elapsed > 0 ? ' warn' : ''); }
  $('#bar').style.width = Math.min(100, (t.elapsed / t.dur) * 100) + '%';
  $('#playbtn').textContent = t.pre ? '✕ Cancelar' : t.running ? '⏸ Pausar' : t.elapsed > 0 ? '▶ Reanudar' : '▶ Iniciar';
  if (MODES[c.mode].kind === 'zone') [0, 1].forEach((i) => { const z = $('#zone' + i); if (z) z.textContent = clockUp(c.zone.acc[i]); });
}

function tick() {
  tickReload();
  const c = S.current; if (!c) return;
  const t = c.timer, now = Date.now();
  if (t.pre) {
    const left = Math.ceil((t.pre - now) / 1000);
    if (now >= t.pre) {
      t.pre = null; t.running = true; t.last = now; horn();
      ev(c, MODES[c.mode].kind === 'rounds' ? `Inicia la ronda ${c.round}` : t.elapsed > 0 ? 'Se reanuda' : 'Inicia la partida');
      save(); if (view === 'play') render();
    } else if (left !== t.lastBeep) { t.lastBeep = left; beep(); }
  }
  if (t.running) {
    const dt = now - (t.last || now); t.last = now;
    t.elapsed += dt;
    if (MODES[c.mode].kind === 'zone' && c.zone.holder !== null) c.zone.acc[c.zone.holder] += dt;
    const rem = t.dur - t.elapsed, sec = Math.ceil(rem / 1000);
    if (!t.warned && rem <= 60000 && t.dur > 60000) { t.warned = true; warnBeep(); toast('⏱ Queda 1 minuto'); }
    if (rem > 0 && sec <= 10 && sec !== t.lastBeep) { t.lastBeep = sec; beep(); }
    if (rem <= 0) { t.running = false; t.elapsed = t.dur; t.done = true; horn(); vib([500, 200, 500]); save(); render(); timeUp(); return; }
    if (now - lastSave > 3000) save();
  }
  updateLive();
}
function startTick() { if (!tickTimer) tickTimer = setInterval(tick, 200); }

function ev(c, text) { c.events.push({ ms: c.totalMs + c.timer.elapsed, round: c.round, text }); }
function stat(c, pid, k) { c.stats[pid] = c.stats[pid] || { elims: 0, outs: 0, flags: 0 }; c.stats[pid][k]++; }
function snap() {
  const c = S.current, copy = JSON.parse(JSON.stringify(c));
  undoStack.push(copy); if (undoStack.length > 40) undoStack.shift();
}
function undo() {
  const prev = undoStack.pop(); if (!prev) return;
  const c = S.current;
  if (prev.round === c.round) { prev.timer = c.timer; prev.zone.acc = c.zone.acc; } else { prev.timer.running = false; prev.timer.pre = null; }
  S.current = prev; save(); render(); toast('Acción deshecha');
}

function toggleTimer() {
  const c = S.current, t = c.timer;
  if (t.pre) { t.pre = null; }
  else if (t.running) { tick(); t.running = false; ev(c, 'Pausa'); }
  else {
    if (t.elapsed >= t.dur) { toast('Se acabó el tiempo: agrega tiempo con +1 min'); return; }
    ac(); t.pre = Date.now() + 3000; t.lastBeep = null; requestWake();
  }
  save(); render();
}

function timeUp() {
  const c = S.current, md = MODES[c.mode], [a, b] = c.teams;
  if (md.kind === 'rounds') {
    let sug = -1, why = '';
    if (c.mode === 'vip') { sug = 1 - escortTeam(c); why = 'El VIP no llegó a tiempo: gana el equipo que defiende.'; }
    else if (a.players.length && b.players.length) {
      const al = c.teams.map((t) => t.players.filter((p) => !c.out[p]).length);
      sug = al[0] > al[1] ? 0 : al[1] > al[0] ? 1 : -1;
      why = `Jugadores en juego: ${esc(a.name)} ${al[0]} · ${esc(b.name)} ${al[1]}.`;
    } else why = '¿Quién ganó la ronda?';
    dialog(`<h3>⏱ Se acabó el tiempo</h3><p>${why}</p><div class="opts">
      ${c.teams.map((t, i) => `<button class="btn ${sug === i ? 'primary' : ''}" data-dlg="w${i}">🏆 Gana ${esc(t.name)}</button>`).join('')}
      <button class="btn ${sug === -1 ? 'primary' : ''}" data-dlg="d">Empate</button>
      <button class="btn ghost" data-dlg="x">+1 min de tiempo extra</button></div>`,
    { w0: () => endRound(0, 'tiempo'), w1: () => endRound(1, 'tiempo'), d: () => endRound(-1, 'tiempo'), x: () => addMinute() });
  } else {
    dialog(`<h3>⏱ Se acabó el tiempo</h3><p>${scoreLine(c)}</p><div class="opts">
      <button class="btn primary" data-dlg="end">Ver resultado</button>
      <button class="btn ghost" data-dlg="x">+2 min de tiempo extra</button></div>`,
    { end: finishMatch, x: () => { addMinute(); addMinute(); } });
  }
}
function scoreLine(c) {
  const z = MODES[c.mode].kind === 'zone';
  return c.teams.map((t, i) => `${esc(t.name)} ${z ? clockUp(c.zone.acc[i]) : c.score[i]}`).join(' — ');
}
function addMinute() {
  const t = S.current.timer;
  t.dur += 60000; t.done = false;
  if (t.dur - t.elapsed > 60000) t.warned = false;
  save(); render(); toast('+1 minuto');
}

function endRound(winner, reason) {
  const c = S.current;
  snap();
  c.rounds.push({ winner, ms: c.timer.elapsed, reason });
  if (winner >= 0) c.score[winner]++;
  ev(c, `Ronda ${c.round}: ${winner >= 0 ? 'gana ' + c.teams[winner].name : 'empate'}`);
  c.totalMs += c.timer.elapsed;
  c.timer = freshTimer(c.cfg);
  const need = Math.floor(c.cfg.rounds / 2) + 1;
  const over = c.round >= c.cfg.rounds || (c.mode === 'elim' && Math.max(...c.score) >= need);
  if (over) { horn(); return finishMatch(); }
  c.round++; c.out = {};
  save(); render(); horn();
  dialog(`<h3>Ronda ${c.round - 1} terminada</h3><p>${scoreLine(c)}. Sigue la ronda ${c.round} de ${c.cfg.rounds}.</p><div class="opts">
    <button class="btn primary" data-dlg="r">⛽ Tiempo de recarga (${S.settings.reloadMin} min)</button>
    <button class="btn" data-dlg="o">Otro tiempo de recarga…</button>
    <button class="btn ghost" data-dlg="n">Seguir sin recarga</button></div>`,
  { r: () => startReload(S.settings.reloadMin), o: reloadDialog });
}

/* ---------- Tiempo de recarga (aire y pintura entre rondas o partidas) ---------- */
function reloadDialog() {
  const opts = [...new Set([2, 3, 5, 10, S.settings.reloadMin])].sort((a, b) => a - b);
  const h = {}; opts.forEach((m) => { h['m' + m] = () => startReload(m); });
  dialog(`<h3>⛽ Tiempo de recarga</h3><p>Para cargar aire y pintura. Suena la bocina al terminar.</p><div class="opts">
    ${opts.map((m) => `<button class="btn ${m === S.settings.reloadMin ? 'primary' : ''}" data-dlg="m${m}">${m} minutos</button>`).join('')}
    <button class="btn ghost" data-dlg="no">Cancelar</button></div>`, h);
}
function startReload(min) {
  if (S.current && (S.current.timer.running || S.current.timer.pre)) return toast('Pausa la partida antes de la recarga');
  ac();
  S.reload = { end: Date.now() + min * 60000, dur: min * 60000, warned: false, lastBeep: null };
  save(); requestWake(); tone(660, 0.2); vib(100);
  renderReload();
}
function stopReload(msg) {
  S.reload = null; save(); renderReload();
  if (!S.current) releaseWake();
  if (msg) toast(msg);
}
function renderReload() {
  const el = $('#reload'), r = S.reload;
  el.classList.toggle('show', !!r);
  if (!r) { el.innerHTML = ''; return; }
  const c = S.current, next = c ? (MODES[c.mode].kind === 'rounds' ? `Sigue: ronda ${c.round} de ${c.cfg.rounds}` : `Partida en curso: ${MODES[c.mode].name}`) : 'Entre partidas';
  el.innerHTML = `<div class="rl-in">
    <div class="rl-icon">⛽</div><h1>Tiempo de recarga</h1>
    <p class="muted">Carguen aire y pintura · ${esc(next)}</p>
    <div id="rclock" class="clock">${clock(r.end - Date.now())}</div>
    <div class="bar"><i id="rbar"></i></div>
    <div class="tctrl"><button class="btn" data-act="reloadadd">+1 min</button><button class="btn big primary" data-act="reloadskip">✔ ¡Listos!</button></div>
    <button class="btn ghost wide" data-act="reloadcancel">Cancelar recarga</button></div>`;
  updateReload();
}
function updateReload() {
  const r = S.reload, el = $('#rclock'); if (!r || !el) return;
  const rem = r.end - Date.now();
  el.textContent = clock(rem);
  el.className = 'clock' + (rem <= 10000 ? ' end' : rem <= 60000 ? ' warn' : '');
  $('#rbar').style.width = Math.min(100, (1 - rem / r.dur) * 100) + '%';
}
function tickReload() {
  const r = S.reload; if (!r) return;
  const rem = r.end - Date.now(), sec = Math.ceil(rem / 1000);
  if (rem <= 0) { horn(); vib([500, 200, 500]); return stopReload('⛽ Se acabó la recarga: ¡a jugar!'); }
  if (!r.warned && rem <= 60000 && r.dur > 60000) { r.warned = true; warnBeep(); toast('⛽ Queda 1 minuto de recarga'); save(); }
  if (sec <= 10 && sec !== r.lastBeep) { r.lastBeep = sec; beep(); }
  updateReload();
}

function addPoint(t, pid) {
  const c = S.current;
  snap();
  c.score[t]++;
  if (pid) stat(c, pid, 'flags');
  ev(c, `🚩 Captura de ${c.teams[t].name}${pid ? ' (' + pname(pid) + ')' : ''}`);
  tone(988, 0.15); tone(1319, 0.3, 'square', 0.2, 0.15); vib([100, 50, 100]);
  save();
  if (c.score[t] >= c.cfg.target) { horn(); return finishMatch(); }
  render();
}

function setZone(t) {
  const c = S.current;
  snap();
  c.zone.holder = c.zone.holder === t ? null : t;
  ev(c, c.zone.holder === null ? 'La zona queda libre' : `${c.teams[t].name} toma la zona`);
  if (c.zone.holder !== null) { tone(784, 0.2); vib(150); }
  save(); render();
}

function playerDialog(pid, t) {
  const c = S.current, md = MODES[c.mode];
  if (md.kind === 'rounds' && c.out[pid]) {
    return dialog(`<h3>${esc(pname(pid))}</h3><p>Está fuera en esta ronda.</p><div class="opts">
      <button class="btn" data-dlg="back">↩ Regresa al juego (no cuenta como eliminado)</button><button class="btn ghost" data-dlg="no">Cancelar</button></div>`,
    { back: () => { snap(); delete c.out[pid]; if (c.stats[pid] && c.stats[pid].outs) c.stats[pid].outs--; ev(c, `${pname(pid)} regresa al juego`); save(); render(); } });
  }
  dialog(`<h3>${esc(pname(pid))}</h3><div class="opts">
    <button class="btn" data-dlg="elim">🎯 Eliminó a un rival</button>
    <button class="btn" data-dlg="out">💀 Fue eliminado${md.kind === 'rounds' ? '' : ' (reaparece)'}</button>
    ${md.kind === 'points' ? '<button class="btn" data-dlg="flag">🚩 Capturó la bandera</button>' : ''}
    <button class="btn ghost" data-dlg="no">Cancelar</button></div>`,
  {
    elim: () => victimDialog(pid, t),
    out: () => { snap(); markOut(pid, t); ev(c, `💀 ${pname(pid)} eliminado`); save(); render(); checkWipe(t); },
    flag: () => addPoint(t, pid),
  });
}
function victimDialog(pid, t) {
  const c = S.current, md = MODES[c.mode], rivals = c.teams[1 - t].players.filter((p) => !(md.kind === 'rounds' && c.out[p]));
  const h = { none: () => doElim(pid, t, null) };
  rivals.forEach((r, i) => { h['v' + i] = () => doElim(pid, t, r); });
  dialog(`<h3>${esc(pname(pid))} eliminó a…</h3><div class="opts">
    ${rivals.map((r, i) => `<button class="btn" data-dlg="v${i}">${esc(pname(r))}</button>`).join('')}
    <button class="btn ghost" data-dlg="none">Sin especificar</button></div>`, h);
}
function doElim(pid, t, victim) {
  const c = S.current;
  snap();
  stat(c, pid, 'elims');
  if (victim) markOut(victim, 1 - t);
  ev(c, `🎯 ${pname(pid)} eliminó a ${victim ? pname(victim) : 'un rival'}`);
  tone(1047, 0.1); vib(80);
  save(); render();
  if (victim) checkWipe(1 - t);
}
function markOut(pid, t) {
  const c = S.current;
  stat(c, pid, 'outs');
  if (MODES[c.mode].kind === 'rounds') c.out[pid] = true;
}
function checkWipe(t) {
  const c = S.current;
  if (MODES[c.mode].kind !== 'rounds' || c.mode === 'vip') return;
  const team = c.teams[t];
  if (team.players.length && team.players.every((p) => c.out[p])) {
    const w = 1 - t;
    confirmDlg(`${esc(team.name)} sin jugadores`, `Todos los de ${esc(team.name)} fueron eliminados. ¿Gana la ronda ${esc(c.teams[w].name)}?`, `🏆 Gana ${esc(c.teams[w].name)}`, () => endRound(w, 'eliminación'));
  }
}

function finishMatch() {
  const c = S.current; if (!c) return;
  if (c.timer.running) tick();
  const md = MODES[c.mode], zone = md.kind === 'zone';
  const val = zone ? c.zone.acc.map((v) => Math.round(v / 1000)) : c.score;
  const winner = val[0] > val[1] ? 0 : val[1] > val[0] ? 1 : -1;
  const stats = {};
  c.teams.forEach((t) => t.players.forEach((p) => { stats[p] = { elims: 0, outs: 0, flags: 0, ...c.stats[p] }; }));
  let mvp = null, best = 0;
  c.teams.forEach((t, i) => t.players.forEach((p) => {
    const s = stats[p], v = s.elims + 3 * s.flags - 0.5 * s.outs + (winner === i ? 0.25 : 0);
    if (v > best) { best = v; mvp = p; }
  }));
  const m = {
    id: c.id, date: c.started, mode: c.mode, cfg: c.cfg,
    teams: c.teams.map((t, i) => ({ ...t, score: val[i] })),
    winner, stats, mvp, ms: c.totalMs + c.timer.elapsed,
    rounds: c.rounds, events: c.events,
  };
  S.matches.unshift(m); S.current = null; undoStack = [];
  if (typeof onMatchFinished === 'function') onMatchFinished(m);
  save(); releaseWake(); closeDialog();
  go('match', m.id);
}

/* ---------- Resultado / detalle de partida ---------- */
function viewMatch() {
  const m = S.matches.find((x) => x.id === viewArg);
  if (!m) return '<p class="empty">Partida no encontrada.</p>';
  const md = MODES[m.mode], zone = md.kind === 'zone';
  const wc = m.winner >= 0 ? m.teams[m.winner].color : '#94a3b8';
  const sc = (t) => (zone ? clockUp(t.score * 1000) : t.score);
  const roster = (t) => `<h3 style="color:${t.color}">${esc(t.name)}</h3>${t.players.length ? `<table><tr><th></th><th>Jugador</th><th>🎯</th><th>💀</th>${md.kind === 'points' ? '<th>🚩</th>' : ''}</tr>
    ${t.players.map((p) => { const s = m.stats[p] || {}; return `<tr><td>${m.mvp === p ? '⭐' : ''}</td><td>${esc(pname(p))}</td><td>${s.elims || 0}</td><td>${s.outs || 0}</td>${md.kind === 'points' ? `<td>${s.flags || 0}</td>` : ''}</tr>`; }).join('')}</table>` : '<p class="muted small">Sin jugadores registrados</p>'}`;
  return `
  <button class="back" data-go="history">‹ Historial</button>
  <div class="result" style="--c:${wc}">
    <div class="muted">${md.icon} ${md.name} · ${fdate(m.date)}</div>
    <div class="big">${m.winner >= 0 ? `🏆 Gana ${esc(m.teams[m.winner].name)}` : '🤝 Empate'}</div>
    <div class="final">${m.teams.map((t) => `<span style="color:${t.color}">${sc(t)}</span>`).join(' – ')}</div>
    <div class="muted small">${md.kind === 'rounds' ? `${m.rounds.length} ronda${m.rounds.length === 1 ? '' : 's'} · ` : ''}${clockUp(m.ms)} de juego</div>
  </div>
  ${m.mvp ? `<section class="mvp"><span>⭐</span><div><small class="muted">MVP de la partida</small><br><b>${esc(pname(m.mvp))}</b> · ${(m.stats[m.mvp] || {}).elims || 0} eliminaciones${(m.stats[m.mvp] || {}).flags ? `, ${m.stats[m.mvp].flags} capturas` : ''}</div></section>` : ''}
  <section>${m.teams.map(roster).join('<div style="height:14px"></div>')}</section>
  ${m.events.length ? `<section><details><summary>Bitácora (${m.events.length})</summary><ul class="log">${m.events.map((e) => `<li><span>${clockUp(e.ms)}</span>${esc(e.text)}</li>`).join('')}</ul></details></section>` : ''}
  <button class="btn wide" data-act="reload" style="margin-bottom:10px">⛽ Tiempo de recarga</button>
  <div class="actions"><button class="btn primary" data-act="rematch" data-id="${m.id}">🔁 Revancha</button><button class="btn danger" data-act="delmatch" data-id="${m.id}">Eliminar</button></div>`;
}

/* ---------- Jugadores ---------- */
function viewPlayers() {
  const st = playerStats();
  const list = [...S.players].sort((a, b) => a.name.localeCompare(b.name));
  return `
  <header class="top"><h1>Jugadores</h1></header>
  <section><form class="add" data-form="addplayer"><input name="name" placeholder="Nombre o alias" maxlength="24" autocomplete="off"><button class="btn">Agregar</button></form></section>
  ${list.length ? `<ul class="list">${list.map((p) => `<li><button data-act="openplayer" data-id="${p.id}"><b>${esc(p.name)}</b><small>${st[p.id].played} partidas · ${st[p.id].pts} pts</small></button></li>`).join('')}</ul>`
    : '<div class="empty"><span>👥</span>Agrega a los jugadores del campo para llevar sus estadísticas.</div>'}`;
}
function viewPlayer() {
  const p = S.players.find((x) => x.id === viewArg);
  if (!p) return '<p class="empty">Jugador no encontrado.</p>';
  const s = playerStats()[p.id];
  const ranked = Object.values(playerStats()).filter((x) => x.played).sort((a, b) => b.pts - a.pts);
  const pos = ranked.findIndex((x) => x.id === p.id) + 1;
  const mine = S.matches.filter((m) => m.teams.some((t) => t.players.includes(p.id))).slice(0, 10);
  const box = (v, l) => `<div class="stat"><b>${v}</b><small>${l}</small></div>`;
  return `
  <button class="back" data-go="players">‹ Jugadores</button>
  <header class="top"><div><small>${pos ? `#${pos} del ranking` : 'Sin partidas'}</small><h1>${esc(p.name)}</h1></div></header>
  <section class="stats">
    ${box(s.pts, 'Puntos')}${box(s.played, 'Partidas')}${box(s.played ? Math.round((s.wins / s.played) * 100) + '%' : '–', 'Victorias')}
    ${box(s.elims, 'Eliminaciones')}${box(s.outs, 'Veces eliminado')}${box(kd(s), 'E/M')}
    ${box(s.flags, 'Capturas')}${box(s.mvp, 'MVP')}${box(s.wins, 'Ganadas')}
  </section>
  ${mine.length ? `<section><h2>Últimas partidas</h2><ul class="list">${mine.map((m) => matchRow(m, p.id)).join('')}</ul></section>` : ''}
  <div class="actions"><button class="btn" data-act="rename" data-id="${p.id}">✏️ Renombrar</button><button class="btn danger" data-act="delplayer" data-id="${p.id}">Eliminar</button></div>`;
}

/* ---------- Ranking ---------- */
function viewRanking() {
  const r = Object.values(playerStats()).filter((s) => s.played).sort((a, b) => b.pts - a.pts || b.wins - a.wins || b.elims - a.elims);
  if (!r.length) return '<header class="top"><h1>Ranking</h1></header><div class="empty"><span>🏆</span>El ranking aparece cuando terminas partidas con jugadores registrados.</div>';
  const pod = (s, cls, medal) => (s ? `<div class="pod ${cls}" data-act="openplayer" data-id="${s.id}"><div class="medal">${medal}</div><b>${esc(s.name)}</b><small>${s.pts} pts</small></div>` : '<div></div>');
  return `
  <header class="top"><h1>Ranking</h1></header>
  <section class="podium">${pod(r[1], 'p2', '🥈')}${pod(r[0], 'p1', '🥇')}${pod(r[2], 'p3', '🥉')}</section>
  <table><tr><th>#</th><th>Jugador</th><th>Pts</th><th>PJ</th><th>G</th><th>🎯</th><th>E/M</th></tr>
  ${r.map((s, i) => `<tr data-act="openplayer" data-id="${s.id}"><td>${i + 1}</td><td>${esc(s.name)}</td><td><b>${s.pts}</b></td><td>${s.played}</td><td>${s.wins}</td><td>${s.elims}</td><td>${kd(s)}</td></tr>`).join('')}
  </table>
  <p class="muted small">Puntos: ${POINTS.play} por jugar, ${POINTS.win} por victoria, ${POINTS.draw} por empate, ${POINTS.elim} por eliminación, ${POINTS.flag} por captura y ${POINTS.mvp} por MVP. PJ = partidas jugadas, G = ganadas, E/M = eliminaciones por cada vez eliminado.</p>`;
}

/* ---------- Historial ---------- */
function matchRow(m, pid) {
  const md = MODES[m.mode], zone = md.kind === 'zone';
  let tag = '';
  if (pid) { const ti = m.teams.findIndex((t) => t.players.includes(pid)); tag = m.winner === -1 ? '🤝' : m.winner === ti ? '✅' : '❌'; }
  return `<li><button data-act="openmatch" data-id="${m.id}"><div class="mrow"><span class="vs">${m.teams.map((t) => `<i style="--c:${t.color}"></i>${esc(t.name)} ${zone ? clockUp(t.score * 1000) : t.score}`).join(' <small class="muted">vs</small> ')}</span>
    <small>${md.icon} ${md.name} · ${fdate(m.date)}</small></div><span>${tag || (m.winner >= 0 ? '🏆' : '🤝')}</span></button></li>`;
}
function viewHistory() {
  return `<header class="top"><h1>Historial</h1></header>
  ${S.matches.length ? `<section><ul class="list">${S.matches.map((m) => matchRow(m)).join('')}</ul></section>` : '<div class="empty"><span>📜</span>Aquí aparecerán las partidas terminadas.</div>'}`;
}

/* ---------- Más: ajustes y respaldo ---------- */
function viewMore() {
  const tg = (k) => `<button class="toggle ${S.settings[k] ? 'on' : ''}" data-act="setting" data-k="${k}" aria-pressed="${S.settings[k]}" aria-label="${k}"></button>`;
  return `
  <header class="top"><h1>Más</h1></header>
  <section><h2>Ajustes</h2>
    <label class="muted small">Nombre del campo<input data-field value="${esc(S.settings.field)}" placeholder="Campo de paintball" maxlength="40"></label>
    <div class="setting"><span>🔊 Sonidos (bocina, cuenta regresiva)</span>${tg('sound')}</div>
    <div class="setting"><span>📳 Vibración</span>${tg('vibrate')}</div>
    <label class="setting"><span>⛽ Minutos de recarga por defecto</span><input type="number" inputmode="numeric" min="1" max="30" data-reloadmin value="${S.settings.reloadMin}" style="width:80px;text-align:center"></label>
    <button class="btn wide" data-act="testsound">Probar bocina</button>
  </section>
  ${typeof claudeSettingsHtml === 'function' ? claudeSettingsHtml() : ''}
  <section><h2>Respaldo</h2>
    <p class="help">Los datos se guardan solo en este dispositivo. Descarga un respaldo para no perderlos o para pasarlos a otro teléfono.</p>
    <div class="actions"><button class="btn" data-act="export">⬇️ Descargar respaldo</button><button class="btn" data-act="import">⬆️ Restaurar</button></div>
    <input type="file" id="importfile" accept=".json,application/json" hidden>
  </section>
  <section><h2>Cómo usarla</h2>
    <div class="help">
      <p><b>1.</b> En <b>Partida</b> elige el modo, el tiempo y asigna a cada jugador a un equipo (o usa <b>Equilibrar</b>).</p>
      <p><b>2.</b> El árbitro pulsa <b>Iniciar</b>: suena una cuenta de 3 segundos y la bocina. Avisa al quedar 1 minuto y en los últimos 10 segundos. La pantalla se mantiene encendida.</p>
      <p><b>⛽ Recarga:</b> al terminar cada ronda (o desde <b>Partida</b> y el resultado) puedes iniciar un tiempo de recarga para cargar aire y pintura. Avisa al quedar 1 minuto y suena la bocina al terminar.</p>
      <p><b>3.</b> Toca a un jugador para registrar una eliminación o una captura. Con <b>↶</b> deshaces el último cambio.</p>
      <p><b>Instalar:</b> en Chrome (Android o PC) usa el menú ⋮ → <b>Instalar app</b> o <b>Agregar a pantalla principal</b>. En iPhone, Safari → Compartir → <b>Agregar a inicio</b>. Funciona sin internet.</p>
    </div>
  </section>
  <section><button class="btn danger wide" data-act="wipe">Borrar todos los datos</button></section>
  <p class="muted small" style="text-align:center">Marcador Paintball · ${S.players.length} jugadores · ${S.matches.length} partidas</p>`;
}

function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'marcador-paintball', version: 1, ...S, current: null }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `paintball-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.players) || !Array.isArray(d.matches)) throw new Error('formato');
      confirmDlg('Restaurar respaldo', `Contiene ${d.players.length} jugadores y ${d.matches.length} partidas. Reemplazará los datos actuales.`, 'Restaurar', () => {
        S = { ...defaults(), players: d.players, matches: d.matches, settings: { ...defaults().settings, ...d.settings }, lastSetup: d.lastSetup || null,
          profile: d.profile || { playerId: null }, markers: d.markers || [], tanks: d.tanks || [], loadouts: d.loadouts || [] };
        setup = null; save(); render(); toast('Respaldo restaurado');
      });
    } catch (e) { toast('El archivo no es un respaldo válido'); }
  };
  r.readAsText(file);
}

/* ---------- Eventos ---------- */
const ACT = {
  mode: (d) => { setup.mode = d.k; setup.cfg = { ...MODES[d.k].defaults }; render(); },
  color: (d) => { setup.teams[+d.i].color = d.c; render(); },
  assign: (d) => { const t = +d.t; if (setup.assign[d.id] === t) delete setup.assign[d.id]; else setup.assign[d.id] = t; render(); },
  balance: balanceTeams,
  start: () => {
    const md = MODES[setup.mode];
    if (md.kind === 'rounds' && S.players.some((p) => setup.assign[p.id] !== undefined) && (countTeam(0) === 0 || countTeam(1) === 0)) {
      return confirmDlg('Un equipo está vacío', 'Hay jugadores en un solo equipo. ¿Empezar de todos modos?', 'Empezar', startMatch);
    }
    startMatch();
  },
  toggle: toggleTimer,
  addmin: addMinute,
  resettimer: () => confirmDlg('Reiniciar reloj', 'El reloj de esta ronda vuelve al inicio. El marcador no cambia.', 'Reiniciar', () => {
    const c = S.current; c.timer = freshTimer(c.cfg); save(); render();
  }),
  undo,
  winround: (d) => confirmDlg('Fin de ronda', `¿Gana la ronda ${esc(S.current.teams[+d.t].name)}?`, '🏆 Sí, gana', () => endRound(+d.t, 'manual')),
  drawround: () => confirmDlg('Fin de ronda', '¿La ronda termina en empate?', 'Empate', () => endRound(-1, 'manual')),
  point: (d) => {
    const c = S.current, t = +d.t, pl = c.teams[t].players;
    if (!pl.length) return addPoint(t, null);
    const h = { none: () => addPoint(t, null) };
    pl.forEach((p, i) => { h['p' + i] = () => addPoint(t, p); });
    dialog(`<h3>🚩 Captura de ${esc(c.teams[t].name)}</h3><p>¿Quién llevó la bandera?</p><div class="opts">${pl.map((p, i) => `<button class="btn" data-dlg="p${i}">${esc(pname(p))}</button>`).join('')}<button class="btn ghost" data-dlg="none">Sin especificar</button></div>`, h);
  },
  zone: (d) => setZone(+d.t),
  player: (d) => playerDialog(d.id, +d.t),
  endmatch: () => confirmDlg('Terminar partida', `Marcador actual: ${scoreLine(S.current)}. Se guardará el resultado.`, 'Terminar y guardar', finishMatch, true),
  openplayer: (d) => go('player', d.id),
  openmatch: (d) => go('match', d.id),
  rename: (d) => {
    const p = S.players.find((x) => x.id === d.id);
    dialog(`<h3>Renombrar</h3><form data-form="rename" data-id="${p.id}"><input name="name" value="${esc(p.name)}" maxlength="24" autocomplete="off"><div class="opts" style="margin-top:10px"><button class="btn primary">Guardar</button></div></form>`);
  },
  delplayer: (d) => {
    if (S.current && S.current.teams.some((t) => t.players.includes(d.id))) return toast('Está jugando la partida en curso');
    confirmDlg('Eliminar jugador', `Se elimina ${esc(pname(d.id))} y sale del ranking. Las partidas guardadas se conservan.`, 'Eliminar', () => {
      S.players = S.players.filter((p) => p.id !== d.id); if (setup) delete setup.assign[d.id]; save(); go('players');
    }, true);
  },
  rematch: (d) => {
    if (S.current) return toast('Hay una partida en curso');
    const m = S.matches.find((x) => x.id === d.id), assign = {};
    m.teams.forEach((t, i) => t.players.forEach((p) => { assign[p] = i; }));
    setup = newSetup({ mode: m.mode, cfg: m.cfg, teams: m.teams, assign });
    go('play');
  },
  delmatch: (d) => confirmDlg('Eliminar partida', 'Se borra del historial y el ranking se recalcula.', 'Eliminar', () => {
    S.matches = S.matches.filter((m) => m.id !== d.id); save(); go('history');
  }, true),
  setting: (d) => { S.settings[d.k] = !S.settings[d.k]; save(); render(); },
  testsound: () => { ac(); horn(); },
  reload: reloadDialog,
  reloadadd: () => { S.reload.end += 60000; S.reload.dur += 60000; if (S.reload.end - Date.now() > 60000) S.reload.warned = false; save(); updateReload(); toast('+1 minuto de recarga'); },
  reloadskip: () => { horn(); stopReload('¡A jugar!'); },
  reloadcancel: () => stopReload(),
  export: exportData,
  import: () => $('#importfile').click(),
  wipe: () => confirmDlg('Borrar todo', 'Se borran jugadores, partidas y ajustes de este dispositivo. No se puede deshacer.', 'Borrar todo', () => {
    S = defaults(); setup = null; undoStack = []; save(); releaseWake(); localStorage.removeItem(KEY + '-claude-key'); go('play');
  }, true),
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dlg],[data-go],[data-act]'); if (!b) return;
  if (b.dataset.dlg) { const h = dlgHandlers[b.dataset.dlg]; closeDialog(); if (h) h(b); return; }
  if (b.dataset.go) return go(b.dataset.go);
  const fn = ACT[b.dataset.act]; if (fn) fn(b.dataset, b);
});
$('#overlay').addEventListener('click', closeDialog);
// Formularios: cada data-form tiene su manejador (profile.js agrega los suyos)
const FORMS = {
  addplayer: (f) => {
    const p = addPlayer(f.elements.name.value);
    if (p) { toast(`${p.name} agregado`); render(); const inp = $('[data-form="addplayer"] input'); if (inp) inp.focus(); }
  },
  rename: (f) => {
    const p = S.players.find((x) => x.id === f.dataset.id), n = f.elements.name.value.trim().replace(/\s+/g, ' ');
    if (!n) return;
    if (S.players.some((x) => x.id !== p.id && x.name.toLowerCase() === n.toLowerCase())) return toast('Ya existe un jugador con ese nombre');
    p.name = n; save(); closeDialog(); render();
  },
};
document.addEventListener('submit', (e) => {
  const f = e.target; e.preventDefault();
  const fn = FORMS[f.dataset.form]; if (fn) fn(f);
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.cfg && setup) setup.cfg[el.dataset.cfg] = el.value;
  if (el.dataset.tname !== undefined && setup) setup.teams[+el.dataset.tname].name = el.value;
  if (el.hasAttribute('data-field')) { S.settings.field = el.value; save(); }
  if (el.hasAttribute('data-reloadmin')) { S.settings.reloadMin = clamp(el.value, 1, 30, 5); save(); }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.tname !== undefined) render();
  if (e.target.id === 'importfile' && e.target.files[0]) importData(e.target.files[0]);
});

/* ---------- Inicio (después de cargar todos los scripts) ---------- */
document.addEventListener('DOMContentLoaded', () => {
if (S.reload && S.reload.end < Date.now()) S.reload = null;
if (S.current) { const t = S.current.timer; if (t.pre) t.pre = null; if (t.running) t.last = t.last || Date.now(); }
startTick();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
});
