'use strict';
/* Grupo en línea (Supabase): ranking/historial/jugadores compartidos y partida en vivo con código.
   El celular del admin es la autoridad: anota, confirma y sube. Todo funciona sin señal y se
   sincroniza cuando hay internet. Mi perfil (marcadoras, tanques, loadouts) se queda en el celular. */

const SB_URL = 'https://llcqggcsfyfmldetboiw.supabase.co';
const SB_KEY = 'sb_publishable_jfQuJ6_Xkx15s-22ODYaPA_3aw0jStM'; // llave pública (la seguridad está en las reglas de la base)
const SYNC_KEY = KEY + '-sync';
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let SY = (() => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch (e) { return {}; } })();
const saveSync = () => localStorage.setItem(SYNC_KEY, JSON.stringify(SY));
const inGroup = () => !!(SY.group && SY.group.id);
let noOwnerCol = false; // la base aún no tiene owner_user (falta correr el SQL nuevo)
let syncBusy = false, syncTimer = null, liveBusy = false, liveErr = null, liveKey = '', livePushAt = 0, joinKey = '', elimBy = null, tokenP = null;

/* ---------- Conexión ---------- */
class SyncError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
async function sbFetch(path, opts = {}, auth = true) {
  const headers = { apikey: SB_KEY, 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (auth) headers.Authorization = 'Bearer ' + (await token());
  let res;
  try { res = await fetch(SB_URL + path, { ...opts, headers, cache: 'no-store' }); } catch (e) { throw new SyncError('Sin conexión a internet', 'offline'); }
  const text = await res.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  // 540 = proyecto pausado en Supabase (plan gratis: ~1 semana sin uso). Solo el dueño lo reactiva en el dashboard.
  if (res.status === 540) throw new SyncError('Proyecto pausado en Supabase', 'paused');
  if (!res.ok) {
    const msg = (data && typeof data === 'object' && (data.message || data.msg || data.error_description || data.error)) || 'Error ' + res.status;
    throw new SyncError(String(msg), res.status === 401 ? 'auth' : 'http');
  }
  return data;
}
function setSession(d) {
  if (!d || !d.access_token) throw new SyncError('No se pudo iniciar sesión', 'auth');
  SY.session = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600) };
  SY.uid = tokenUid(d.access_token) || SY.uid; // identifica a este celular (dueño de su perfil)
  saveSync();
}
function tokenUid(t) {
  try { const b = String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(b + '==='.slice((b.length + 3) % 4))).sub || null; } catch (e) { return null; }
}
function token() { if (!tokenP) tokenP = getToken().finally(() => { tokenP = null; }); return tokenP; }
async function getToken() {
  const s = SY.session;
  if (s && s.access_token && s.expires_at * 1000 > Date.now() + 60000) return s.access_token;
  if (s && s.refresh_token) {
    try { setSession(await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh_token }) }, false)); return SY.session.access_token; } catch (e) { if (e.code === 'offline') throw e; }
  }
  // Sesión nueva y anónima; si ya estábamos en el grupo, se vuelve a unir con el código guardado
  setSession(await sbFetch('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ data: {} }) }, false));
  if (inGroup() && SY.code) {
    await fetch(SB_URL + '/rest/v1/rpc/join_group', { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + SY.session.access_token }, body: JSON.stringify({ p_code: SY.code }) });
  }
  return SY.session.access_token;
}
const rpc = (fn, args) => sbFetch('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });
function friendly(e) {
  const m = (e && e.message) || '';
  if (e && e.code === 'offline') return 'Sin conexión a internet';
  if (e && e.code === 'paused') return 'El grupo en línea está pausado en Supabase';
  if (m.includes('codigo_invalido')) return 'Código incorrecto';
  if (m.includes('codigo_corto')) return 'El código debe tener al menos 6 caracteres';
  if (m.includes('grupo_existe')) return 'El grupo ya existe: únete con su código';
  if (m.includes('no_autorizado')) return 'Solo quien creó el grupo puede hacer ese cambio';
  if (m.includes('potencia_invalida')) return 'Potencia inválida: usa valores de 0 a 10';
  if (/row-level/i.test(m) && SY.kicked) return 'Ya no estás en el grupo (cambió el código o se borró): vuelve a entrar';
  if (/anonymous/i.test(m)) return 'Falta activar "Allow anonymous sign-ins" en Supabase';
  if (/does not exist|schema cache|Could not find/i.test(m)) return 'Falta correr el script SQL en Supabase';
  return m || 'Error de conexión';
}

/* ---------- Datos compartidos: jugadores y partidas confirmadas ---------- */
function hsh(o) { const s = JSON.stringify(o); let x = 5381; for (let i = 0; i < s.length; i++) x = (Math.imul(x, 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(36) + '.' + s.length.toString(36); }
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const ids = (a) => (Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && ID_RE.test(x));
const gearOk = (g) => ({ gear: typeof g.gear === 'string' && ID_RE.test(g.gear) ? g.gear : null, type: GTYPES[g.type] ? g.type : 'woods', mode: GMODES[g.mode] ? g.mode : 'semi' });

// Lo que llega de otros celulares se limpia antes de guardarse (nada de HTML ni ids raros)
function cleanPlayer(d) {
  if (!d || !ID_RE.test(d.id) || !str(d.name, 24).trim()) return null;
  const p = { id: d.id, name: str(d.name, 24).trim(), created: num(d.created, Date.now()),
    markers: (Array.isArray(d.markers) ? d.markers : []).filter((m) => m && ID_RE.test(m.id)).slice(0, 20).map((m) => ({ id: m.id, name: str(m.name, 60), ...gearOk(m), gear: undefined })) };
  p.markers.forEach((m) => delete m.gear);
  if (d.last && typeof d.last === 'object') p.last = gearOk(d.last);
  if (d.profile === true) p.profile = true;
  return p;
}
function cleanMatch(d) {
  if (!d || !ID_RE.test(d.id) || !MODES[d.mode] || !Array.isArray(d.teams) || !d.teams.length) return null;
  const teams = d.teams.slice(0, 4).map((t, i) => ({ name: str(t && t.name, 30) || `Equipo ${i + 1}`, color: COLOR_RE.test(t && t.color) ? t.color : '#94a3b8', players: ids(t && t.players), score: num(t && t.score) }));
  const stats = {}, gear = {}, cfg = {};
  Object.entries(d.stats || {}).forEach(([k, v]) => { if (ID_RE.test(k) && v) stats[k] = { elims: num(v.elims), outs: num(v.outs), flags: num(v.flags) }; });
  Object.entries(d.gear || {}).forEach(([k, v]) => { if (ID_RE.test(k) && v) { const g = gearOk(v); gear[k] = { type: g.type, mode: g.mode, name: str(v.name, 80) }; } });
  // minutes y rounds en 0 = sin límite
  ['minutes', 'rounds', 'target'].forEach((k) => { if (d.cfg && d.cfg[k] != null) cfg[k] = Math.max(k === 'target' ? 1 : 0, Math.min(120, Math.round(num(d.cfg[k], 1)))); });
  return {
    id: d.id, date: num(d.date, Date.now()), mode: d.mode, cfg, teams,
    winner: Number.isInteger(d.winner) && d.winner >= -1 && d.winner < teams.length ? d.winner : -1,
    stats, mvp: typeof d.mvp === 'string' && ID_RE.test(d.mvp) ? d.mvp : null, gear, ms: num(d.ms),
    rounds: (Array.isArray(d.rounds) ? d.rounds : []).slice(0, 30).map((r) => ({ winner: Number.isInteger(r && r.winner) ? r.winner : -1, ms: num(r && r.ms), reason: str(r && r.reason, 30) })),
    events: (Array.isArray(d.events) ? d.events : []).slice(0, 500).map((e) => ({ ms: num(e && e.ms), round: num(e && e.round, 1), text: str(e && e.text, 200) })),
    cloud: true,
  };
}

const cloud = () => S.cloud || (S.cloud = { p: {}, m: {} });
const myId = () => S.profile && S.profile.playerId;
// Mi jugador se comparte con mis marcadoras (nombre, tipo y modo); servicios y planes se quedan aquí
function sharedPlayer(p) {
  if (p.id !== myId()) return p;
  return { ...p, markers: (S.markers || []).map((m) => ({ id: m.id, name: markerName(m), type: GTYPES[m.type] ? m.type : 'woods', mode: GMODES[m.mode] ? m.mode : 'semi' })), profile: true };
}
function pendingChanges() {
  const C = cloud(), g = SY.group.id, up = { players: [], matches: [] };
  S.players.forEach((p) => { if (!p.local) { const d = sharedPlayer(p), k = hsh(d); if (C.p[p.id] !== k) up.players.push({ row: { id: p.id, group_id: g, data: d, deleted: false }, k }); } });
  const pids = new Set(S.players.map((p) => p.id));
  Object.keys(C.p).forEach((id) => { if (!pids.has(id)) up.players.push({ row: { id, group_id: g, data: {}, deleted: true }, k: null }); });
  S.matches.forEach((m) => { if (m.cloud) { const k = hsh(m); if (C.m[m.id] !== k) up.matches.push({ row: { id: m.id, group_id: g, data: m, deleted: false }, k }); } });
  const mids = new Set(S.matches.map((m) => m.id));
  Object.keys(C.m).forEach((id) => { if (!mids.has(id)) up.matches.push({ row: { id, group_id: g, data: {}, deleted: true }, k: null }); });
  return up;
}
const pendingCount = () => { if (!inGroup()) return 0; const u = pendingChanges(); return u.players.length + u.matches.length; };

// Cambia un id de jugador en todos los datos (cuando el mismo jugador ya existía en el grupo)
function remapPlayer(oldId, newId) {
  const sw = (o) => JSON.parse(JSON.stringify(o).split('"' + oldId + '"').join('"' + newId + '"'));
  S = sw(S); if (setup) setup = sw(setup); undoStack = [];
}

// Baja solo lo que cambió desde la última vez (since); sin since, todo. Los jugadores traen a qué celular están ligados.
async function fetchRows(table, since) {
  const cols = 'id,data,deleted,updated_at' + (table === 'players' && !noOwnerCol ? ',owner_user' : '');
  const filt = since ? `&updated_at=gt.${encodeURIComponent(since)}` : '';
  let out = [];
  try {
    for (let from = 0; ; from += 1000) {
      const rows = await sbFetch(`/rest/v1/${table}?select=${cols}&group_id=eq.${SY.group.id}${filt}&order=updated_at,id&limit=1000&offset=${from}`);
      out = out.concat(rows || []);
      if (!rows || rows.length < 1000) return out;
    }
  } catch (e) {
    // Base sin el SQL nuevo (sin owner_user): sigue sin perfiles protegidos
    if (table === 'players' && !noOwnerCol && /owner_user/.test((e && e.message) || '')) { noOwnerCol = true; return fetchRows(table, since); }
    throw e;
  }
}
// Marca de tiempo para la siguiente vez, con 2 minutos de margen (cambios que se guardaron mientras leíamos)
function nextSince(prev, rows) {
  let max = prev ? Date.parse(prev) + 120000 : 0;
  rows.forEach((r) => { const t = Date.parse(r.updated_at); if (t > max) max = t; });
  return max ? new Date(max - 120000).toISOString() : prev || null;
}

/* ---------- Perfiles protegidos ---------- */
const owners = () => S.owners || (S.owners = {});
// ¿El perfil está ligado a otro celular? (entonces solo su dueño lo edita)
function playerLocked(pid) {
  if (!inGroup() || noOwnerCol) return false;
  const o = owners()[pid];
  return !!o && o !== SY.uid;
}
// Mi perfil: si está libre, lo ligo a este celular; si es de otro, aviso
async function claimMine() {
  const me = myId();
  if (!me || noOwnerCol || !(me in cloud().p)) { SY.taken = false; return; }
  if (owners()[me] === SY.uid) { SY.taken = false; return; }
  try {
    const r = await rpc('claim_player', { p_id: me });
    if (r && r.ok) { owners()[me] = SY.uid; SY.taken = false; }
    else if (r && r.reason === 'ocupado') SY.taken = true;
  } catch (e) { if (e && e.code === 'offline') throw e; } // sin el SQL nuevo: nada que reclamar
}
function mergeRemote(players, matches) {
  let changed = false;
  // Mismo nombre que un jugador local nunca subido: es la misma persona
  players.forEach((r) => {
    if (r.deleted || !r.data || !ID_RE.test(r.id) || S.players.some((p) => p.id === r.id)) return;
    const loc = S.players.find((p) => !(p.id in cloud().p) && p.name.toLowerCase() === str(r.data.name, 24).trim().toLowerCase());
    if (loc) { remapPlayer(loc.id, r.id); changed = true; }
  });
  const C = cloud(); // después de remapPlayer (que reemplaza S)
  players.forEach((r) => {
    if (!ID_RE.test(r.id)) return;
    const i = S.players.findIndex((p) => p.id === r.id), loc = S.players[i];
    const dirty = loc && r.id in C.p && C.p[r.id] !== hsh(sharedPlayer(loc));
    if (r.deleted) { if (loc && !dirty) { S.players.splice(i, 1); changed = true; } delete C.p[r.id]; return; }
    if (dirty || (!loc && r.id in C.p)) return; // cambio local o borrado local aún sin subir
    const p = cleanPlayer(r.data); if (!p || p.id !== r.id) return;
    C.p[r.id] = hsh(p);
    if (p.id === myId()) p.markers = []; // las mías viven en Mi perfil
    else if (loc && !p.markers.length && (loc.markers || []).length) p.markers = loc.markers; // conserva sus marcadoras locales
    if (!loc) { S.players.push(p); changed = true; } else if (hsh(loc) !== hsh(p)) { S.players[i] = p; changed = true; }
  });
  matches.forEach((r) => {
    if (!ID_RE.test(r.id)) return;
    const i = S.matches.findIndex((m) => m.id === r.id), loc = S.matches[i];
    const dirty = loc && r.id in C.m && C.m[r.id] !== hsh(loc);
    if (r.deleted) { if (loc && loc.cloud && !dirty) { S.matches.splice(i, 1); changed = true; } delete C.m[r.id]; return; }
    if (dirty || (!loc && r.id in C.m)) return;
    const m = cleanMatch(r.data); if (!m || m.id !== r.id) return;
    C.m[r.id] = hsh(m);
    if (!loc) { S.matches.push(m); changed = true; } else if (hsh(loc) !== hsh(m)) { S.matches[i] = m; changed = true; }
  });
  if (changed) S.matches.sort((a, b) => b.date - a.date);
  return changed;
}
async function upsert(table, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    await sbFetch(`/rest/v1/${table}?on_conflict=id`, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.slice(i, i + 200).map((x) => x.row)) });
  }
}

const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
const dialogOpen = () => $('#dialog').classList.contains('show');
function softRender() { if (!typing() && !dialogOpen()) render(); }

async function syncNow(opts = {}) {
  if (!inGroup()) return false;
  if (syncBusy) { if (opts.manual) toast('Sincronizando…'); return false; }
  syncBusy = true; let ok = false, changed = false, fireErr = null;
  try {
    const role = await rpc('group_role', {});
    SY.owner = !!(role && role.owner);
    if (role && !role.member) { SY.kicked = true; throw new SyncError('Ya no estás en el grupo (cambió el código o se borró): vuelve a entrar', 'kicked'); }
    SY.kicked = false;
    // Potencia de fuego del grupo: el dueño sube sus cambios; los demás usan la del grupo
    if (!SY.owner) SY.firePending = false;
    if (SY.owner && !SY.firePending && role && role.fire == null && S.settings.fire) { SY.fire = S.settings.fire; SY.firePending = true; }
    if (SY.owner && SY.firePending && SY.fire) {
      try { const r = await rpc('set_group_fire', { p_fire: SY.fire }); SY.fire = (r && r.fire) || SY.fire; SY.firePending = false; changed = true; }
      catch (e) {
        if (e && e.code === 'offline') throw e;
        if (/potencia_invalida|no_autorizado/.test((e && e.message) || '')) SY.firePending = false;
        fireErr = 'Potencia de fuego: ' + friendly(e); // no detiene la sincronización de jugadores y partidas
      }
    } else if (role && 'fire' in role) {
      const f = validFire(role.fire);
      if (JSON.stringify(f) !== JSON.stringify(SY.fire || null)) { SY.fire = f; changed = true; }
    }
    // Incremental: solo lo que cambió desde la última vez. Todo de nuevo si cambió el grupo o si faltan los dueños de perfil.
    const same = S.cloudGroup === SY.group.id;
    const pSince = same && S.ownersOk ? S.sinceP : null, mSince = same ? S.sinceM : null;
    const [players, matches] = await Promise.all([fetchRows('players', pSince), fetchRows('matches', mSince)]);
    changed = mergeRemote(players, matches);
    const O = owners();
    players.forEach((r) => { if ('owner_user' in r && O[r.id] !== (r.owner_user || null)) { O[r.id] = r.owner_user || null; changed = true; } });
    if (!noOwnerCol) S.ownersOk = true;
    S.cloudGroup = SY.group.id; S.sinceP = nextSince(pSince, players); S.sinceM = nextSince(mSince, matches);
    if (!opts.pullOnly) {
      const up = pendingChanges();
      if (up.players.length) await upsert('players', up.players);
      if (up.matches.length) await upsert('matches', up.matches);
      const C = cloud();
      up.players.forEach(({ row, k }) => { if (k) C.p[row.id] = k; else delete C.p[row.id]; });
      up.matches.forEach(({ row, k }) => { if (k) C.m[row.id] = k; else delete C.m[row.id]; });
    }
    const wasTaken = !!SY.taken;
    await claimMine();
    if (wasTaken !== !!SY.taken) changed = true;
    await flushLiveQ();
    SY.lastSync = Date.now(); SY.error = fireErr; ok = true;
    if (SY.paused) { SY.paused = false; changed = true; toast('☁️ El grupo en línea volvió a funcionar'); }
    else if (opts.manual) toast(fireErr || (changed ? '☁️ Datos actualizados' : '☁️ Todo al día'));
  } catch (e) {
    SY.error = friendly(e);
    // Pausado: se avisa en Partida y en Más. Sin internet no se sabe, así que no cambia el aviso.
    if (e && e.code === 'paused' && !SY.paused) { SY.paused = true; changed = true; }
    if (opts.manual) toast(SY.error);
  } finally {
    syncBusy = false; saveSync(); saveLocal();
    if (changed || view === 'more' || view === 'match') softRender();
  }
  return ok;
}
/* ---------- Potencia de fuego del grupo (solo el dueño la cambia) ---------- */
function validFire(f) {
  if (!f || typeof f !== 'object') return null;
  const out = {};
  for (const t of Object.keys(FIRE_DEFAULT)) {
    out[t] = {};
    for (const md of ['semi', 'auto']) { const v = f[t] && f[t][md]; if (typeof v !== 'number' || !(v >= 0 && v <= 10)) return null; out[t][md] = v; }
  }
  return out;
}
// En grupo todos usan la del grupo (o la de fábrica si el dueño no la ha definido); fuera del grupo, la del celular
function groupFire() { return inGroup() ? (SY.fire || FIRE_DEFAULT) : null; }
function fireLocked() { return inGroup() && !SY.owner; }
function setGroupFire(t) {
  if (!inGroup()) return false;
  if (!SY.owner) { toast('Solo el dueño del grupo puede cambiar la potencia'); return true; }
  SY.fire = t; SY.firePending = true; saveSync(); scheduleSync(1500);
  return true;
}
function scheduleSync(ms = 4000) { if (inGroup() && !syncTimer) syncTimer = setTimeout(() => { syncTimer = null; syncNow(); }, ms); }

/* ---------- Unirse / crear el grupo ---------- */
async function enterGroup(code, create, name) {
  code = String(code || '').trim();
  const g = create ? await rpc('create_group', { p_name: name || 'Peras Recon', p_code: code }) : await rpc('join_group', { p_code: code });
  if (!g || !g.id) throw new SyncError('Respuesta inesperada', 'http');
  // ¿Es otro grupo (p. ej. se borró y se creó uno nuevo)? Entonces nada de lo de este celular está en él todavía
  const prev = S.cloudGroup || (SY.group && SY.group.id);
  if (prev && prev !== g.id) { S.cloud = { p: {}, m: {} }; S.matches.forEach((m) => { m.cloud = false; }); }
  if (prev !== g.id || !S.cloud || !Object.keys(S.cloud.p || {}).length) { S.sinceP = S.sinceM = null; S.owners = {}; S.ownersOk = false; } // baja todo la primera vez
  S.cloudGroup = g.id; saveLocal();
  SY.group = { id: g.id, name: str(g.name, 40) }; SY.code = code; SY.error = null; SY.kicked = false; SY.owner = !!create; saveSync();
  await syncNow({ pullOnly: true });
  // Lo que había solo en este celular: ¿subirlo al grupo?
  const C = cloud();
  S.players.forEach((p) => { if (p.id === myId()) delete p.local; });
  const lp = S.players.filter((p) => !(p.id in C.p) && p.id !== myId()), lm = S.matches.filter((m) => !m.cloud);
  const done = () => {
    syncNow();
    // Sin perfil todavía (bienvenida o recién instalada): que se elija de la lista del equipo
    const hasMe = myId() && S.players.some((p) => p.id === myId());
    if (!hasMe && typeof viewWelcome === 'function') { S.onboarded = false; obStep = 2; go('welcome'); return toast(`☁️ Conectado a ${SY.group.name}: ahora elígete de la lista`); }
    if (view === 'welcome' && typeof finishOnboarding === 'function') return finishOnboarding(`☁️ Conectado a ${SY.group.name}: ya apareces en Jugadores`);
    render(); toast(`☁️ Conectado a ${SY.group.name}`);
  };
  if (!lp.length && !lm.length) return done();
  dialog(`<h3>☁️ Datos de este celular</h3><p>Tienes ${lp.length ? `<b>${lp.length} jugador${lp.length === 1 ? '' : 'es'}</b>` : ''}${lp.length && lm.length ? ' y ' : ''}${lm.length ? `<b>${lm.length} partida${lm.length === 1 ? '' : 's'}</b>` : ''} que no están en el grupo. ¿Los subo para que todos los vean en el ranking?</p>
    <div class="opts"><button class="btn primary" data-dlg="up">☁️ Subir todo</button><button class="btn" data-dlg="no">Dejarlos solo en este celular</button></div>`, {
    up: () => { lm.forEach((m) => { m.cloud = true; }); lp.forEach((p) => { delete p.local; }); saveLocal(); done(); },
    no: () => { lp.forEach((p) => { p.local = true; }); saveLocal(); done(); },
  });
}
function leaveGroup() {
  confirmDlg('Salir del grupo', 'Este celular deja de sincronizar. Los datos que ya tienes se quedan aquí.', 'Salir', () => {
    SY = { session: SY.session, uid: SY.uid }; saveSync(); S.cloud = { p: {}, m: {} }; S.joined = null; S.sinceP = S.sinceM = null; S.owners = {}; S.ownersOk = false; if (S.current) delete S.current.live; saveLocal(); render(); toast('Saliste del grupo');
  }, true);
}

/* ---------- Partida en vivo: admin ---------- */
function newCode() { const r = crypto.getRandomValues(new Uint8Array(5)); return [...r].map((x) => CODE_ABC[x % CODE_ABC.length]).join(''); }
const liveQ = () => S.liveQ || (S.liveQ = { status: {}, close: {} });
function liveState(c) {
  const names = {};
  c.teams.forEach((t) => t.players.forEach((p) => { names[p] = pname(p); }));
  return {
    mode: c.mode, cfg: c.cfg, round: c.round, score: c.score, zone: c.zone.acc.map((v) => Math.round(v / 1000)), out: c.out, stats: c.stats,
    teams: c.teams.map((t) => ({ name: t.name, color: t.color, players: t.players })), names,
    timer: { dur: c.timer.dur, elapsed: Math.round(c.timer.elapsed), running: !!c.timer.running, at: Date.now() },
    reload: S.reload ? { end: S.reload.end, dur: S.reload.dur } : null,
  };
}
const upsertLive = (code, state, status) => sbFetch('/rest/v1/live_matches?on_conflict=code', {
  method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ code, group_id: SY.group.id, state, status }),
});
async function flushLiveQ() {
  const q = S.liveQ; if (!q) return;
  for (const st of ['confirmed', 'rejected']) {
    const list = Object.keys(q.status).filter((id) => q.status[id] === st && /^[0-9a-f-]{36}$/.test(id));
    if (!list.length) continue;
    await sbFetch(`/rest/v1/reports?id=in.(${list.join(',')})`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: st }) });
    list.forEach((id) => delete q.status[id]); saveLocal();
  }
  for (const code of Object.keys(q.close)) { await upsertLive(code, q.close[code], 'done'); delete q.close[code]; saveLocal(); }
}
function ledgerAdd(s, v, flags = {}, round) {
  const c = S.current; if (!c || !c.live) return;
  c.live.ledger.push({ r: round || c.round, s: s || null, v: v || null, e: !!flags.e, o: !!flags.o });
}
const teamIdx = (c, pid) => c.teams.findIndex((t) => t.players.includes(pid));
// Aplica una eliminación que vino de reportes (sin pasar por los diálogos)
function applyElim(s, v, flags, round) {
  const c = S.current; snap();
  if (s) stat(c, s, 'elims');
  if (v) { stat(c, v, 'outs'); if (MODES[c.mode].kind === 'rounds' && round === c.round) c.out[v] = true; }
  ledgerAdd(s, v, flags, round);
  ev(c, s ? `🎯 ${pname(s)} eliminó a ${v ? pname(v) : 'un rival'} · 📲` : `💀 ${pname(v)} eliminado · 📲`);
  tone(1047, 0.1); vib(80);
}
function processReports(reps) {
  const c = S.current, L = c.live, q = liveQ(); let changed = false; const hit = new Set();
  const decide = (id, st) => { q.status[id] = st; changed = true; };
  (reps || []).forEach((r) => {
    if (!r || L.seen[r.id]) return;
    L.seen[r.id] = 1; changed = true;
    const rep = { id: r.id, kind: r.kind, round: num(r.round, 1), s: r.shooter || null, v: r.victim || null, by: r.reporter_player || null };
    const ts = rep.s ? teamIdx(c, rep.s) : -2, tv = rep.v ? teamIdx(c, rep.v) : -2;
    if (!rep.v || tv < 0 || ts === -1 || ts === tv) return decide(rep.id, 'rejected'); // no cuadra con los equipos
    if (rep.kind === 'elim') {
      if (!rep.s) return decide(rep.id, 'rejected');
      const led = L.ledger.find((x) => x.r === rep.round && x.v === rep.v && !x.e && (x.s === rep.s || x.s === null));
      if (led) {
        if (led.s === null) { snap(); stat(c, rep.s, 'elims'); ev(c, `🎯 ${pname(rep.s)} eliminó a ${pname(rep.v)} · 📲`); led.s = rep.s; }
        led.e = true; return decide(rep.id, 'confirmed');
      }
      const pair = L.inbox.find((x) => x.kind === 'out' && x.round === rep.round && x.v === rep.v && (!x.s || x.s === rep.s));
      if (pair) { L.inbox = L.inbox.filter((x) => x !== pair); applyElim(rep.s, rep.v, { e: true, o: true }, rep.round); hit.add(tv); decide(rep.id, 'confirmed'); return decide(pair.id, 'confirmed'); }
    } else {
      const led = L.ledger.find((x) => x.r === rep.round && x.v === rep.v && !x.o && (!rep.s || !x.s || x.s === rep.s));
      if (led) { led.o = true; return decide(rep.id, 'confirmed'); }
      const pair = L.inbox.find((x) => x.kind === 'elim' && x.round === rep.round && x.v === rep.v && (!rep.s || x.s === rep.s));
      if (pair) { L.inbox = L.inbox.filter((x) => x !== pair); applyElim(pair.s, rep.v, { e: true, o: true }, rep.round); hit.add(tv); decide(rep.id, 'confirmed'); return decide(pair.id, 'confirmed'); }
    }
    L.inbox.push(rep); tone(880, 0.08); vib(40);
  });
  return { changed, hit };
}
async function adminLoop() {
  let c = S.current, L = c.live;
  const st = liveState(c), key = hsh({ ...st, timer: { ...st.timer, at: 0, elapsed: st.timer.running ? 0 : st.timer.elapsed } });
  if (!L.up || key !== liveKey || (st.timer.running && Date.now() - livePushAt > 15000)) {
    try { await upsertLive(L.code, st, 'live'); } catch (e) {
      if (!L.up && /row-level|duplicate/i.test(e.message)) { L.code = newCode(); saveLocal(); softRender(); }
      throw e;
    }
    liveKey = key; livePushAt = Date.now();
    if (!L.up) { L.up = true; saveLocal(); softRender(); }
  }
  const reps = await sbFetch(`/rest/v1/reports?code=eq.${L.code}&status=eq.pending&order=created_at&select=id,kind,round,shooter,victim,reporter_player`);
  c = S.current; if (!c || !c.live || c.live.code !== L.code) return;
  const { changed, hit } = processReports(reps);
  if (changed) {
    saveLocal(); softRender();
    hit.forEach((t) => { if (!dialogOpen()) checkWipe(t); });
    flushLiveQ().catch(() => {});
  }
}

/* ---------- Partida en vivo: jugadores que se unen con el código ---------- */
async function joinerLoop() {
  const J = S.joined; let changed = false;
  for (const r of J.reports.filter((x) => !x.id && !x.err)) {
    try {
      const rows = await sbFetch('/rest/v1/reports?select=id,status', { method: 'POST', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ code: J.code, group_id: SY.group.id, kind: r.kind, round: r.round, shooter: r.s, victim: r.v, reporter_player: J.me }) });
      r.id = rows[0].id; r.status = rows[0].status;
    } catch (e) { if (e.code === 'offline') throw e; r.err = /row-level/i.test(e.message) ? 'La partida ya terminó' : friendly(e); }
    changed = true; saveLocal();
  }
  const rows = await sbFetch(`/rest/v1/live_matches?code=eq.${J.code}&select=state,status,updated_at`);
  if (S.joined !== J) return;
  if (rows && rows[0]) { J.last = rows[0]; J.seenAt = Date.now(); }
  const sent = J.reports.filter((x) => x.id).map((x) => x.id);
  if (sent.length) {
    const st = await sbFetch(`/rest/v1/reports?id=in.(${sent.join(',')})&select=id,status`);
    (st || []).forEach((s) => { const r = J.reports.find((x) => x.id === s.id); if (r && r.status !== s.status) { r.status = s.status; changed = true; } });
  }
  mirrorReload(J.last && J.last.status === 'live' ? J.last.state.reload : null);
  const k = hsh([J.last, J.reports.map((r) => r.status)]);
  if (k !== joinKey) { joinKey = k; changed = true; }
  if (changed) { saveLocal(); if (view === 'play') softRender(); }
}
// La recarga que pone el admin aparece (con bocina) en los celulares de los jugadores
function mirrorReload(r) {
  if (r && num(r.end) > Date.now()) {
    if (!S.reload || S.reload.end !== r.end) { S.reload = { end: num(r.end), dur: num(r.dur, 60000), warned: false, lastBeep: null, remote: true }; saveLocal(); renderReload(); }
  } else if (S.reload && S.reload.remote) { S.reload = null; saveLocal(); renderReload(); }
}

async function liveLoop() {
  if (liveBusy || !inGroup() || document.hidden) return;
  const admin = S.current && S.current.live, joined = !S.current && S.joined;
  if (!admin && !joined && !(S.liveQ && (Object.keys(S.liveQ.status).length || Object.keys(S.liveQ.close).length))) return;
  liveBusy = true;
  try {
    await flushLiveQ();
    if (admin) await adminLoop(); else if (joined) await joinerLoop();
    if (liveErr) { liveErr = null; if (view === 'play') softRender(); }
  } catch (e) {
    const m = friendly(e); if (m !== liveErr) { liveErr = m; if (view === 'play') softRender(); }
  } finally { liveBusy = false; }
}

/* ---------- Vistas ---------- */
const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }); };

const createGroupHtml = () => `<details class="howto"><summary>¿Primera vez o se borró el grupo? Crear el grupo</summary>
        <p class="help small">Solo una persona lo hace, una vez. Inventa un código de al menos 6 caracteres y compártelo solo con tu equipo.</p>
        <form data-form="groupcreate" class="fgrid"><label>Nombre del grupo<input name="name" value="Peras Recon" maxlength="40"></label>
          <label>Código de acceso<input name="code" minlength="6" maxlength="40" autocomplete="off" autocapitalize="off" required></label>
          <button class="btn primary">Crear grupo</button></form>
      </details>`;
// Aviso de proyecto pausado en Supabase (plan gratis, ~1 semana sin uso)
function pausedHtml() {
  if (!inGroup() || !SY.paused) return '';
  return `<section class="warnbox paused"><b>⚠️ El grupo en línea está pausado</b>
    <p>Supabase lo pausó porque pasó alrededor de una semana sin que nadie usara la app. La app funciona normal en el campo; lo que no funciona es sincronizar ni unirse a partidas con código. Las partidas terminadas se guardan y <b>se suben solas</b> cuando se reactive.</p>
    ${SY.owner ? '<p><b>Reactívalo tú</b> (necesitas internet): entra a <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com/dashboard</a>, abre el proyecto y toca <b>Restore project</b> (o <b>Resume</b>). Tarda unos minutos.</p>'
      : '<p>Avísale al dueño del grupo para que lo reactive desde Supabase.</p>'}
    <button class="btn small" data-act="syncnow">🔄 Revisar de nuevo</button></section>`;
}
function groupSectionHtml() {
  if (!inGroup()) {
    return `<section><h2>☁️ Grupo en línea</h2>
      <p class="help">Conecta este celular al grupo de tu equipo para compartir <b>jugadores, ranking e historial</b> y unirte a partidas con código. Necesita internet solo para sincronizar.</p>
      <form class="add" data-form="groupjoin"><input name="code" placeholder="Código del grupo" autocomplete="off" autocapitalize="off" maxlength="40" required><button class="btn primary">Unirme</button></form>
      ${createGroupHtml()}
    </section>`;
  }
  const n = pendingCount();
  return `<section><h2>☁️ Grupo en línea</h2>
    <p>Conectado a <b>${esc(SY.group.name)}</b></p>
    <p class="muted small">${SY.lastSync ? `Última sincronización: ${ago(SY.lastSync)}` : 'Aún sin sincronizar'}${n ? ` · ${n} cambio${n === 1 ? '' : 's'} por subir` : ''}</p>
    ${SY.paused ? pausedHtml() : SY.error ? `<p class="small" style="color:var(--accent-hi)">⚠️ ${esc(SY.error)}</p>` : ''}
    ${SY.taken ? '<p class="small" style="color:var(--accent-hi)">🔒 Tu perfil está ligado a otro celular: tus cambios de nombre y marcadoras no se suben. Pídele al dueño del grupo que lo libere.</p>' : ''}
    ${SY.kicked ? `<form class="add" data-form="groupjoin"><input name="code" placeholder="Código del grupo" autocomplete="off" autocapitalize="off" maxlength="40" required><button class="btn primary">Entrar</button></form>${createGroupHtml()}` : ''}
    <div class="actions"><button class="btn" data-act="syncnow">🔄 Sincronizar</button><button class="btn ghost" data-act="leavegroup">Salir del grupo</button></div>
    ${SY.owner ? '<button class="btn wide" data-act="groupcode" style="margin-top:10px">🔑 Cambiar código del grupo</button>' : ''}
    <p class="help small">Se comparten jugadores, partidas confirmadas y ranking. Tu perfil (marcadoras, tanques, loadouts) se queda en este celular.</p>
  </section>`;
}

function liveBannerHtml(c) {
  if (!inGroup()) return '';
  const L = c.live;
  if (!L) return `<section class="livebar"><span>📡 Sin código de partida</span><button class="btn small" data-act="liveopen">Abrir</button></section>`;
  const st = L.up ? (liveErr ? `<small class="muted">Sin señal: los reportes llegarán al reconectar</small>` : '<small class="ok">● Abierta a reportes</small>') : `<small class="muted">⏳ Se abrirá al tener señal${liveErr ? ` · ${esc(liveErr)}` : ''}</small>`;
  const item = (r) => {
    const txt = r.kind === 'elim' ? `🎯 <b>${esc(pname(r.s))}</b> dice que eliminó a <b>${esc(pname(r.v))}</b>` : `💀 <b>${esc(pname(r.v))}</b> dice que lo eliminó ${r.s ? `<b>${esc(pname(r.s))}</b>` : 'alguien'}`;
    return `<li><div>${txt}${MODES[c.mode].kind === 'rounds' ? `<br><small class="muted">Ronda ${r.round}</small>` : ''}</div>
      <span class="ynbtns"><button class="btn small primary" data-act="repok" data-id="${esc(r.id)}" aria-label="Confirmar">✓</button><button class="btn small" data-act="repno" data-id="${esc(r.id)}" aria-label="Rechazar">✕</button></span></li>`;
  };
  return `<section class="livebar"><div><small class="muted">Código de partida</small><div class="code">${esc(L.code)}</div>${st}</div>
    <button class="btn small ghost" data-act="livehelp" aria-label="Cómo se unen">?</button></section>
    ${L.inbox.length ? `<section><h2>📥 Por confirmar (${L.inbox.length})</h2><ul class="inbox">${L.inbox.map(item).join('')}</ul></section>` : ''}`;
}

function viewJoined() {
  const J = S.joined, row = J.last, st = row && row.state;
  const leave = '<button class="btn ghost wide" data-act="jleave">Salir de la partida</button>';
  const head = `<header class="top"><div><small>📡 Partida ${esc(J.code)}</small><h1>${st && MODES[st.mode] ? `${MODES[st.mode].icon} ${MODES[st.mode].name}` : 'Conectando…'}</h1></div></header>`;
  const conn = liveErr ? `<p class="small" style="color:var(--accent-hi)">⚠️ ${esc(liveErr)}${J.seenAt ? ` · último dato ${ago(J.seenAt)}` : ''}</p>` : '';
  if (!st || !MODES[st.mode] || !Array.isArray(st.teams)) return head + conn + '<div class="empty"><span>📡</span>Esperando los datos de la partida…</div>' + leave;
  const md = MODES[st.mode], kind = md.kind, done = row.status === 'done';
  const teams = st.teams.slice(0, 4).map((t) => ({ name: str(t.name, 30), color: COLOR_RE.test(t.color) ? t.color : '#94a3b8', players: ids(t.players) }));
  const nm = (id) => str((st.names || {})[id], 24) || pname(id);
  const out = st.out || {}, my = J.me ? teams.findIndex((t) => t.players.includes(J.me)) : -1;
  const nr = num(st.cfg && st.cfg.rounds, 0);
  const sub = kind === 'rounds' ? `Ronda ${num(st.round, 1)}${nr > 0 ? ` de ${nr}` : ''}` : kind === 'points' ? `Meta: ${num(st.cfg && st.cfg.target, 1)} capturas` : 'Control de zona';
  const score = (i) => (kind === 'zone' ? clockUp(num((st.zone || [])[i]) * 1000) : num((st.score || [])[i]));
  const stIcon = { pending: '🕐 Por confirmar', confirmed: '✅ Confirmado', rejected: '❌ Rechazado' };
  const repTxt = (r) => (r.kind === 'elim' ? `🎯 Eliminé a ${esc(nm(r.v))}` : `💀 Me eliminó ${r.s ? esc(nm(r.s)) : 'alguien'}`);
  return `${head}${conn}
  <p class="muted small" style="margin-top:-6px">${sub}${done ? ' · 🏁 Terminada' : ''}</p>
  ${done ? '' : `<section class="timer-box"><div id="jclock" class="clock">–:––</div></section>`}
  <section class="board">${teams.map((t, i) => `<div class="team" style="--c:${t.color}"><div class="tn">${esc(t.name)}</div><div class="score">${score(i)}</div>${kind === 'rounds' && t.players.length ? `<small>${t.players.filter((p) => !out[p]).length}/${t.players.length} en juego</small>` : ''}</div>`).join('')}</section>
  ${done ? '<p class="help">🏁 La partida terminó. El resultado aparecerá en el Historial y el Ranking cuando el admin lo suba.</p>' : my < 0 ? `<section><h2>¿Quién eres?</h2><div class="opts">${teams.flatMap((t) => t.players.map((p) => `<button class="btn" style="border-left:4px solid ${t.color}" data-act="jme" data-id="${p}">${esc(nm(p))}</button>`)).join('')}</div></section>`
    : `<section><p>Eres <b>${esc(nm(J.me))}</b> · <span style="color:${teams[my].color}">${esc(teams[my].name)}</span> <button class="linkbtn" data-act="jme" data-id="">cambiar</button></p>
      <div class="actions"><button class="btn primary big" data-act="jelim">🎯 Eliminé a…</button><button class="btn big" data-act="jout">💀 Me eliminaron</button></div>
      <p class="muted small">El admin confirma tus reportes. Si coinciden con lo que reporta el otro jugador, se confirman solos.</p></section>`}
  ${J.reports.length ? `<section><h2>Mis reportes</h2><ul class="inbox">${J.reports.slice().reverse().map((r) => `<li><div>${repTxt(r)}${kind === 'rounds' ? ` <small class="muted">· ronda ${r.round}</small>` : ''}</div><small>${r.err ? '⚠️ ' + esc(r.err) : r.id ? stIcon[r.status] || '' : '⏳ Enviando…'}</small></li>`).join('')}</ul></section>` : ''}
  <section class="rosters">${teams.map((t) => `<div class="roster" style="--c:${t.color}"><h3>${esc(t.name)}</h3>${t.players.map((p) => `<div class="chip ${kind === 'rounds' && out[p] ? 'out' : ''}" style="--c:${t.color}"><b>${esc(nm(p))}</b></div>`).join('')}</div>`).join('')}</section>
  ${leave}`;
}
function updateJoinClock() {
  const el = document.getElementById('jclock'), J = S.joined; if (!el || !J || !J.last) return;
  const t = (J.last.state || {}).timer; if (!t) return;
  const el2 = num(t.elapsed) + (t.running ? Date.now() - num(t.at, Date.now()) : 0);
  el.textContent = num(t.dur) > 0 ? clock(num(t.dur) - el2) : clockUp(el2); // sin límite: cuenta hacia arriba
  el.classList.toggle('paused', !t.running);
}
function joinReport(kind, s, v) {
  const J = S.joined, st = J.last && J.last.state;
  J.reports.push({ lid: uid(), kind, s: s || null, v: v || null, round: num(st && st.round, 1), status: null });
  saveLocal(); render(); vib(60);
  liveLoop();
}

/* ---------- Enganches con app.js ---------- */
const saveLocal = save;
save = function () { saveLocal(); if (inGroup() && !S.current) scheduleSync(); };

const _startMatch = startMatch;
startMatch = function () {
  _startMatch();
  if (S.current && inGroup()) { S.current.live = { code: newCode(), up: false, ledger: [], inbox: [], seen: {} }; saveLocal(); render(); setTimeout(liveLoop, 50); }
};
const _finishMatch = finishMatch;
finishMatch = function (force) {
  const c = S.current;
  if (c && c.live && c.live.inbox.length && force !== true) {
    return confirmDlg('Reportes sin confirmar', `Hay ${c.live.inbox.length} reporte${c.live.inbox.length === 1 ? '' : 's'} por confirmar. Si terminas ahora no se cuentan.`, 'Terminar de todos modos', () => finishMatch(true), true);
  }
  const live = c && c.live;
  if (live) { c.live.inbox.forEach((r) => { liveQ().status[r.id] = 'rejected'; }); liveQ().close[live.code] = liveState(c); }
  _finishMatch();
  if (live) { saveLocal(); liveLoop(); }
};
const _undo = undo;
undo = function () {
  const keep = S.current && S.current.live;
  _undo();
  if (keep && S.current) { S.current.live = { ...keep, ledger: (S.current.live || keep).ledger }; saveLocal(); }
};
ACT.undo = () => undo();
const _markOut = markOut;
markOut = function (pid, t) { _markOut(pid, t); ledgerAdd(elimBy, pid); };
const _doElim = doElim;
doElim = function (pid, t, victim) {
  elimBy = pid;
  try { _doElim(pid, t, victim); } finally { elimBy = null; }
  if (!victim) { ledgerAdd(pid, null); saveLocal(); }
};
const _startReload = startReload;
startReload = function (min) { if (S.reload && S.reload.remote) S.reload = null; _startReload(min); };
const _renderReload = renderReload;
renderReload = function () {
  _renderReload();
  if (S.reload && S.reload.remote) {
    const el = $('#reload');
    el.querySelectorAll('.tctrl, [data-act="reloadcancel"]').forEach((x) => x.remove());
    el.querySelector('.rl-in').insertAdjacentHTML('beforeend', '<p class="muted small">📡 La controla el admin de la partida</p><button class="btn ghost wide" data-act="reloadhide">Ocultar</button>');
  }
};

const _viewLive = viewLive;
viewLive = function () { return _viewLive().replace('</header>', '</header>' + liveBannerHtml(S.current)); };
const _viewSetup = viewSetup;
viewSetup = function () {
  if (S.joined) return viewJoined();
  const html = _viewSetup();
  return inGroup() ? html.replace('</header>', `</header>${pausedHtml()}<section class="livebar"><span>📡 ¿Alguien más lleva la partida?</span><button class="btn small" data-act="joinmatch">Unirme con código</button></section>`) : html;
};
const _viewMore = viewMore;
viewMore = function () { return _viewMore().replace('<section><h2>Respaldo</h2>', groupSectionHtml() + '<section><h2>Respaldo</h2>'); };
const _viewMatch = viewMatch;
viewMatch = function () {
  const html = _viewMatch(), m = S.matches.find((x) => x.id === viewArg);
  if (!m || !inGroup()) return html;
  const up = m.cloud && cloud().m[m.id] === hsh(m);
  const box = m.cloud ? `<section class="livebar"><span>${up ? '☁️ En el ranking del grupo' : '⏳ Se subirá al grupo al tener señal'}</span>${up ? '' : '<button class="btn small" data-act="syncnow">Reintentar</button>'}</section>`
    : `<section class="livebar"><span>📱 Solo en este celular</span><button class="btn small primary" data-act="cloudup" data-id="${m.id}">✅ Confirmar y subir</button></section>`;
  return html.replace('<section>', box + '<section>');
};

Object.assign(ACT, {
  syncnow: () => syncNow({ manual: true }),
  leavegroup: leaveGroup,
  groupcode: () => dialog(`<h3>🔑 Cambiar código del grupo</h3><p class="help">Solo tú puedes hacerlo porque creaste el grupo. Comparte el código nuevo solo con tu equipo.</p>
    <form data-form="groupcode" class="fgrid"><label>Código nuevo<input name="code" minlength="6" maxlength="40" autocomplete="off" autocapitalize="off" required></label>
    <label class="chkrow"><input type="checkbox" name="kick"> Sacar a todos los demás (tendrán que entrar con el código nuevo)</label>
    <p class="muted small">Si no los sacas, los celulares conectados siguen dentro y el código nuevo solo aplica para quien se una después. Jugadores, partidas y ranking no se borran.</p>
    <button class="btn primary">Cambiar código</button></form>`),
  cloudup: (d) => {
    const m = S.matches.find((x) => x.id === d.id); if (!m) return;
    confirmDlg('Confirmar resultado', 'Revisa marcador y estadísticas: al subirla, la partida cuenta en el ranking de todo el grupo.', '☁️ Confirmar y subir', () => {
      m.cloud = true; saveLocal(); render(); syncNow().then((ok) => toast(ok ? '☁️ Partida subida al grupo' : '⏳ Se subirá al tener señal'));
    });
  },
  liveopen: () => { const c = S.current; if (!c || c.live) return; c.live = { code: newCode(), up: false, ledger: [], inbox: [], seen: {} }; saveLocal(); render(); liveLoop(); },
  livehelp: () => dialog(`<h3>📡 Cómo se unen</h3><ol class="steps"><li>Los jugadores abren la app con internet (por ejemplo, conectados al hotspot de tu celular).</li><li>En <b>Partida</b> tocan <b>Unirme con código</b> y escriben <b>${esc(S.current.live.code)}</b>.</li><li>Reportan <b>Eliminé a…</b> o <b>Me eliminaron</b>. Si el tirador y la víctima coinciden se confirma solo; si no, te llega aquí para confirmarlo.</li></ol><p class="help small">Sin señal no pasa nada: tú sigues anotando aquí y subes la partida al final.</p><div class="opts"><button class="btn" data-dlg="ok">Entendido</button></div>`),
  repok: (d) => {
    const c = S.current, L = c && c.live, r = L && L.inbox.find((x) => x.id === d.id); if (!r) return;
    L.inbox = L.inbox.filter((x) => x !== r);
    applyElim(r.kind === 'elim' ? r.s : r.s, r.v, { e: r.kind === 'elim', o: r.kind === 'out' }, r.round);
    liveQ().status[r.id] = 'confirmed'; saveLocal(); render();
    if (r.round === c.round) checkWipe(teamIdx(c, r.v));
    liveLoop();
  },
  repno: (d) => {
    const L = S.current && S.current.live; if (!L) return;
    L.inbox = L.inbox.filter((x) => x.id !== d.id); liveQ().status[d.id] = 'rejected'; saveLocal(); render(); liveLoop();
  },
  joinmatch: () => dialog(`<h3>📡 Unirme a una partida</h3><p class="help">Escribe el código que aparece en el celular del admin.</p>
    <form data-form="joinmatch"><input name="code" maxlength="5" autocomplete="off" autocapitalize="characters" placeholder="Ej. K7Q2M" style="text-transform:uppercase;letter-spacing:.2em;text-align:center" required>
    <div class="opts" style="margin-top:10px"><button class="btn primary">Unirme</button></div></form>`),
  jme: (d) => { S.joined.me = d.id || null; saveLocal(); render(); },
  jleave: () => confirmDlg('Salir de la partida', 'Dejas de ver la partida en vivo. Tus reportes enviados se conservan.', 'Salir', () => {
    S.joined = null; if (S.reload && S.reload.remote) S.reload = null; saveLocal(); renderReload(); render();
  }),
  jelim: () => {
    const J = S.joined, st = J.last.state, kind = MODES[st.mode].kind, out = st.out || {};
    const rivals = st.teams.filter((t) => !ids(t.players).includes(J.me)).flatMap((t) => ids(t.players).map((p) => [p, COLOR_RE.test(t.color) ? t.color : '#94a3b8'])).filter(([p]) => !(kind === 'rounds' && out[p]));
    const h = {}; rivals.forEach(([p], i) => { h['v' + i] = () => joinReport('elim', J.me, p); });
    dialog(`<h3>🎯 ¿A quién eliminaste?</h3><div class="opts">${rivals.map(([p, col], i) => `<button class="btn" style="border-left:4px solid ${col}" data-dlg="v${i}">${esc(str((st.names || {})[p], 24) || pname(p))}</button>`).join('') || '<p class="muted">No quedan rivales en juego.</p>'}<button class="btn ghost" data-dlg="no">Cancelar</button></div>`, h);
  },
  jout: () => {
    const J = S.joined, st = J.last.state;
    const rivals = st.teams.filter((t) => !ids(t.players).includes(J.me)).flatMap((t) => ids(t.players).map((p) => [p, COLOR_RE.test(t.color) ? t.color : '#94a3b8']));
    const h = { none: () => joinReport('out', null, J.me) }; rivals.forEach(([p], i) => { h['s' + i] = () => joinReport('out', p, J.me); });
    dialog(`<h3>💀 ¿Quién te eliminó?</h3><div class="opts">${rivals.map(([p, col], i) => `<button class="btn" style="border-left:4px solid ${col}" data-dlg="s${i}">${esc(str((st.names || {})[p], 24) || pname(p))}</button>`).join('')}<button class="btn" data-dlg="none">No sé quién</button><button class="btn ghost" data-dlg="no">Cancelar</button></div>`, h);
  },
  reloadhide: () => { $('#reload').classList.remove('show'); },
});
Object.assign(FORMS, {
  groupcode: async (f) => {
    const code = f.elements.code.value.trim(), kick = f.elements.kick.checked;
    if (code.length < 6) return toast('El código debe tener al menos 6 caracteres');
    const go2 = async () => {
      try {
        const r = await rpc('change_group_code', { p_code: code, p_kick: kick });
        SY.code = code; saveSync(); closeDialog(); render();
        toast(kick ? `🔑 Código cambiado · ${r.removed} celular${r.removed === 1 ? '' : 'es'} fuera` : '🔑 Código cambiado');
      } catch (e) { toast(friendly(e)); }
    };
    if (kick) return confirmDlg('Sacar a todos', 'Todos los demás celulares tendrán que volver a entrar con el código nuevo. ¿Seguro?', 'Cambiar y sacar a todos', go2, true);
    go2();
  },
  groupjoin: (f) => groupSubmit(f, false),
  groupcreate: (f) => groupSubmit(f, true),
  joinmatch: async (f) => {
    const code = f.elements.code.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) return toast('El código tiene 5 letras o números');
    const b = f.querySelector('button'); b.disabled = true; b.textContent = 'Buscando…';
    try {
      const rows = await sbFetch(`/rest/v1/live_matches?code=eq.${code}&select=state,status,updated_at`);
      if (!rows || !rows[0]) { b.disabled = false; b.textContent = 'Unirme'; return toast('No encontré esa partida. ¿El admin ya tiene señal?'); }
      const st = rows[0].state || {}, me = S.profile && S.profile.playerId;
      const inMatch = (st.teams || []).some((t) => ids(t.players).includes(me));
      S.joined = { code, me: inMatch ? me : null, reports: [], last: rows[0], seenAt: Date.now() };
      liveErr = null; saveLocal(); closeDialog(); go('play'); toast('📡 Te uniste a la partida');
    } catch (e) { b.disabled = false; b.textContent = 'Unirme'; toast(friendly(e)); }
  },
});
async function groupSubmit(f, create) {
  // Para unirse no hace falta perfil: después se elige de la lista del equipo. Para crear el grupo, sí.
  if (create && (!myId() || !S.players.some((p) => p.id === myId()))) {
    return dialog(`<h3>👤 Primero tu perfil</h3><p>Para conectarte al grupo necesitas tu perfil de jugador: así apareces en Jugadores de todos, con tus marcadoras.</p>
      <div class="opts"><button class="btn primary" data-dlg="go">Crear mi perfil</button><button class="btn ghost" data-dlg="no">Cancelar</button></div>`,
    { go: () => { S.onboarded = false; obStep = 2; go('welcome'); } });
  }
  const b = f.querySelector('button'), txt = b.textContent; b.disabled = true; b.textContent = 'Conectando…';
  try { await enterGroup(f.elements.code.value, create, f.elements.name && f.elements.name.value); } catch (e) { toast(friendly(e)); } finally { b.disabled = false; b.textContent = txt; }
}

/* ---------- Perfiles protegidos: acciones ---------- */
const lockMsg = () => toast('🔒 Solo esa persona puede editar su perfil, desde su celular');
const pmarkerPid = () => { const f = $('[data-form="pmarker"]'); return f && f.dataset.id; };
['rename', 'pmarkerform'].forEach((k) => { const fn = ACT[k]; ACT[k] = (d) => (playerLocked(d.id) ? lockMsg() : fn(d)); });
{ const fn = ACT.delpmarker; ACT.delpmarker = (d) => (playerLocked(pmarkerPid()) ? (closeDialog(), lockMsg()) : fn(d)); }
{ const fn = FORMS.pmarker; FORMS.pmarker = (f) => (playerLocked(f.dataset.id) ? (closeDialog(), lockMsg()) : fn(f)); }
{ const fn = FORMS.rename; if (fn) FORMS.rename = (f) => (playerLocked(f.dataset.id) ? (closeDialog(), lockMsg()) : fn(f)); }
// Borrar un perfil ajeno: solo el dueño del grupo
{ const fn = ACT.delplayer; ACT.delplayer = (d) => (playerLocked(d.id) && !SY.owner ? lockMsg() : fn(d)); }
ACT.releaseplayer = (d) => {
  if (!SY.owner) return toast('Solo el dueño del grupo puede liberar perfiles');
  const p = findP(d.id); if (!p) return;
  confirmDlg('Liberar perfil', `El perfil de <b>${esc(p.name)}</b> deja de estar ligado a su celular. Sus partidas y su ranking se conservan. La próxima vez que lo elija como "yo" (o en cuanto su app sincronice) quedará ligado a su celular nuevo.`, 'Liberar', async () => {
    try { await rpc('release_player', { p_id: p.id }); owners()[p.id] = null; saveLocal(); render(); toast(`🔓 Perfil de ${p.name} liberado`); }
    catch (e) { toast(friendly(e)); }
  });
};

// Borrar todo también desconecta del grupo
const _wipe = ACT.wipe;
ACT.wipe = () => { _wipe(); const yes = dlgHandlers.yes; if (yes) dlgHandlers.yes = () => { yes(); SY = {}; saveSync(); }; };

/* ---------- Arranque ---------- */
document.addEventListener('DOMContentLoaded', () => {
  setInterval(liveLoop, 4000);
  setInterval(updateJoinClock, 500);
  if (inGroup()) setTimeout(() => syncNow(), 800);
  window.addEventListener('online', () => { syncNow(); liveLoop(); });
  // Con la app a la vista: revisa cambios cada 30 s (solo baja lo nuevo). En segundo plano o con la pantalla apagada, nada.
  // Durante una partida en vivo no hace falta: esa se actualiza aparte cada 4 s.
  const quiet = () => document.hidden || !inGroup() || S.current || S.joined || !navigator.onLine;
  setInterval(() => { if (!quiet() && Date.now() - (SY.lastSync || 0) >= 25000) syncNow(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!quiet() && Date.now() - (SY.lastSync || 0) > 30000) syncNow(); });
});
