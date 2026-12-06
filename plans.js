'use strict';
/* Planes de servicio precargados para las marcadoras más comunes del equipo.
   Sacados de los manuales oficiales (revisados el 5 de diciembre de 2026). Cada intervalo dice si viene
   del manual (fromManual) o si es práctica común porque el manual no da un intervalo.
   "Jornada" = día de juego. */
const PRESET_PLANS = [
  {
    match: [['Planet Eclipse', 'EMF100']],
    foundModel: 'Planet Eclipse EMEK EMF100',
    manual: { title: 'EMF100 User Manual (Planet Eclipse, inglés)', url: 'https://s3.eu-west-2.amazonaws.com/cdn2.planeteclipse.com/manuals/emek/2985__EN_PE_EMF-Manual-WEB.pdf' },
    confidence: 'media',
    lubricant: 'Grasa para marcadoras (la EMF100 trae grasa en la caja; Planet Eclipse vende la suya). El manual no indica marca.',
    intervals: [
      { key: 'clean', label: 'Limpieza después de jugar', days: 1, months: null, fromManual: true,
        detail: 'Quita pintura y suciedad. El manual recomienda quitar y limpiar los grips después de un día intenso en el campo, con cuidado: el marco tiene piezas expuestas que pueden fallar si se mojan.' },
      { key: 'mags', label: 'Limpieza de cargadores', days: 3, months: null, fromManual: false,
        detail: 'Desarma y limpia los cargadores; cámbialos si están dañados. Un cargador sucio rompe bolas o alimenta dos a la vez.' },
      { key: 'orings', label: 'Limpiar y engrasar o-rings (can, spool y three-way)', days: 5, months: 3, fromManual: false,
        detail: 'Según el manual, estos o-rings causan fugas, bolas rotas o velocidad irregular: 020 y 017 NBR70 al frente del can, 011 y 012 NBR70 del spool, sellos del three-way y o-ring del bolt guide. Cámbialos si están dañados.' },
      { key: 'reg', label: 'Regulador en línea: desarmar, limpiar y engrasar', days: null, months: 12, fromManual: false,
        detail: 'El manual pide desarmar, limpiar, lubricar y reconstruir el regulador si la velocidad es inconsistente o cae. Cambia el sello del regulador si está gastado.' },
    ],
    recommendations: [
      'Nunca pongas grasa ni lubricante en el adaptador de llenado del regulador (lo dice el manual).',
      'Videos paso a paso de mantenimiento: youtube.com/planeteclipsetv (los recomienda el manual).',
      'Guárdala limpia, sin pintura ni aire, en un lugar fresco y seco.',
    ],
    notes: 'El manual de la EMF100 no trae un calendario de mantenimiento: explica las piezas y cómo resolver fallas. Los intervalos marcados como "general" son práctica común.',
  },
  {
    match: [['Tippmann', 'TMC'], ['Tippmann', 'TMC Elite']],
    foundModel: 'Tippmann TMC (serie)',
    manual: { title: 'TMC Series .68 Caliber Owner\'s Manual (TP04405 Ver. 04/18)', url: 'https://paintball.tippmannparts.com/diagrams/Tippmann%20TMC%2068Cal%20Manual%202018-04.pdf' },
    confidence: 'media',
    lubricant: 'Aceite: Tippmann Certified Marker Oil. Nada de solventes a base de petróleo ni de aerosol: dañan los o-rings.',
    intervals: [
      { key: 'clean', label: 'Limpieza exterior y de cañón', days: 1, months: null, fromManual: false,
        detail: 'El manual explica cómo: trapo húmedo por fuera para quitar pintura, grasa y suciedad, y squeegee por el cañón (sin el cargador puesto).' },
      { key: 'magoil', label: 'Gota de aceite al resorte del cargador', days: 5, months: null, fromManual: true,
        detail: 'El manual pide una gota de aceite cada 25 usos del cargador, en el orificio junto al seguro, para que el resorte no se oxide. No desarmes el cuerpo del resorte. En una jornada se usa varias veces, así que equivale a unas 5 jornadas.' },
      { key: 'orings', label: 'Lubricar o-rings', days: 3, months: 3, fromManual: false,
        detail: 'Aceite ligero en los o-rings del cañón, del bolt (delantero y trasero) y de la válvula de aire al armarla, como indica el manual. Revisa también el o-ring de la válvula del tanque: es la fuga más común.' },
      { key: 'major', label: 'Desarme completo y revisión de o-rings', days: null, months: 12, fromManual: false,
        detail: 'Desarma, limpia todas las piezas, revisa los o-rings del bolt y de la válvula, y cambia los dañados.' },
    ],
    recommendations: [
      'Los mejores o-rings para la válvula del tanque son de uretano (lo recomienda el manual).',
      'Limpia el cargador con un trapo húmedo con agua limpia, sin químicos, y sécalo bien.',
      'El tanque necesita prueba hidrostática al menos cada 5 años.',
    ],
    notes: 'El manual explica la limpieza y la lubricación, pero solo da intervalo para el aceite del cargador (cada 25 usos). Los demás son práctica común.',
  },
  {
    match: [['Tippmann', 'TiPX (pistola)'], ['Tippmann', 'TiPX']],
    foundModel: 'Tippmann TiPX',
    manual: { title: 'TiPX Owner\'s Manual (Tippmann)', url: 'https://paintball.tippmannparts.com/diagrams/Tippmann%20TiPX%20Owner%20Manual.pdf' },
    confidence: 'media',
    lubricant: 'Grasa Tippmann (no aceite). Nada de solventes a base de petróleo ni de aerosol.',
    intervals: [
      { key: 'clean', label: 'Limpieza después de jugar', days: 1, months: null, fromManual: false,
        detail: 'Trapo húmedo para quitar pintura y suciedad, limpia el cañón y el cargador. Seca los resortes de inmediato para que no se oxiden.' },
      { key: 'grease', label: 'Limpieza y engrase general (~5,000 disparos)', days: 5, months: null, fromManual: true,
        detail: 'El manual pide limpiar y lubricar con grasa Tippmann aproximadamente cada 5,000 disparos: o-rings y resortes, ligero. Las 5 jornadas son un aproximado; si tiras mucho, hazlo antes.' },
      { key: 'major', label: 'Revisión de o-rings y piezas', days: null, months: 12, fromManual: false,
        detail: 'Revisa, limpia y cambia las piezas dañadas, como indica el manual. Los o-rings de válvula de uretano aguantan mejor la presión.' },
    ],
    recommendations: [
      'Nunca la desarmes ni la guardes con un cartucho de CO₂ puesto, ni perforado ni sin perforar.',
      'Si lavas el resorte del cargador con agua, sécalo muy bien antes de armarlo.',
      'Guárdala con el seguro puesto y el tapón de cañón instalado.',
    ],
    notes: 'El manual da un intervalo en disparos (≈5,000), no en jornadas. La app lo aproxima a 5 jornadas.',
  },
  {
    match: [['Empire', 'Mini GS']],
    foundModel: 'Empire Mini GS',
    manual: { title: 'Empire Mini GS Manual', url: 'https://paintball.tippmannparts.com/diagrams/Empire%20Mini%20GS%20Manual.pdf' },
    confidence: 'alta',
    lubricant: 'Solo grasa para marcadoras, como Empire marker grease. NADA de aceite (ni de paintball, ni de armas, ni neumático). Teflón o silicón sin spray solo en la zona del bolt.',
    intervals: [
      { key: 'clean', label: 'Limpiar y engrasar bolt, bolt guide y o-ring del poppet', days: 1, months: null, fromManual: true,
        detail: 'El manual pide hacerlo antes de cada día de juego o cada 20,000 disparos, lo que llegue primero. El o-ring del poppet es el más importante: engrásalo seguido pero deja limpia la cara del poppet. No la guardes sucia.' },
      { key: 'eyes', label: 'Limpieza de ojos (break beam) y breech', days: 3, months: null, fromManual: false,
        detail: 'Con los ojos sucios la marcadora se limita a 8 bps. Limpia los sensores con un trapo seco; alcohol si hace falta limpieza profunda. Nunca agua en la electrónica.' },
      { key: 'orings', label: 'Revisar o-rings del bolt guide y del air transfer', days: null, months: 6, fromManual: false,
        detail: 'Si el bolt se desliza solo por gravedad sobre el bolt guide, cambia esos o-rings. Engrasa ligeramente el o-ring del air transfer al armar.' },
      { key: 'reg', label: 'Regulador y sello del poppet', days: null, months: 12, fromManual: false,
        detail: 'Revisa el sello del poppet; si la velocidad cae o es irregular, puede estar gastado.' },
    ],
    recommendations: [
      'Usa solo aire comprimido o nitrógeno: NO CO₂ (lo dice el manual).',
      'Batería de 9 V alcalina de marca. Si el LED parpadea amarillo, cámbiala pronto; si parpadea rojo, cámbiala ya.',
      'Nunca pongas grasa ni lubricante en el adaptador de llenado ni en el regulador.',
    ],
    notes: 'Intervalo del manual: antes de cada día de juego o cada 20,000 disparos.',
  },
];

// Plan precargado para una marca y modelo (o null)
function presetFor(brand, model) {
  const b = String(brand || '').trim().toLowerCase(), m = String(model || '').trim().toLowerCase();
  if (!b || !m) return null;
  const p = PRESET_PLANS.find((x) => x.match.some(([pb, pm]) => pb.toLowerCase() === b && pm.toLowerCase() === m));
  if (!p) return null;
  return {
    by: 'preset', updated: '2026-12-05', foundModel: p.foundModel, manual: { ...p.manual },
    intervals: p.intervals.map((iv) => ({ ...iv })), lubricant: p.lubricant, recommendations: [...p.recommendations],
    notes: p.notes, confidence: p.confidence, sources: [{ url: p.manual.url, title: p.manual.title }],
  };
}
