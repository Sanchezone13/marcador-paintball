'use strict';
/* Mi perfil: marcadoras con plan de servicio (con ayuda de Claude), tanques (prueba hidrostática)
   y loadouts con checklist antes de jugar. Usa S, save, render, go, dialog, toast, esc… de app.js. */

const DAY = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const fday = (d) => new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
const addMonths = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10); };
const safeUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);
const int = (v) => { const n = Math.round(+v); return Number.isFinite(n) && n > 0 ? n : null; };

// Plan de servicio por defecto (mientras no haya uno del manual)
const DEFAULT_INTERVALS = () => [
  { key: 'clean', label: 'Limpieza y lubricación', days: 1, months: null, detail: 'Después de cada jornada de juego.' },
  { key: 'orings', label: 'Revisión / cambio de o-rings', days: null, months: 6, detail: 'Revisa desgaste y cambia los dañados.' },
  { key: 'major', label: 'Mantenimiento mayor', days: null, months: 12, detail: 'Desarmado completo, sellos y regulador.' },
];
const TANK_TYPES = { carbon: { name: 'HPA fibra de carbono', life: 15 }, alu: { name: 'HPA aluminio', life: null }, co2: { name: 'CO₂', life: null } };

/* ---------- Estado de servicios ---------- */
const markerName = (m) => m.nickname || `${m.brand} ${m.model}`.trim();
const mDays = (m) => (m.days || []).length;
function lastService(m, key) { return (m.services || []).filter((s) => s.key === key).sort((a, b) => (a.date < b.date ? 1 : -1))[0]; }
// 0 = al día, 1 = pronto, 2 = toca servicio
function intervalStatus(m, iv) {
  const last = lastService(m, iv.key);
  const baseDate = last ? last.date : m.created.slice(0, 10), baseDays = last ? last.daysAt : 0;
  let ratio = 0, due = [];
  if (iv.days) { const used = mDays(m) - baseDays; ratio = Math.max(ratio, used / iv.days); due.push(`${Math.max(0, iv.days - used)} jornada${iv.days - used === 1 ? '' : 's'}`); }
  if (iv.months) {
    const until = addMonths(baseDate, iv.months), left = Math.ceil((new Date(until + 'T12:00:00') - Date.now()) / DAY);
    ratio = Math.max(ratio, 1 - left / (iv.months * 30.4));
    due.push(left > 0 ? `${left} día${left === 1 ? '' : 's'}` : 'ya');
  }
  // Sin servicio registrado y sin jornadas: no alarmar por días-de-uso
  const st = ratio >= 1 ? 2 : ratio >= 0.8 ? 1 : 0;
  return { st, last, left: due.join(' o ') };
}
function markerStatus(m) { return Math.max(0, ...planOf(m).intervals.map((iv) => intervalStatus(m, iv).st)); }
const planOf = (m) => m.plan || { intervals: DEFAULT_INTERVALS(), by: 'default' };
function tankStatus(t) {
  if (!t.hydro) return { st: 0, txt: 'Sin fecha de prueba' };
  const next = addMonths(t.hydro.slice(0, 7) + '-15', 12 * (t.every || 5)), left = Math.ceil((new Date(next + 'T12:00:00') - Date.now()) / DAY);
  let st = left <= 0 ? 2 : left <= 90 ? 1 : 0, txt = left <= 0 ? `Prueba hidrostática vencida (${fday(next)})` : `Próxima prueba: ${fday(next)}`;
  if (t.made && TANK_TYPES[t.type] && TANK_TYPES[t.type].life) {
    const end = addMonths(t.made.slice(0, 7) + '-15', 12 * TANK_TYPES[t.type].life);
    if (end < next) { const l2 = Math.ceil((new Date(end + 'T12:00:00') - Date.now()) / DAY); if (l2 <= 0) { st = 2; txt = `Fin de vida útil (${fday(end)}): ya no se puede recargar`; } else if (l2 <= 180) { st = Math.max(st, 1); txt += ` · fin de vida útil ${fday(end)}`; } }
  }
  return { st, txt };
}
function dueCount() { return (S.markers || []).filter((m) => markerStatus(m) === 2).length + (S.tanks || []).filter((t) => tankStatus(t).st === 2).length; }
const pill = (st) => ['<span class="pill ok">Al día</span>', '<span class="pill soon">Pronto</span>', '<span class="pill due">Toca servicio</span>'][st];

// Al terminar una partida en la que jugué, suma la jornada a mi marcadora activa
function onMatchFinished(m) {
  const me = S.profile && S.profile.playerId, mk = S.markers.find((x) => x.id === (S.profile && S.profile.activeMarker));
  if (!me || !mk || !m.teams.some((t) => t.players.includes(me))) return;
  const d = new Date(m.date).toISOString().slice(0, 10);
  if (!mk.days.includes(d)) { mk.days.push(d); save(); }
}

/* ---------- Vista: Mi perfil ---------- */
function viewProfile() {
  const me = S.players.find((p) => p.id === S.profile.playerId);
  const st = me ? playerStats()[me.id] : null;
  const loads = S.loadouts.map((l) => {
    const done = l.items.filter((i) => i.checked).length;
    return `<li><button data-act="openloadout" data-id="${l.id}"><div class="mrow"><b>🎒 ${esc(l.name)}</b><small>${l.items.length} artículos</small></div><span class="pill ${done === l.items.length && l.items.length ? 'ok' : ''}">${done}/${l.items.length}</span></button></li>`;
  }).join('');
  return `
  <header class="top"><div><small>Mi perfil</small><h1>${me ? esc(me.name) : 'Mi equipo'}</h1></div>
    <button class="btn small" data-act="pickme">${me ? 'Cambiar' : '¿Quién eres?'}</button></header>
  ${me && typeof SY !== 'undefined' && SY.taken ? '<section class="lockbox"><p>🔒 Tu perfil está ligado a <b>otro celular</b> (por ejemplo, si te registraste en Safari antes de instalar la app). Pídele al dueño del grupo que lo libere: en segundos quedará ligado a este.</p></section>' : ''}
  ${me ? `<section class="stats">
      <div class="stat"><b>${st.pts}</b><small>Puntos</small></div><div class="stat"><b>${st.played}</b><small>Partidas</small></div>
      <div class="stat"><b>${st.played ? Math.round((st.wins / st.played) * 100) + '%' : '–'}</b><small>Victorias</small></div></section>
    <button class="btn ghost wide" data-act="openplayer" data-id="${me.id}">Ver mis estadísticas completas</button>`
    : '<p class="muted small">Elige cuál jugador del ranking eres para ver tus estadísticas y sumar jornadas a tu marcadora activa automáticamente.</p>'}

  <section><div class="row-between"><h2>Mis marcadoras</h2><button class="btn small" data-act="newmarker">+ Agregar</button></div>
    ${S.markers.length ? `<ul class="list">${S.markers.map((m) => `<li><button data-act="openmarker" data-id="${m.id}"><div class="mrow"><b>🔫 ${esc(markerName(m))}${S.profile.activeMarker === m.id ? ' <span class="pill">Activa</span>' : ''}</b>
      <small>${esc(m.nickname ? `${m.brand} ${m.model} · ` : '')}${GTYPES[m.type || 'woods']} ${GMODES[m.mode || 'semi']} · ${mDays(m)} jornada${mDays(m) === 1 ? '' : 's'}${m.plan && (m.plan.by === 'claude' || m.plan.by === 'preset') ? ' · plan del manual' : ''}</small></div>${pill(markerStatus(m))}</button></li>`).join('')}</ul>`
    : '<p class="muted small">Agrega tus marcadoras con marca y modelo. Claude busca el manual y arma el plan de servicio.</p>'}
  </section>

  <section><div class="row-between"><h2>Mis tanques</h2><button class="btn small" data-act="tankform">+ Agregar</button></div>
    ${S.tanks.length ? `<ul class="list">${S.tanks.map((t) => { const ts = tankStatus(t); return `<li><button data-act="tankform" data-id="${t.id}"><div class="mrow"><b>🫙 ${esc(t.name)}</b><small>${esc((TANK_TYPES[t.type] || {}).name || '')} · ${esc(ts.txt)}</small></div>${pill(ts.st)}</button></li>`; }).join('')}</ul>`
    : '<p class="muted small">Registra tus tanques para que la app te avise antes de que venza la prueba hidrostática.</p>'}
  </section>

  <section><div class="row-between"><h2>Loadouts</h2><button class="btn small" data-act="newloadout">+ Nuevo</button></div>
    ${loads ? `<ul class="list">${loads}</ul>` : '<p class="muted small">Arma tu loadout (marcadoras, mags, careta, tanque…) y úsalo como checklist antes de cada salida.</p>'}
  </section>`;
}

/* ---------- Vista: marcadora ---------- */
function viewMarker() {
  const m = S.markers.find((x) => x.id === viewArg);
  if (!m) return '<p class="empty">Marcadora no encontrada.</p>';
  const plan = planOf(m), cl = m.plan && (m.plan.by === 'claude' || m.plan.by === 'preset') ? m.plan : null;
  const preset = m.plan && m.plan.by === 'preset', canPreset = !preset && typeof presetFor === 'function' && presetFor(m.brand, m.model);
  const rule = (iv) => [iv.days ? `cada ${iv.days} jornada${iv.days === 1 ? '' : 's'}` : '', iv.months ? `cada ${iv.months} mes${iv.months === 1 ? '' : 'es'}` : ''].filter(Boolean).join(' o ') || 'sin intervalo';
  const services = [...(m.services || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  return `
  <button class="back" data-go="profile">‹ Mi perfil</button>
  <header class="top"><div><small>${m.nickname ? `${esc(m.brand)} ${esc(m.model)}` : 'Marcadora'}</small><h1>${esc(markerName(m))}</h1></div>
    <button class="btn small" data-act="editmarker" data-id="${m.id}">✏️ Editar</button></header>
  <section class="stats">
    <div class="stat"><b>${mDays(m)}</b><small>Jornadas</small></div>
    <div class="stat"><b>${services.length}</b><small>Servicios</small></div>
    <div class="stat">${pill(markerStatus(m))}<small>Estado</small></div>
  </section>
  <div class="actions"><button class="btn" data-act="addday" data-id="${m.id}">+1 jornada hoy</button>
    <button class="btn ${S.profile.activeMarker === m.id ? 'primary' : ''}" data-act="setactive" data-id="${m.id}">${S.profile.activeMarker === m.id ? '✔ Marcadora activa' : 'Usar como activa'}</button></div>
  <p class="muted small">La marcadora activa suma una jornada automáticamente el día que juegas una partida registrada en la app.</p>

  <section><div class="row-between"><h2>Plan de servicio</h2><button class="btn small" data-act="ivform" data-id="${m.id}">+ Intervalo</button></div>
    ${plan.intervals.map((iv, i) => { const s = intervalStatus(m, iv); return `<div class="svc">
      <div class="svc-h"><b>${esc(iv.label)}</b>${pill(s.st)}</div>
      <small class="muted">${esc(rule(iv))}${s.last ? ` · último: ${fday(s.last.date)}` : ' · sin registro'}${s.st < 2 && s.left ? ` · faltan ${esc(s.left)}` : ''}</small>
      ${iv.detail ? `<p class="small">${esc(iv.detail)}</p>` : ''}${preset && iv.fromManual !== undefined ? `<small class="muted">${iv.fromManual ? '📖 Del manual' : '💡 Práctica común'}</small>` : ''}
      <div class="svc-a"><button class="btn small primary" data-act="svcdone" data-id="${m.id}" data-i="${i}">✓ Hecho hoy</button><button class="btn small ghost" data-act="ivform" data-id="${m.id}" data-i="${i}">Editar</button></div></div>`; }).join('')}
  </section>

  ${canPreset ? `<section class="preset-box"><p>📦 Hay un <b>plan precargado</b> del manual oficial de la ${esc(m.brand)} ${esc(m.model)}.</p><button class="btn primary wide" data-act="usepreset" data-id="${m.id}">Usar plan precargado</button></section>` : ''}
  <section class="claude-box"><h2>${preset ? '📦 Plan precargado del manual' : '🤖 Manual y recomendaciones'}</h2>
    ${cl ? `${safeUrl(cl.manual && cl.manual.url) ? `<p>📄 <a href="${esc(cl.manual.url)}" target="_blank" rel="noopener">${esc(cl.manual.title || 'Manual')}</a></p>` : '<p class="muted small">No se encontró el manual en línea; el plan usa recomendaciones generales para este modelo.</p>'}
      ${cl.lubricant ? `<p class="small"><b>Lubricante:</b> ${esc(cl.lubricant)}</p>` : ''}
      ${cl.recommendations && cl.recommendations.length ? `<ul class="recs">${cl.recommendations.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${cl.notes ? `<p class="small muted">${esc(cl.notes)}</p>` : ''}
      ${cl.sources && cl.sources.length ? `<details><summary>Fuentes (${cl.sources.length})</summary><ul class="recs">${cl.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a></li>`).join('')}</ul></details>` : ''}
      ${preset ? `<p class="small muted">Revisado del manual oficial el ${fday(cl.updated)}. Los intervalos marcados "del manual" vienen de él; los demás son práctica común porque el manual no los da.</p>`
        : `<p class="small muted">Consultado el ${fday(cl.updated)} · confianza ${esc(cl.confidence || 'media')}. Verifica con el manual oficial ante cualquier duda.</p>`}
      ${claudeButtons(m, true)}`
    : `<p class="muted small">Claude busca en internet el manual de tu ${esc(m.brand)} ${esc(m.model)} y arma el plan de servicio y las recomendaciones.</p>
      ${claudeButtons(m, false)}`}
  </section>

  <section><div class="row-between"><h2>Historial de servicios</h2><button class="btn small" data-act="svcform" data-id="${m.id}">+ Registrar</button></div>
    ${services.length ? `<ul class="log">${services.map((s) => `<li><span>${fday(s.date)}</span><b>${esc(s.label)}</b>${s.cost ? ` · $${esc(s.cost)}` : ''}${s.notes ? `<br><small class="muted">${esc(s.notes)}</small>` : ''} <button class="linkbtn" data-act="delsvc" data-id="${m.id}" data-s="${s.id}" aria-label="Borrar servicio">✕</button></li>`).join('')}</ul>`
    : '<p class="muted small">Aún no hay servicios registrados.</p>'}
  </section>
  <button class="btn danger wide" data-act="delmarker" data-id="${m.id}">Eliminar marcadora</button>`;
}

function markerForm(m) {
  m = m || {};
  dialog(`<h3>${m.id ? 'Editar marcadora' : 'Nueva marcadora'}</h3>
  <form data-form="marker" data-id="${m.id || ''}" class="fgrid">
    ${brandModelFields(m.brand || '', m.model || '')}
    <label>Apodo (opcional)<input name="nickname" maxlength="30" value="${esc(m.nickname || '')}" autocomplete="off"></label>
    <div class="cfg"><label>Tipo<select name="type">${Object.entries(GTYPES).map(([k, n]) => `<option value="${k}" ${(m.type || 'woods') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Modo<select name="mode">${Object.entries(GMODES).map(([k, n]) => `<option value="${k}" ${(m.mode || 'semi') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <label>Número de serie (opcional)<input name="serial" maxlength="40" value="${esc(m.serial || '')}" autocomplete="off"></label>
    <label>Notas<input name="notes" maxlength="200" value="${esc(m.notes || '')}" autocomplete="off"></label>
    ${!m.id ? `<p class="small muted">📦 EMF100, TMC, TiPX y Mini GS traen su plan de servicio precargado. ${claudeKey() ? '🤖 Para otras, al guardar Claude buscará el manual y el plan.' : '🤖 Para otras, al guardar te ayudo a pedirle a Claude el manual y el plan.'}</p>` : ''}
    <div class="opts"><button class="btn primary">Guardar</button></div>
  </form>`);
}

/* ---------- Vista: loadout ---------- */
const LOADOUT_TEMPLATE = [
  ['Marcadora', 1], ['Cargadores / mags', 4], ['Careta', 1], ['Tanque de aire (lleno)', 1], ['Loader / hopper', 1], ['Pintura', 1],
  ['Pilas de repuesto', 2], ['Chaleco / pod pack', 1], ['Pods / tubos', 4], ['Guantes', 1], ['Protector de cuello', 1],
  ['Squeegee / kit de limpieza', 1], ['Lubricante', 1], ['O-rings de repuesto', 1], ['Agua', 1], ['Ropa de cambio', 1],
];
let editLoadout = false;
function viewLoadout() {
  const l = S.loadouts.find((x) => x.id === viewArg);
  if (!l) return '<p class="empty">Loadout no encontrado.</p>';
  const done = l.items.filter((i) => i.checked).length, all = l.items.length && done === l.items.length;
  const quick = [...S.markers.map((m) => '🔫 ' + markerName(m)), ...S.tanks.map((t) => '🫙 ' + t.name)].filter((n) => !l.items.some((i) => i.name === n.slice(3)));
  return `
  <button class="back" data-go="profile">‹ Mi perfil</button>
  <header class="top"><div><small>Loadout · checklist</small><h1>${esc(l.name)}</h1></div>
    <button class="btn small ${editLoadout ? 'primary' : ''}" data-act="editloadout">${editLoadout ? '✔ Listo' : '✏️ Editar'}</button></header>
  <div class="bar"><i style="width:${l.items.length ? (done / l.items.length) * 100 : 0}%"></i></div>
  <p class="${all ? 'ready' : 'muted small'}">${all ? '✅ Todo listo para jugar' : `${done} de ${l.items.length} revisados`}</p>
  ${editLoadout ? `
    <ul class="edit-items">${l.items.map((it) => `<li><input data-itemname="${it.id}" value="${esc(it.name)}" maxlength="50" aria-label="Artículo"><input type="number" min="1" max="99" data-itemqty="${it.id}" value="${it.qty}" aria-label="Cantidad"><button class="icon" data-act="delitem" data-id="${it.id}" aria-label="Quitar">✕</button></li>`).join('')}</ul>
    <form class="add" data-form="additem"><input name="itemname" placeholder="Agregar artículo" maxlength="50" autocomplete="off"><input name="qty" type="number" min="1" max="99" value="1" style="width:70px" aria-label="Cantidad"><button class="btn">+</button></form>
    ${quick.length ? `<p class="small muted">Agregar de tu equipo:</p><div class="chips">${quick.map((n) => `<button class="btn small" data-act="quickitem" data-n="${esc(n.slice(3))}">${esc(n)}</button>`).join('')}</div>` : ''}
    <div class="actions" style="margin-top:14px"><button class="btn" data-act="renameloadout">Renombrar</button><button class="btn danger" data-act="delloadout">Eliminar loadout</button></div>`
  : `<ul class="checklist">${l.items.map((it) => `<li><button class="${it.checked ? 'on' : ''}" data-act="checkitem" data-id="${it.id}" aria-pressed="${!!it.checked}"><span class="box">${it.checked ? '✓' : ''}</span><b>${esc(it.name)}</b>${it.qty > 1 ? `<small>×${it.qty}</small>` : ''}</button></li>`).join('')}</ul>
    ${l.items.length ? '' : '<p class="muted small">Toca Editar para agregar artículos.</p>'}
    <button class="btn ghost wide" data-act="resetchecklist">↺ Reiniciar checklist</button>`}`;
}

/* ---------- Claude: buscar manual y plan de servicio ---------- */
const CLAUDE_KEY = KEY + '-claude-key';
const claudeKey = () => localStorage.getItem(CLAUDE_KEY) || '';
let claudeAbort = null;

function claudeSettingsHtml() {
  const k = claudeKey();
  return `<section><h2>🤖 Conexión con Claude</h2>
    <p class="help">Claude busca el manual de tus marcadoras y arma su plan de servicio. Hay dos formas de usarlo; puedes tener las dos.</p>
    <details class="howto" ${k ? '' : 'open'}><summary>📋 Forma 1 · Con tu plan de Claude (Pro o Max), sin costo extra</summary>
      <ol class="steps">
        <li>Entra a <b>Perfil</b>, abre una marcadora y toca <b>📋 Preguntarle a Claude</b>.</li>
        <li>Toca <b>Copiar pregunta</b>: la app copia una pregunta lista con la marca, el modelo y el formato de respuesta.</li>
        <li>Toca <b>Abrir Claude</b> (se abre la app de Claude o claude.ai) e inicia sesión con tu cuenta.</li>
        <li>Pega la pregunta en un chat nuevo (mantén presionado → <b>Pegar</b>) y envíala. Si Claude no busca en internet, activa <b>Búsqueda web</b> en el menú de herramientas del chat y vuelve a enviarla.</li>
        <li>Cuando termine, copia su respuesta completa con el botón <b>Copiar</b> que aparece debajo del mensaje.</li>
        <li>Regresa a esta app, toca <b>Pegar respuesta</b> (o pégala en el cuadro) y luego <b>Leer respuesta</b>.</li>
        <li>Revisa el plan que propone y toca <b>Usar este plan</b>.</li>
      </ol>
    </details>
    <details class="howto" ${k ? 'open' : ''}><summary>⚡ Forma 2 · Automática con llave de API (prepago aparte)</summary>
      <ol class="steps">
        <li>Entra a <b>console.anthropic.com</b> (puede llevarte a platform.claude.com) y crea tu cuenta o inicia sesión. Es una cuenta aparte de tu plan de Claude.</li>
        <li>En <b>Billing</b>, agrega saldo con tarjeta (es prepago; con 5 dólares alcanza para muchas búsquedas).</li>
        <li>Recomendado: en <b>Limits</b>, pon un límite de gasto mensual bajo.</li>
        <li>En <b>API Keys</b> toca <b>Create Key</b>, ponle un nombre (p. ej. "Peras App") y <b>cópiala en ese momento</b>: solo se muestra una vez. Empieza con <code>sk-ant-</code>.</li>
        <li>Pégala abajo y toca <b>Guardar</b>. La app comprueba que funcione (eso no cuesta).</li>
        <li>Listo: al agregar una marcadora, Claude busca su manual solo. En las que ya tengas, toca <b>⚡ Búsqueda automática</b>.</li>
      </ol>
      <p class="help small">Cada búsqueda cuesta unos centavos de dólar; en la consola, en <b>Usage</b>, ves lo que llevas. La llave se guarda solo en este dispositivo y no va en los respaldos. No la compartas: si alguien la ve, bórrala en la consola y crea otra.</p>
      ${k ? `<p class="small">Llave guardada: <code>${esc(k.slice(0, 10))}…${esc(k.slice(-4))}</code></p>
        <div class="actions"><button class="btn" data-act="testkey">Probar conexión</button><button class="btn danger" data-act="delkey">Quitar llave</button></div>`
      : `<form class="add" data-form="apikey"><input name="key" type="password" placeholder="sk-ant-…" autocomplete="off" spellcheck="false" aria-label="Llave de API"><button class="btn">Guardar</button></form>`}
    </details>
  </section>`;
}
function claudeButtons(m, again) {
  const k = claudeKey();
  return k
    ? `<button class="btn ${again ? '' : 'primary'} wide" data-act="autosearch" data-id="${m.id}">⚡ ${again ? 'Buscar de nuevo (automática)' : 'Búsqueda automática'}</button>
       <button class="btn ghost wide" data-act="manualclaude" data-id="${m.id}">📋 Preguntarle a Claude (copiar y pegar)</button>`
    : `<button class="btn ${again ? '' : 'primary'} wide" data-act="manualclaude" data-id="${m.id}">📋 ${again ? 'Preguntarle de nuevo a Claude' : 'Preguntarle a Claude'}</button>
       <p class="small muted" style="margin-top:8px">¿Lo quieres automático? Configúralo en <button class="linkbtn inline" data-go="more">Más → Conexión con Claude</button>.</p>`;
}
const API_HEADERS = (k) => ({
  'content-type': 'application/json',
  'x-api-key': k,
  'anthropic-version': '2026-10-21',
  // La app corre en el navegador del dueño de la llave (no en un servidor)
  'anthropic-dangerous-direct-browser-access': 'true',
});
function apiError(status, body) {
  const msg = (body && body.error && body.error.message) || '';
  if (status === 401) return 'La llave de Claude no es válida. Revísala en Más.';
  if (status === 403) return 'La llave no tiene permiso para esta función.';
  if (status === 429) return 'Claude está ocupado o se alcanzó el límite. Intenta en un minuto.';
  if (status === 529 || status >= 500) return 'Claude no está disponible en este momento. Intenta más tarde.';
  if (status === 400 && /credit|billing|balance/i.test(msg)) return 'Tu cuenta de la API no tiene saldo. Agrega créditos en console.anthropic.com.';
  return `Error de Claude (${status})${msg ? ': ' + msg : ''}`;
}

async function testKey() {
  try {
    const r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: API_HEADERS(claudeKey()) });
    if (r.ok) toast('✅ Conexión con Claude correcta');
    else toast(apiError(r.status, await r.json().catch(() => null)));
  } catch (e) { toast('Sin conexión a internet'); }
}

const SYSTEM_PROMPT = `Eres un técnico experto en marcadoras de paintball. Tu trabajo: encontrar el manual oficial de la marcadora que te indiquen y extraer su programa de mantenimiento.

Cómo trabajar:
- Busca primero el manual o la guía de mantenimiento en el sitio del fabricante; luego en tiendas o foros técnicos reconocidos.
- Usa los intervalos del manual cuando los dé. Si el manual no da un intervalo para algo, usa la práctica común para ese tipo de marcadora (mecánica, electrónica, spool, poppet, magfed, etc.) y márcalo con "from_manual": false.
- Si no existe ese modelo o no estás seguro de cuál es, dilo en "notes" y baja "confidence".
- Escribe todo en español, breve y práctico, para un jugador (no para un técnico de taller).

Responde SOLO con un objeto JSON, sin texto antes ni después, con esta forma:
{
  "found_model": "marca y modelo exactos encontrados",
  "manual": {"title": "título del documento", "url": "https://..."} o null,
  "intervals": [
    {"key": "clean" | "orings" | "major" | "bolt" | "regulator" | "detents" | "battery" | "other",
     "label": "nombre corto del servicio",
     "every_days": número de jornadas de juego o null,
     "every_months": número de meses o null,
     "detail": "qué hacer, en una o dos frases",
     "from_manual": true o false}
  ],
  "lubricant": "lubricante o grasa recomendada por el fabricante, o null",
  "recommendations": ["consejos clave de cuidado, máximo 6"],
  "notes": "advertencias o aclaraciones, o null",
  "confidence": "alta" | "media" | "baja"
}
Incluye al menos la limpieza/lubricación (clean), los o-rings (orings) y el mantenimiento mayor (major). Usa "jornadas" = días de juego.`;

function askClaude(m) {
  if (claudeKey()) return autoSearch(m);
  dialog(`<h3>🤖 ¿Buscamos el manual?</h3><p>Claude puede buscar el manual de la <b>${esc(m.brand)} ${esc(m.model)}</b> y proponerte el plan de servicio.</p>
    <div class="opts"><button class="btn primary" data-dlg="man">📋 Preguntarle a Claude (con tu plan, sin costo extra)</button>
    <button class="btn" data-dlg="cfg">⚡ Configurar la búsqueda automática</button><button class="btn ghost" data-dlg="no">Ahora no</button></div>`,
  { man: () => manualFlow(m), cfg: () => go('more') });
}

// Forma 1: copiar la pregunta, preguntarle en la app de Claude y pegar la respuesta
function manualPrompt(m) {
  return SYSTEM_PROMPT.replace('Responde SOLO con un objeto JSON', 'Busca en internet. Al final responde SOLO con un objeto JSON dentro de un bloque ```json')
    .replace('"confidence": "alta" | "media" | "baja"', '"confidence": "alta" | "media" | "baja",\n  "sources": [{"title": "página consultada", "url": "https://..."}]')
    + `

Marcadora de paintball: marca "${m.brand}", modelo "${m.model}". Encuentra su manual y su programa de mantenimiento.`;
}
function manualFlow(m) {
  dialog(`<h3>📋 Preguntarle a Claude</h3>
    <ol class="steps">
      <li><b>Copia la pregunta</b> (ya incluye la marca y el modelo).<br><button type="button" class="btn small primary" data-act="copyprompt" data-id="${m.id}">📋 Copiar pregunta</button></li>
      <li><b>Abre Claude</b> e inicia sesión con tu cuenta.<br><a class="btn small" href="https://claude.ai/new" target="_blank" rel="noopener">Abrir Claude ↗</a></li>
      <li>Pega la pregunta en un chat nuevo y envíala. Si no busca en internet, activa <b>Búsqueda web</b> en las herramientas del chat.</li>
      <li>Cuando termine, toca <b>Copiar</b> debajo de su respuesta y regresa aquí.</li>
      <li><b>Pega la respuesta</b> y toca <b>Leer respuesta</b>.</li>
    </ol>
    <form data-form="claudepaste" data-id="${m.id}" class="fgrid">
      <textarea name="answer" rows="5" placeholder="Pega aquí la respuesta de Claude" aria-label="Respuesta de Claude"></textarea>
      <div class="opts"><button type="button" class="btn" data-act="pasteclip">📥 Pegar respuesta</button><button class="btn primary">Leer respuesta</button><button type="button" class="btn ghost" data-act="closedlg">Cerrar</button></div>
    </form>`);
}

async function autoSearch(m) {
  const key = claudeKey();
  claudeAbort = new AbortController();
  dialog(`<h3>🔎 Buscando el manual…</h3><p>Claude está buscando en internet el manual de la <b>${esc(m.brand)} ${esc(m.model)}</b> y armando el plan de servicio. Puede tardar 1 o 2 minutos.</p>
    <div class="spinner" aria-hidden="true"></div><div class="opts"><button class="btn ghost" data-dlg="cancel">Cancelar</button></div>`,
  { cancel: () => claudeAbort && claudeAbort.abort() });
  $('#overlay').removeEventListener('click', closeDialog);

  const tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }];
  const messages = [{ role: 'user', content: `Marcadora de paintball: marca "${m.brand}", modelo "${m.model}". Encuentra su manual y su programa de mantenimiento.` }];
  let res, container = null;
  try {
    for (let i = 0; i < 6; i++) {
      const body = {
        model: 'claude-opus-5-5', max_tokens: 16000, system: SYSTEM_PROMPT, tools, messages,
        output_config: { effort: 'medium' },
        fallbacks: 'default', // si el modelo declina por precaución, la API reintenta con otro modelo
      };
      if (container) body.container = container;
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: claudeAbort.signal,
        headers: { ...API_HEADERS(key), 'anthropic-beta': 'server-side-fallback-2026-07-01' },
        body: JSON.stringify(body),
      });
      res = await r.json().catch(() => null);
      if (!r.ok) throw new Error(apiError(r.status, res));
      if (res.container && res.container.id) container = res.container.id;
      if (res.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: res.content }); // la búsqueda sigue en el servidor
    }
    if (res.stop_reason === 'pause_turn') throw new Error('La búsqueda tardó demasiado. Intenta de nuevo.');
    if (res.stop_reason === 'refusal') throw new Error('Claude no pudo responder a esta consulta.');
    const plan = parsePlan(res);
    $('#overlay').addEventListener('click', closeDialog);
    showPlan(m, plan);
  } catch (e) {
    $('#overlay').addEventListener('click', closeDialog);
    if (e.name === 'AbortError') { toast('Búsqueda cancelada'); return; }
    dialog(`<h3>No se pudo completar</h3><p>${esc(e.message === 'Failed to fetch' ? 'Sin conexión a internet o la llave fue rechazada.' : e.message)}</p><div class="opts"><button class="btn" data-dlg="retry">Reintentar</button><button class="btn ghost" data-dlg="no">Cerrar</button></div>`, { retry: () => autoSearch(m) });
  } finally { claudeAbort = null; }
}

// Convierte la respuesta de Claude en un plan validado (los datos de la API nunca se insertan como HTML)
function parsePlan(res) {
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const cites = [];
  res.content.forEach((b) => (b.citations || []).forEach((c) => cites.push(c)));
  return parsePlanText(text, cites);
}
function parsePlanText(text, cites) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let d;
  try { d = JSON.parse(raw); } catch (e) { throw new Error('No encontré el plan en la respuesta. Asegúrate de copiar la respuesta completa de Claude (con el bloque de código).'); }
  if (!d || typeof d !== 'object') throw new Error('No encontré el plan en la respuesta.');
  const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
  const intervals = (Array.isArray(d.intervals) ? d.intervals : []).slice(0, 10).map((iv, i) => ({
    key: str(iv.key, 20) || 'other' + i,
    label: str(iv.label, 60) || 'Servicio',
    days: int(iv.every_days), months: int(iv.every_months),
    detail: str(iv.detail, 300) || '',
    fromManual: iv.from_manual === true,
  })).filter((iv) => iv.days || iv.months);
  // Evita claves repetidas
  const seen = {}; intervals.forEach((iv) => { if (seen[iv.key]) iv.key += '_' + Object.keys(seen).length; seen[iv.key] = 1; });
  if (!intervals.length) throw new Error('Claude no encontró intervalos de servicio para este modelo.');
  // Fuentes: citas de la búsqueda web
  const sources = [], urls = new Set();
  [...(cites || []), ...(Array.isArray(d.sources) ? d.sources : [])].forEach((c) => {
    const u = c && safeUrl(c.url); if (u && !urls.has(u) && sources.length < 8) { urls.add(u); sources.push({ url: u, title: str(c.title, 120) }); }
  });
  const manualUrl = d.manual && safeUrl(d.manual.url);
  return {
    by: 'claude', updated: today(),
    foundModel: str(d.found_model, 80),
    manual: manualUrl ? { url: manualUrl, title: str(d.manual.title, 120) } : null,
    intervals,
    lubricant: str(d.lubricant, 120),
    recommendations: (Array.isArray(d.recommendations) ? d.recommendations : []).map((r) => str(r, 300)).filter(Boolean).slice(0, 6),
    notes: str(d.notes, 400),
    confidence: ['alta', 'media', 'baja'].includes(d.confidence) ? d.confidence : 'media',
    sources,
  };
}
function showPlan(m, p) {
  const rule = (iv) => [iv.days ? `cada ${iv.days} jornada${iv.days === 1 ? '' : 's'}` : '', iv.months ? `cada ${iv.months} mes${iv.months === 1 ? '' : 'es'}` : ''].filter(Boolean).join(' o ');
  dialog(`<h3>📄 Plan para ${esc(p.foundModel || `${m.brand} ${m.model}`)}</h3>
    <p>${p.manual ? `Manual encontrado: <a href="${esc(p.manual.url)}" target="_blank" rel="noopener">${esc(p.manual.title || 'ver manual')}</a>` : 'No se encontró el manual en línea; son recomendaciones generales.'} · Confianza ${esc(p.confidence)}.</p>
    <ul class="recs">${p.intervals.map((iv) => `<li><b>${esc(iv.label)}</b>: ${esc(rule(iv))}${iv.fromManual ? ' <small class="muted">(manual)</small>' : ' <small class="muted">(general)</small>'}</li>`).join('')}</ul>
    ${p.notes ? `<p class="small">${esc(p.notes)}</p>` : ''}
    <div class="opts"><button class="btn primary" data-dlg="ok">Usar este plan</button><button class="btn ghost" data-dlg="no">Descartar</button></div>`,
  { ok: () => { m.plan = p; save(); render(); toast('Plan de servicio actualizado'); } });
}

/* ---------- Acciones ---------- */
const findM = (id) => S.markers.find((x) => x.id === id);
const curL = () => S.loadouts.find((x) => x.id === viewArg);

Object.assign(ACT, {
  usepreset: (d) => {
    const m = findM(d.id), p = m && presetFor(m.brand, m.model); if (!p) return;
    const apply = () => { m.plan = p; save(); render(); toast('📦 Plan precargado aplicado'); };
    // Si ya tenía un plan propio o de Claude, confirma antes de reemplazarlo (el historial de servicios se conserva)
    if (m.plan && (m.plan.by === 'manual' || m.plan.by === 'claude')) return confirmDlg('Usar plan precargado', 'Reemplaza el plan actual por el del manual oficial. Tu historial de servicios se conserva.', 'Reemplazar', apply);
    apply();
  },
  pmarkerform: (d) => {
    const p = findP(d.id), mk = (p.markers || []).find((x) => x.id === d.m) || { type: 'woods', mode: 'semi' };
    dialog(`<h3>${mk.id ? 'Editar marcadora' : 'Marcadora de ' + esc(p.name)}</h3><form data-form="pmarker" data-id="${p.id}" data-m="${mk.id || ''}" class="fgrid">
      ${(() => { const sp = splitMarkerName(mk.name); return brandModelFields(sp.brand, sp.model); })()}
      <div class="cfg"><label>Tipo<select name="type">${Object.entries(GTYPES).map(([k, n]) => `<option value="${k}" ${mk.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Modo<select name="mode">${Object.entries(GMODES).map(([k, n]) => `<option value="${k}" ${mk.mode === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="opts"><button class="btn primary">Guardar</button>${mk.id ? '<button type="button" class="btn danger" data-act="delpmarker">Quitar marcadora</button>' : ''}</div></form>`);
  },
  delpmarker: () => {
    const f = $('[data-form="pmarker"]'), p = findP(f.dataset.id);
    p.markers = p.markers.filter((x) => x.id !== f.dataset.m); save(); closeDialog(); render();
  },
  pickme: () => {
    if (!S.players.length) { obStep = 1; return go('welcome'); }
    const h = { none: () => { S.profile.playerId = null; save(); render(); } };
    const locked = (p) => typeof playerLocked === 'function' && playerLocked(p.id) && S.profile.playerId !== p.id;
    S.players.forEach((p, i) => { h['p' + i] = () => { S.profile.playerId = p.id; mergeMyMarkers(); save(); render(); if (typeof inGroup === 'function' && inGroup()) syncNow(); }; });
    dialog(`<h3>¿Cuál jugador eres?</h3><div class="opts">${S.players.map((p, i) => locked(p) ? `<button class="btn" disabled>🔒 ${esc(p.name)}</button>` : `<button class="btn ${S.profile.playerId === p.id ? 'sel' : ''}" data-dlg="p${i}">${esc(p.name)}</button>`).join('')}<button class="btn ghost" data-dlg="none">Ninguno</button></div>
      ${S.players.some(locked) ? '<p class="muted small">🔒 = ligado al celular de esa persona. Si eres tú, pídele al dueño del grupo que lo libere.</p>' : ''}`, h);
  },
  newmarker: () => markerForm(),
  editmarker: (d) => markerForm(findM(d.id)),
  openmarker: (d) => go('marker', d.id),
  delmarker: (d) => confirmDlg('Eliminar marcadora', `Se borra ${esc(markerName(findM(d.id)))} con su historial de servicios.`, 'Eliminar', () => {
    S.markers = S.markers.filter((x) => x.id !== d.id); if (S.profile.activeMarker === d.id) S.profile.activeMarker = null; save(); go('profile');
  }, true),
  setactive: (d) => { S.profile.activeMarker = S.profile.activeMarker === d.id ? null : d.id; save(); render(); },
  addday: (d) => {
    const m = findM(d.id), t = today();
    let tag = t, n = 1; while (m.days.includes(tag)) tag = `${t}#${++n}`;
    m.days.push(tag); save(); render(); toast('+1 jornada');
  },
  svcdone: (d) => {
    const m = findM(d.id), iv = planOf(m).intervals[+d.i];
    m.services.push({ id: uid(), key: iv.key, label: iv.label, date: today(), daysAt: mDays(m), notes: '', cost: '' });
    save(); render(); toast(`✓ ${iv.label} registrado`);
  },
  svcform: (d) => {
    const m = findM(d.id), ivs = planOf(m).intervals;
    dialog(`<h3>Registrar servicio</h3><form data-form="service" data-id="${m.id}" class="fgrid">
      <label>Servicio<select name="key">${ivs.map((iv) => `<option value="${esc(iv.key)}">${esc(iv.label)}</option>`).join('')}<option value="other">Otro</option></select></label>
      <label>Si es otro, ¿cuál?<input name="other" maxlength="60" autocomplete="off"></label>
      <label>Fecha<input name="date" type="date" value="${today()}" max="${today()}" required></label>
      <label>Notas<input name="notes" maxlength="200" placeholder="Piezas cambiadas, taller…" autocomplete="off"></label>
      <label>Costo (opcional)<input name="cost" inputmode="decimal" maxlength="12" autocomplete="off"></label>
      <div class="opts"><button class="btn primary">Guardar</button></div></form>`);
  },
  delsvc: (d) => { const m = findM(d.id); m.services = m.services.filter((s) => s.id !== d.s); save(); render(); },
  ivform: (d) => {
    const m = findM(d.id), iv = d.i !== undefined ? planOf(m).intervals[+d.i] : {};
    dialog(`<h3>${iv.key ? 'Editar intervalo' : 'Nuevo intervalo'}</h3><form data-form="interval" data-id="${m.id}" data-i="${d.i ?? ''}" class="fgrid">
      <label>Servicio<input name="label" required maxlength="60" value="${esc(iv.label || '')}" autocomplete="off"></label>
      <div class="cfg"><label>Cada N jornadas<input name="days" type="number" min="1" max="500" value="${iv.days || ''}"></label><label>Cada N meses<input name="months" type="number" min="1" max="120" value="${iv.months || ''}"></label></div>
      <label>Qué hacer<input name="detail" maxlength="300" value="${esc(iv.detail || '')}" autocomplete="off"></label>
      <p class="small muted">Llena jornadas, meses o ambos: avisa con lo que llegue primero.</p>
      <div class="opts"><button class="btn primary">Guardar</button>${iv.key ? '<button type="button" class="btn danger" data-act="delinterval">Quitar intervalo</button>' : ''}</div></form>`);
  },
  delinterval: () => {
    const f = $('[data-form="interval"]'), m = findM(f.dataset.id), p = ensurePlan(m);
    p.intervals.splice(+f.dataset.i, 1); save(); closeDialog(); render();
  },
  askclaude: (d) => askClaude(findM(d.id)),
  autosearch: (d) => autoSearch(findM(d.id)),
  manualclaude: (d) => manualFlow(findM(d.id)),
  closedlg: () => closeDialog(),
  copyprompt: async (d) => {
    const txt = manualPrompt(findM(d.id));
    try { await navigator.clipboard.writeText(txt); toast('✓ Pregunta copiada: ahora abre Claude'); }
    catch (e) {
      // Sin permiso de portapapeles: se muestra para copiarla a mano
      const ta = document.createElement('textarea'); ta.value = txt; ta.rows = 6; ta.readOnly = true; ta.className = 'copybox';
      const btn = document.querySelector('[data-act="copyprompt"]'); btn.after(ta); ta.focus(); ta.select();
      toast('Mantén presionado el texto y elige Copiar');
    }
  },
  pasteclip: async () => {
    const ta = $('[data-form="claudepaste"] textarea');
    try { const t = await navigator.clipboard.readText(); if (t) { ta.value = t; toast('Respuesta pegada'); } else toast('El portapapeles está vacío'); }
    catch (e) { ta.focus(); toast('Mantén presionado el cuadro y elige Pegar'); }
  },
  testkey: testKey,
  delkey: () => confirmDlg('Quitar llave', 'La app dejará de poder consultar a Claude en este dispositivo.', 'Quitar', () => { localStorage.removeItem(CLAUDE_KEY); render(); }, true),
  tankform: (d) => {
    const t = S.tanks.find((x) => x.id === d.id) || { type: 'carbon', every: 5 };
    dialog(`<h3>${t.id ? 'Editar tanque' : 'Nuevo tanque'}</h3><form data-form="tank" data-id="${t.id || ''}" class="fgrid">
      <label>Nombre<input name="name" required maxlength="40" value="${esc(t.name || '')}" placeholder="p. ej. Ninja 68/4500" autocomplete="off"></label>
      <label>Tipo<select name="type">${Object.entries(TANK_TYPES).map(([k, v]) => `<option value="${k}" ${t.type === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <div class="cfg"><label>Última prueba hidrostática<input name="hydro" type="month" value="${esc(t.hydro || '')}"></label><label>Cada (años)<input name="every" type="number" min="1" max="10" value="${t.every || 5}"></label></div>
      <label>Fecha de fabricación (fibra de carbono: vida útil de 15 años)<input name="made" type="month" value="${esc(t.made || '')}"></label>
      <p class="small muted">La fecha viene grabada en la etiqueta o en el cuello del tanque. Revisa la norma de tu país.</p>
      <div class="opts"><button class="btn primary">Guardar</button>${t.id ? `<button type="button" class="btn danger" data-act="deltank" data-id="${t.id}">Eliminar tanque</button>` : ''}</div></form>`);
  },
  deltank: (d) => { S.tanks = S.tanks.filter((x) => x.id !== d.id); save(); closeDialog(); render(); },
  newloadout: () => dialog(`<h3>Nuevo loadout</h3><form data-form="newloadout" class="fgrid">
      <label>Nombre<input name="name" required maxlength="30" placeholder="p. ej. Milsim, Práctica" autocomplete="off"></label>
      <label class="setting"><span>Empezar con la lista base (careta, tanque, mags, loader…)</span><input name="tpl" type="checkbox" checked style="width:auto"></label>
      <div class="opts"><button class="btn primary">Crear</button></div></form>`),
  openloadout: (d) => { editLoadout = false; go('loadout', d.id); },
  editloadout: () => { editLoadout = !editLoadout; render(); },
  checkitem: (d) => { const it = curL().items.find((i) => i.id === d.id); it.checked = !it.checked; save(); render(); if (curL().items.every((i) => i.checked)) { tone(784, 0.15); tone(1047, 0.25, 'square', 0.2, 0.15); vib([80, 40, 80]); } },
  resetchecklist: () => { curL().items.forEach((i) => { i.checked = false; }); save(); render(); toast('Checklist reiniciado'); },
  delitem: (d) => { const l = curL(); l.items = l.items.filter((i) => i.id !== d.id); save(); render(); },
  quickitem: (d) => { curL().items.push({ id: uid(), name: d.n, qty: 1, checked: false }); save(); render(); },
  renameloadout: () => { const l = curL(); dialog(`<h3>Renombrar loadout</h3><form data-form="renameloadout" class="fgrid"><input name="name" required maxlength="30" value="${esc(l.name)}" autocomplete="off"><div class="opts"><button class="btn primary">Guardar</button></div></form>`); },
  delloadout: () => confirmDlg('Eliminar loadout', `Se borra "${esc(curL().name)}".`, 'Eliminar', () => { S.loadouts = S.loadouts.filter((x) => x.id !== viewArg); save(); go('profile'); }, true),
});

// Mi jugador y Mi perfil comparten una sola lista de marcadoras (S.markers)
function mergeMyMarkers() {
  const me = S.profile && S.profile.playerId && S.players.find((p) => p.id === S.profile.playerId);
  if (!me || !(me.markers || []).length) return 0;
  const n = me.markers.length;
  me.markers.forEach((pm) => {
    if (S.markers.some((m) => m.id === pm.id)) return;
    S.markers.push({ id: pm.id, brand: pm.name, model: '', nickname: '', serial: '', notes: '', type: pm.type || 'woods', mode: pm.mode || 'semi',
      created: new Date().toISOString(), days: [], services: [], plan: null });
  });
  me.markers = [];
  if (!S.profile.activeMarker && S.markers.length) S.profile.activeMarker = S.markers[0].id;
  save();
  return n;
}
document.addEventListener('DOMContentLoaded', () => { if (mergeMyMarkers()) render(); });

/* ---------- Bienvenida (primera vez): grupo → ¿quién eres? → marcadoras ----------
   Primero el grupo: así cada quien se elige de la lista del equipo en vez de escribir su nombre (y no se duplica). */
let obStep = 1;
const obInGroup = () => typeof inGroup === 'function' && inGroup();
function startOnboarding() {
  const me = S.profile.playerId && S.players.some((p) => p.id === S.profile.playerId);
  obStep = me ? 3 : obInGroup() ? 2 : 1; go('welcome');
}
function finishOnboarding(msg) { S.onboarded = true; save(); go('play'); toast(msg || '¡Listo! Ya puedes armar la partida'); }
function viewWelcome() {
  const dots = `<div class="obdots">${[1, 2, 3].map((n) => `<i class="${n <= obStep ? 'on' : ''}"></i>`).join('')}</div>`;
  if (obStep === 1) {
    return `${dots}<header class="top"><div><small>Paso 1 de 3</small><h1>☁️ Conéctate con tu equipo</h1></div></header>
    <p class="help">Si tu equipo ya usa la app, pídele el <b>código del grupo</b> a quien lo creó. Así te eliges de la lista del equipo y ves el ranking compartido.</p>
    <section><form class="add" data-form="groupjoin"><input name="code" placeholder="Código del grupo" autocomplete="off" autocapitalize="off" maxlength="40" required><button class="btn primary">Unirme</button></form></section>
    <p class="muted small">Sin internet o sin código no pasa nada: la app funciona igual y te conectas después en <b>Más → Grupo en línea</b>.</p>
    <button class="btn ghost wide" data-act="obnogroup">No tengo código</button>`;
  }
  if (obStep === 2) {
    const g = obInGroup(), list = [...S.players].sort((a, b) => a.name.localeCompare(b.name));
    const locked = (p) => typeof playerLocked === 'function' && playerLocked(p.id);
    return `${dots}<header class="top"><div><small>Paso 2 de 3${g ? ` · ${esc(SY.group.name)}` : ''}</small><h1>👤 ¿Quién eres?</h1></div></header>
    <p class="help">Tu perfil es tu jugador: con él se guardan tus estadísticas, tu ranking y tus marcadoras.${g ? ' Si ya jugaste con el equipo, búscate en la lista.' : ''}</p>
    ${list.length ? `<section><h2>${g ? 'Jugadores del equipo' : '¿Ya estás en la lista?'}</h2><div class="opts">${list.map((p) => locked(p)
      ? `<button class="btn" disabled title="Ya está ligado a otro celular">🔒 ${esc(p.name)}</button>`
      : `<button class="btn" data-act="obpick" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>
      ${list.some(locked) ? '<p class="muted small">🔒 = ya está ligado al celular de esa persona. Si eres tú (por ejemplo, te registraste en Safari antes de instalar la app), pídele al dueño del grupo que lo libere.</p>' : ''}</section>` : ''}
    <section><h2>${list.length ? 'No estoy en la lista' : 'Crea tu perfil'}</h2><form class="add" data-form="obname"><input name="name" placeholder="Tu nombre o alias" maxlength="24" autocomplete="off" required><button class="btn primary">Crear</button></form></section>
    ${g ? '' : '<button class="btn ghost wide" data-act="obskip">Ahora no</button>'}`;
  }
  const me = S.players.find((p) => p.id === S.profile.playerId);
  return `${dots}<header class="top"><div><small>Paso 3 de 3 · ${esc(me ? me.name : '')}</small><h1>🔫 Tus marcadoras</h1></div></header>
    <p class="help">Agrega las marcadoras que usas, con su tipo (Speedball, Magfed, Woodsball) y si es semi o auto. Sirven para balancear los equipos y aparecen al elegirte en la partida.</p>
    ${S.markers.length ? `<ul class="list">${S.markers.map((m) => `<li><div class="mrow" style="padding:12px 14px"><b>🔫 ${esc(markerName(m))}</b><small>${GTYPES[m.type || 'woods']} · ${GMODES[m.mode || 'semi']}${m.plan && m.plan.by === 'preset' ? ' · 📦 plan del manual' : ''}</small></div></li>`).join('')}</ul>` : ''}
    <button class="btn wide" data-act="newmarker" style="margin:10px 0">+ Agregar marcadora</button>
    <p class="muted small">📦 EMF100, TMC, TiPX y Mini GS traen su plan de servicio del manual. Para otras, en <b>Perfil</b> Claude puede buscar el manual.</p>
    <button class="btn primary wide" data-act="obdone">${S.markers.length ? 'Terminar' : 'Saltar por ahora'}</button>`;
}
// Elegirse: en el grupo, el perfil se liga a este celular al sincronizar (claim_player)
function obChoose(p) {
  if (typeof playerLocked === 'function' && playerLocked(p.id)) return toast('🔒 Ese perfil está ligado a otro celular. Pídele al dueño del grupo que lo libere.');
  S.profile.playerId = p.id; mergeMyMarkers(); save(); obStep = 3; render(); window.scrollTo(0, 0);
  if (obInGroup()) syncNow();
}
Object.assign(ACT, {
  obpick: (d) => { const p = findP(d.id); if (p) obChoose(p); },
  obnogroup: () => { obStep = 2; render(); window.scrollTo(0, 0); },
  obnext: () => { obStep = 3; render(); window.scrollTo(0, 0); },
  obskip: () => finishOnboarding('Puedes crear tu perfil después en la pestaña Perfil'),
  obdone: () => finishOnboarding(),
});
FORMS.obname = (f) => {
  const name = f.elements.name.value.trim().replace(/\s+/g, ' ');
  if (!name) return;
  const p = S.players.find((x) => x.name.toLowerCase() === name.toLowerCase()) || addPlayer(name);
  if (p) obChoose(p);
};
document.addEventListener('DOMContentLoaded', () => { if (!S.onboarded && !S.profile.playerId && !S.current) startOnboarding(); });

function ensurePlan(m) { if (!m.plan) m.plan = { intervals: DEFAULT_INTERVALS(), by: 'manual' }; return m.plan; }

Object.assign(FORMS, {
  claudepaste: (f) => {
    const m = findM(f.dataset.id), text = f.elements.answer.value;
    if (!text.trim()) return toast('Primero pega la respuesta de Claude');
    try { const p = parsePlanText(text, []); p.via = 'manual'; showPlan(m, p); }
    catch (e) { toast(e.message); }
  },
  pmarker: (f) => {
    const p = findP(f.dataset.id), name = `${f.elements.brand.value} ${f.elements.model.value}`.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!name) return;
    p.markers = p.markers || [];
    let mk = p.markers.find((x) => x.id === f.dataset.m);
    if (!mk) { mk = { id: uid() }; p.markers.push(mk); }
    Object.assign(mk, { name, type: f.elements.type.value, mode: f.elements.mode.value });
    save(); closeDialog(); render();
  },
  marker: (f) => {
    const v = (n) => f.elements[n].value.trim().replace(/\s+/g, ' ');
    if (!v('brand')) return;
    let m = findM(f.dataset.id);
    const changedModel = m && (m.brand !== v('brand') || m.model !== v('model'));
    if (!m) { m = { id: uid(), created: new Date().toISOString(), days: [], services: [], plan: null }; S.markers.push(m); if (!S.profile.activeMarker) S.profile.activeMarker = m.id; }
    Object.assign(m, { brand: v('brand'), model: v('model'), nickname: v('nickname'), serial: v('serial'), notes: v('notes'), type: f.elements.type.value, mode: f.elements.mode.value });
    const isNew = !f.dataset.id;
    // EMF100, TMC, TiPX, Mini GS…: el plan del manual oficial se carga solo (sin internet ni Claude)
    const pre = (isNew || changedModel) && typeof presetFor === 'function' && presetFor(m.brand, m.model);
    if (pre && (!m.plan || m.plan.by !== 'manual')) m.plan = pre;
    save(); closeDialog();
    if (view === 'welcome') { render(); return toast(`🔫 ${markerName(m)} agregada${pre ? ' con su plan de servicio' : ''}`); } // el plan de servicio se arma después desde Perfil
    go('marker', m.id);
    if (pre) return toast('📦 Plan de servicio del manual cargado');
    if (isNew || changedModel) askClaude(m);
  },
  service: (f) => {
    const m = findM(f.dataset.id), key = f.elements.key.value, iv = planOf(m).intervals.find((x) => x.key === key);
    const label = key === 'other' ? (f.elements.other.value.trim() || 'Otro servicio') : iv.label, date = f.elements.date.value || today();
    // Jornadas acumuladas hasta esa fecha
    const daysAt = m.days.filter((x) => x.slice(0, 10) <= date).length;
    m.services.push({ id: uid(), key: key === 'other' ? 'other' : key, label, date, daysAt, notes: f.elements.notes.value.trim(), cost: f.elements.cost.value.trim() });
    save(); closeDialog(); render(); toast('Servicio registrado');
  },
  interval: (f) => {
    const m = findM(f.dataset.id), p = ensurePlan(m);
    const iv = { label: f.elements.label.value.trim(), days: int(f.elements.days.value), months: int(f.elements.months.value), detail: f.elements.detail.value.trim() };
    if (!iv.days && !iv.months) return toast('Pon cada cuántas jornadas o meses');
    if (f.dataset.i !== '') Object.assign(p.intervals[+f.dataset.i], iv);
    else p.intervals.push({ key: 'custom_' + uid(), ...iv });
    save(); closeDialog(); render();
  },
  apikey: (f) => {
    const k = f.elements.key.value.trim();
    if (!/^sk-ant-/.test(k)) return toast('La llave debe empezar con sk-ant-');
    localStorage.setItem(CLAUDE_KEY, k); render(); testKey();
  },
  tank: (f) => {
    let t = S.tanks.find((x) => x.id === f.dataset.id);
    if (!t) { t = { id: uid() }; S.tanks.push(t); }
    Object.assign(t, { name: f.elements.name.value.trim(), type: f.elements.type.value, hydro: f.elements.hydro.value, every: int(f.elements.every.value) || 5, made: f.elements.made.value });
    save(); closeDialog(); render();
  },
  newloadout: (f) => {
    const l = { id: uid(), name: f.elements.name.value.trim(), items: [] };
    if (f.elements.tpl.checked) l.items = LOADOUT_TEMPLATE.map(([name, qty]) => ({ id: uid(), name, qty, checked: false }));
    S.loadouts.push(l); save(); closeDialog(); editLoadout = !l.items.length; go('loadout', l.id);
  },
  additem: (f) => {
    const name = f.elements.itemname.value.trim(); if (!name) return;
    curL().items.push({ id: uid(), name, qty: int(f.elements.qty.value) || 1, checked: false });
    save(); render(); const i = $('[data-form="additem"] input'); if (i) i.focus();
  },
  renameloadout: (f) => { curL().name = f.elements.name.value.trim() || curL().name; save(); closeDialog(); render(); },
});

// Edición en línea de artículos del loadout
document.addEventListener('change', (e) => {
  const el = e.target, l = view === 'loadout' && curL(); if (!l) return;
  if (el.dataset.itemname) { const it = l.items.find((i) => i.id === el.dataset.itemname); if (it && el.value.trim()) { it.name = el.value.trim(); save(); } }
  if (el.dataset.itemqty) { const it = l.items.find((i) => i.id === el.dataset.itemqty); if (it) { it.qty = int(el.value) || 1; save(); } }
});
