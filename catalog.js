'use strict';
/* Catálogo de marcas y modelos de marcadoras.
   t = tipo para balancear (speed, mag, woods) · e = electrónica; sin e = mecánica (semi de fábrica).
   El modo semi/auto nunca se fuerza: muchas marcadoras se modifican (p. ej. válvula automática en la EMF100). */
const MARKER_CATALOG = {
  'Planet Eclipse': [
    { m: 'CS3 Pro', t: 'speed', e: 1 }, { m: 'CS3', t: 'speed', e: 1 }, { m: 'CS2 Pro', t: 'speed', e: 1 }, { m: 'CS2', t: 'speed', e: 1 },
    { m: 'LV2', t: 'speed', e: 1 }, { m: 'Ego LV1.6', t: 'speed', e: 1 }, { m: 'Geo R5', t: 'speed', e: 1 }, { m: 'Geo 4', t: 'speed', e: 1 },
    { m: 'Gtek 180R', t: 'speed', e: 1 }, { m: 'Gtek 170R', t: 'speed', e: 1 }, { m: 'Etha 3', t: 'speed', e: 1 }, { m: 'Etha 3M', t: 'speed' },
    { m: 'Etha 2', t: 'speed', e: 1 }, { m: 'EMEK 100', t: 'woods' }, { m: 'EMF100', t: 'mag' }, { m: 'EMF200', t: 'mag', e: 1 },
  ],
  Tippmann: [
    { m: 'TMC', t: 'mag' }, { m: 'TMC Elite', t: 'mag' }, { m: 'TiPX (pistola)', t: 'mag' }, { m: 'TCR', t: 'mag' },
    { m: '98 Custom', t: 'woods' }, { m: 'Cronus', t: 'woods' }, { m: 'Cronus Tactical', t: 'woods' }, { m: 'A-5', t: 'woods' },
    { m: 'Stormer', t: 'woods' }, { m: 'Stormer Elite', t: 'woods' }, { m: 'X7 Phenom', t: 'woods', e: 1 }, { m: 'Gryphon', t: 'woods' },
    { m: 'FT-12', t: 'woods' }, { m: 'Bravo One', t: 'woods' },
  ],
  Empire: [{ m: 'Mini GS', t: 'speed', e: 1 }, { m: 'Axe 2.0', t: 'speed', e: 1 }, { m: 'Axe Pro', t: 'speed', e: 1 }, { m: 'Vanquish GT', t: 'speed', e: 1 }],
  Dye: [
    { m: 'M3+', t: 'speed', e: 1 }, { m: 'M3s', t: 'speed', e: 1 }, { m: 'M2', t: 'speed', e: 1 }, { m: 'DSR+', t: 'speed', e: 1 }, { m: 'DSR', t: 'speed', e: 1 },
    { m: 'Rize CZR', t: 'speed', e: 1 }, { m: 'Rize MaXXed', t: 'speed', e: 1 }, { m: 'DAM (Assault Matrix)', t: 'mag' },
  ],
  'First Strike / Tiberius': [{ m: 'T15', t: 'mag' }, { m: 'T9.1', t: 'mag' }, { m: 'T8.1 (pistola)', t: 'mag' }, { m: 'FSC (pistola)', t: 'mag' }],
  Valken: [{ m: 'M17', t: 'mag' }, { m: 'SW-1 Blackhawk', t: 'woods' }, { m: 'Gotcha', t: 'woods' }],
  'Kingman Spyder': [{ m: 'Victor', t: 'woods' }, { m: 'Fenix', t: 'speed', e: 1 }],
  Shocker: [{ m: 'XLS', t: 'speed', e: 1 }, { m: 'ERA', t: 'speed', e: 1 }, { m: 'AMP', t: 'speed', e: 1 }],
  'DLX Luxe': [{ m: 'Luxe X', t: 'speed', e: 1 }, { m: 'Luxe Ice', t: 'speed', e: 1 }, { m: 'TM40', t: 'speed', e: 1 }],
  Bunkerkings: [{ m: 'CTRL', t: 'speed', e: 1 }],
  JT: [{ m: 'ER2', t: 'woods' }],
};
const OTHER = '__other';
const catModel = (b, m) => (MARKER_CATALOG[b] || []).find((x) => x.m === m);

// Separa "Tippmann TMC Elite" en marca y modelo del catálogo (para nombres guardados como un solo texto)
function splitMarkerName(name) {
  name = String(name || '').trim();
  for (const b of Object.keys(MARKER_CATALOG).sort((x, y) => y.length - x.length)) {
    if (name.toLowerCase().startsWith(b.toLowerCase() + ' ') || name.toLowerCase() === b.toLowerCase()) return { brand: b, model: name.slice(b.length).trim() };
  }
  return { brand: name, model: '' };
}

// Campos Marca/Modelo con lista; "Otra/Otro" muestra un campo para escribir. Los valores reales van en los inputs brand y model.
function brandModelFields(brand, model) {
  const known = !!MARKER_CATALOG[brand], knownModel = known && catModel(brand, model);
  const bOpts = `<option value="" ${!brand ? 'selected' : ''} disabled>Elige la marca</option>${Object.keys(MARKER_CATALOG).map((b) => `<option ${b === brand ? 'selected' : ''}>${esc(b)}</option>`).join('')}<option value="${OTHER}" ${brand && !known ? 'selected' : ''}>Otra marca…</option>`;
  return `<label>Marca<select data-catbrand required>${bOpts}</select></label>
    <label class="catother" ${brand && !known ? '' : 'hidden'}>Escribe la marca<input name="brand" ${brand && !known ? 'required' : ''} maxlength="40" value="${esc(brand || '')}" autocomplete="off"></label>
    <label>Modelo<select data-catmodel>${modelOptions(brand, knownModel ? model : model ? OTHER : '')}</select></label>
    <label class="catother" ${(model && !knownModel) || (brand && !known) ? '' : 'hidden'}>Escribe el modelo<input name="model" maxlength="60" value="${esc(model || '')}" autocomplete="off"></label>
    <p class="small muted cathint">${catHint(brand, model)}</p>`;
}
function modelOptions(brand, sel) {
  const list = MARKER_CATALOG[brand] || [];
  return `${list.length ? `<option value="" ${!sel ? 'selected' : ''} disabled>Elige el modelo</option>` : ''}${list.map((x) => `<option ${x.m === sel ? 'selected' : ''}>${esc(x.m)}</option>`).join('')}<option value="${OTHER}" ${sel === OTHER || !list.length ? 'selected' : ''}>Otro modelo…</option>`;
}
function catHint(brand, model) {
  const x = catModel(brand, model); if (!x) return '';
  return `${GTYPES[x.t]} · ${x.e ? 'electrónica: puede disparar en ramping/auto donde el campo lo permita' : 'mecánica: de fábrica es semi (con modificaciones puede ser auto)'} · elige el modo abajo`;
}
document.addEventListener('change', (e) => {
  const el = e.target, f = el.closest('form'); if (!f) return;
  const show = (input, on) => { input.closest('.catother').hidden = !on; };
  if (el.matches('[data-catbrand]')) {
    const other = el.value === OTHER, bi = f.elements.brand, mi = f.elements.model, ms = f.querySelector('[data-catmodel]');
    bi.value = other ? '' : el.value; show(bi, other); bi.required = other;
    ms.innerHTML = modelOptions(other ? '' : el.value, other ? OTHER : '');
    mi.value = ''; show(mi, other);
    f.querySelector('.cathint').textContent = '';
    if (other) bi.focus();
  }
  if (el.matches('[data-catmodel]')) {
    const other = el.value === OTHER, mi = f.elements.model, brand = f.elements.brand.value;
    mi.value = other ? '' : el.value; show(mi, other);
    const x = !other && catModel(brand, el.value);
    if (x) {
      if (f.elements.type) f.elements.type.value = x.t; // el modo (semi/auto) lo eliges tú: muchas se modifican
    }
    f.querySelector('.cathint').textContent = x ? catHint(brand, el.value) : '';
    if (other) mi.focus();
  }
});
