'use strict';
/* Guía para instalar la app. Si se abre en el navegador (Safari, Chrome…) y no como app instalada,
   muestra el paso a paso para iPhone o Android. En computadora muestra un código QR para abrirla en el celular. */

const INSTALL_KEY = KEY + '-install'; // 'browser' = eligió seguir en el navegador
const APP_URL = location.origin + location.pathname.replace(/index\.html$/, '');
let instOS = null, installEvt = null;

const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function deviceOS() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return /Mobi|Tablet/i.test(ua) ? 'phone' : 'desktop';
}
const inAppBrowser = () => /FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|musical_ly/i.test(navigator.userAgent || '');
const installGate = () => !isStandalone() && localStorage.getItem(INSTALL_KEY) !== 'browser';

// Android/Chrome: botón "Instalar" directo
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (installGate()) render(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('✅ Peras App instalada: ábrela desde su ícono'); });

/* ---------- Pantalla ---------- */
function viewInstall() {
  const dev = deviceOS(), os = instOS || (dev === 'ios' || dev === 'android' ? dev : null);
  const logo = '<img class="logo" src="icon-192.png" alt="">';
  if (dev === 'desktop') {
    return `<div class="install">${logo}<h1>Peras App es para el celular</h1>
      <p class="help">Escanea este código con la cámara de tu celular para abrirla allá e instalarla.</p>
      <div class="qr">${qrSvg(APP_URL)}</div>
      <p class="url"><a href="${esc(APP_URL)}">${esc(APP_URL)}</a></p>
      <button class="btn ghost wide" data-act="instbrowser">Usarla aquí de todos modos</button></div>`;
  }
  const hasData = S.players.length || S.matches.length || (S.markers || []).length || (typeof inGroup === 'function' && inGroup());
  const ico = (t) => `<span class="ico">${t}</span>`;
  const steps = os === 'ios' ? [
    `Ábrela en <b>Safari</b>.${inAppBrowser() ? ' <b>Estás dentro de otra app</b> (WhatsApp, Instagram…): toca ' + ico('···') + ' o ' + ico('⬆') + ' y elige <b>Abrir en Safari</b>.' : ' Si la abriste desde WhatsApp o Instagram, primero elige <b>Abrir en Safari</b>.'}`,
    `Toca el botón <b>Compartir</b> ${ico('⬆')} (en la barra de abajo). En iOS 26, primero toca ${ico('···')} junto a la dirección y luego <b>Compartir</b>.`,
    `Baja y toca <b>Agregar a pantalla de inicio</b> ${ico('⊞')}. Si no aparece, toca <b>Ver más</b>.`,
    'Deja activado <b>Abrir como app web</b> (si aparece) y toca <b>Agregar</b>.',
    'Cierra Safari y abre <b>Peras App</b> desde el ícono nuevo en tu pantalla de inicio.',
  ] : os === 'android' ? [
    'Ábrela en <b>Chrome</b>.',
    `Toca el menú ${ico('⋮')} arriba a la derecha.`,
    'Toca <b>Instalar app</b> (o <b>Agregar a pantalla principal</b>).',
    'Confirma con <b>Instalar</b>.',
    'Abre <b>Peras App</b> desde el ícono (también aparece en tu lista de apps).',
  ] : [];
  return `<div class="install">${logo}<h1>Instala Peras App</h1>
    <p class="help">Instalada funciona como una app: pantalla completa, sin internet en el campo y con su ícono.</p>
    <p class="muted small">¿Qué celular tienes?</p>
    <div class="seg"><button class="btn ${os === 'ios' ? 'primary' : ''}" data-act="instos" data-os="ios">🍎 iPhone</button><button class="btn ${os === 'android' ? 'primary' : ''}" data-act="instos" data-os="android">🤖 Android</button></div>
    ${os === 'android' && installEvt ? '<button class="btn primary wide big" data-act="instprompt" style="margin-bottom:12px">📲 Instalar Peras App</button><p class="muted small">O hazlo a mano:</p>' : ''}
    ${steps.length ? `<ol class="steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>` : '<p class="muted small">Elige tu tipo de celular para ver los pasos.</p>'}
    ${os === 'android' ? `<p class="muted small" style="text-align:left">Con <b>Samsung Internet</b>: menú ${ico('≡')} → <b>Agregar página a</b> → <b>Pantalla de inicio</b>.</p>` : ''}
    ${os === 'ios' ? `<div class="warnbox">⚠️ <b>Importante en iPhone:</b> lo que hagas en Safari <b>no pasa</b> a la app instalada. Instálala primero y regístrate desde el ícono.
      ${hasData ? '<br><br>Ya tienes datos aquí en Safari. Antes de instalar, <b>descarga un respaldo</b> y restáuralo en la app (Más → Respaldo). Lo del grupo se recupera solo al conectarte.<br><button class="btn wide" data-act="export" style="margin-top:8px">⬇️ Descargar respaldo</button>' : ''}</div>` : ''}
    <button class="btn ghost wide" data-act="instbrowser">Seguir en el navegador</button></div>`;
}

Object.assign(ACT, {
  instos: (d) => { instOS = d.os; render(); },
  instbrowser: () => {
    const go2 = () => { localStorage.setItem(INSTALL_KEY, 'browser'); render(); window.scrollTo(0, 0); };
    if ((instOS || deviceOS()) === 'ios') return confirmDlg('¿Seguir en Safari?', 'Si después instalas la app, lo que hagas aquí no pasará a ella (en iPhone son lugares separados).', 'Seguir en Safari', go2);
    go2();
  },
  instprompt: async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* nada */ } installEvt = null; render(); },
  instguide: () => { localStorage.removeItem(INSTALL_KEY); render(); window.scrollTo(0, 0); },
});

// La guía se muestra antes que cualquier pantalla mientras no esté instalada
const _renderApp = render;
render = function () {
  const gate = installGate();
  document.body.classList.toggle('gate', gate);
  if (gate) { $('#app').innerHTML = viewInstall(); return; }
  _renderApp();
};
// En Más: volver a ver la guía (solo en el navegador)
const _viewMoreInst = viewMore;
viewMore = function () {
  const html = _viewMoreInst();
  return isStandalone() ? html : html.replace('<section><h2>Respaldo</h2>', '<section><h2>📲 Instalar la app</h2><p class="help">Estás usando Peras App en el navegador. Instalada funciona mejor, sin internet y con su ícono.</p><button class="btn wide" data-act="instguide">Ver cómo instalarla</button></section><section><h2>Respaldo</h2>');
};

/* ---------- Código QR (byte, corrección M, versiones 1–10) ---------- */
function qrMatrix(text) {
  const data = Array.from(new TextEncoder().encode(text));
  const ECW = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], NB = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const rawBits = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCw = (v) => Math.floor(rawBits(v) / 8) - ECW[v] * NB[v];
  let ver = 1;
  while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + data.length * 8 > dataCw(ver) * 8) ver++;
  if (ver > 10) throw new Error('Texto demasiado largo para el QR');
  // Datos: modo byte + longitud + bytes + terminador + relleno
  const bits = [], put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(data.length, ver < 10 ? 8 : 16); data.forEach((b) => put(b, 8));
  const cap = dataCw(ver) * 8;
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const bytes = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; bytes.push(b); }
  // Reed-Solomon por bloques e intercalado
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  const deg = ECW[ver], div = Array(deg).fill(0); div[deg - 1] = 1;
  for (let i = 0, root = 1; i < deg; i++) { for (let j = 0; j < deg; j++) { div[j] = mul(div[j], root); if (j + 1 < deg) div[j] ^= div[j + 1]; } root = mul(root, 2); }
  const rsRem = (d) => { const r = Array(deg).fill(0); d.forEach((b) => { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }); return r; };
  const nb = NB[ver], rawCw = Math.floor(rawBits(ver) / 8), nShort = nb - (rawCw % nb), shortLen = Math.floor(rawCw / nb);
  const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = bytes.slice(k, k + shortLen - deg + (i < nShort ? 0 : 1)); k += d.length;
    const ec = rsRem(d); if (i < nShort) d.push(0); blocks.push(d.concat(ec));
  }
  const cw = [];
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - deg || j >= nShort) cw.push(b[i]); });
  // Matriz: patrones fijos
  const size = ver * 4 + 17, M = [...Array(size)].map(() => Array(size).fill(false)), F = [...Array(size)].map(() => Array(size).fill(false));
  const setF = (x, y, on) => { M[y][x] = on; F[y][x] = true; };
  for (let i = 0; i < size; i++) { setF(6, i, i % 2 === 0); setF(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, dist = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) setF(x, y, dist !== 2 && dist !== 4);
    }
  });
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, pos = [6];
    for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    pos.forEach((ay, i) => pos.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  const drawFormat = (mask) => {
    const d = mask; let r = d; // corrección M = 00
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) setF(8, i, bit(i));
    setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
    setF(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const on = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); setF(a, c, on); setF(c, a, on); }
  }
  // Datos en zigzag
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - v : v;
      if (!F[y][x] && k < cw.length * 8) { M[y][x] = ((cw[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
    }
  }
  // Máscara: la de menor penalización
  const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const apply = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && maskFn[m](x, y)) M[y][x] = !M[y][x]; };
  const penalty = () => {
    let p = 0, dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (M[y][x]) dark++;
      if (x < size - 1 && y < size - 1 && M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) p += 3;
    }
    for (let a = 0; a < size; a++) {
      let rx = 1, ry = 1;
      for (let b = 1; b < size; b++) {
        if (M[a][b] === M[a][b - 1]) { rx++; if (rx === 5) p += 3; else if (rx > 5) p++; } else rx = 1;
        if (M[b][a] === M[b - 1][a]) { ry++; if (ry === 5) p += 3; else if (ry > 5) p++; } else ry = 1;
      }
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = 0, bestP = Infinity;
  for (let m = 0; m < 8; m++) { apply(m); drawFormat(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } apply(m); }
  apply(best); drawFormat(best);
  return M;
}
function qrSvg(text) {
  const M = qrMatrix(text), n = M.length, q = 4;
  let d = '';
  M.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + q},${y + q}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" role="img" aria-label="Código QR para abrir Peras App"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/* ---------- Animación de entrada ---------- */
// La anima el CSS; aquí solo se puede saltar con un toque y se quita del documento al terminar
(() => {
  const sp = document.getElementById('splash'); if (!sp) return;
  const remove = () => sp.remove();
  sp.addEventListener('click', () => { sp.classList.add('skip'); setTimeout(remove, 250); });
  sp.addEventListener('animationend', (e) => { if (e.target === sp) remove(); });
  setTimeout(remove, 3000); // por si el navegador no avisa del final de la animación
})();
