// Tarjetas deportivas: la foto dice cuál es (IA gratuita) y eBay cuánto piden hoy. No gasta SerpApi.
// Una misma tarjeta tiene versiones (colores, numeradas, autógrafo) y calificaciones (PSA 10, BGS 9.5) que
// cambian el precio hasta 100 veces: cada anuncio se separa por versión y nota, y nunca se mezclan.
import { buscarEnEbay, FALTAN_LLAVES, mediana } from './ebay.js';
import { sumarUso, usoDeHoy, verFotos } from './reconocer.js';
import { json, listaDe, normalizar, objetoDe, recuadroDe } from './util.js';

const CATEGORIA = '261328'; // Trading Card Singles (deportes)
const CACHE_SEGUNDOS = 60 * 60; // precios del momento: se recuerdan solo una hora
const VERSION = 'deportivas2';
const MINIMO = 3; // con menos anuncios iguales no se da un precio típico

// ---------- Lectura de títulos ----------

const texto = (t) => ` ${normalizar(t).replace(/[’'`´.]/g, '').replace(/[^a-z0-9#/-]+/g, ' ').trim()} `;
const quitar = (t, re) => t.replace(re, ' ').replace(/\s+/g, ' ');
const palabras = (lista) => new RegExp(`(?<![a-z0-9])(?:${lista})(?![a-z0-9])`, 'g');

const SUFIJOS = /^(jr|sr|junior|senior|ii|iii|iv)$/;
/** Apellidos por los que se busca: "Patrick Mahomes II" → ["mahomes"]; "Palmer, Wood" → los dos. */
export function apellidos(jugador) {
  return String(jugador ?? '')
    .split(/[,/&]| y | and /i)
    .map((j) => normalizar(j).replace(/[’'`´.]/g, '').split(/[^a-z0-9]+/).filter((p) => p && !SUFIJOS.test(p)).pop())
    .filter(Boolean);
}

// Colecciones. Las de `MARCAS` no distinguen por sí solas ("Panini Prizm" se vende como "Prizm").
const MARCAS = ['topps', 'panini', 'upper deck', 'fleer', 'leaf'];
const LINEAS = [
  'chrome', 'update', 'heritage', 'optic', 'select', 'mosaic', 'prizm', 'donruss', 'bowman', 'finest', 'stadium club', 'gallery',
  'allen ginter', 'archives', 'gypsy queen', 'cosmic chrome', 'sapphire', 'tiffany', 'contenders', 'hoops', 'national treasures',
  'immaculate', 'spectra', 'obsidian', 'phoenix', 'revolution', 'certified', 'absolute', 'prestige', 'score', 'crown royale',
  'draft picks', 'big league', 'opening day', 'holiday', 'museum', 'inception', 'tribute', 'five star', 'luminaries', 'o-pee-chee',
  'sp authentic', 'spx', 'ultra', 'pinnacle', 'skybox', 'flair', 'metal universe', 'exquisite', 'traded', 'pro debut', 'triple threads',
  'tier one', 'definitive', 'dynasty', 'chronicles', 'illusions', 'zenith', 'origins', 'court kings', 'flawless', 'impeccable',
  'encased', 'recon', 'flux', 'photogenic', 'luminance', 'rookies and stars', 'plates and patches', 'merlin', 'match attax',
  'adrenalyn', 'megacracks', 'black diamond', 'artifacts', 'the cup', 'living set', 'project 70', 'project 2020',
];
const SINONIMOS = [
  [/(?<![a-z0-9])prizms?(?![a-z0-9])/g, 'prizm'],
  [/(?<![a-z0-9])(?:opc|o pee chee)(?![a-z0-9])/g, 'o-pee-chee'],
  [/(?<![a-z0-9])ud(?![a-z0-9])/g, 'upper deck'],
  [/(?<![a-z0-9])(?:allen (?:&|and) ginters?|ginter)(?![a-z0-9])/g, 'allen ginter'],
  [/(?<![a-z0-9])upperdeck(?![a-z0-9])/g, 'upper deck'],
  [/(?<![a-z0-9])first edition(?![a-z0-9])/g, '1st edition'],
  [/(?<![a-z0-9])golden(?= (?:prizm|refractor|parallel))/g, 'gold'],
  [/(?<![a-z0-9])grey(?![a-z0-9])/g, 'gray'],
  [/(?<![a-z0-9])x ?fractors?(?![a-z0-9])/g, 'x-fractor'],
  [/(?<![a-z0-9])die ?cuts?(?![a-z0-9])/g, 'die-cut'],
];
// Vendedores que titulan en español.
const EN_ESPANOL = [
  ['pink', 'rosa'], ['blue', 'azul'], ['red', 'roj[oa]'], ['green', 'verde'], ['silver', 'plata|platead[oa]'], ['gold', 'oro|dorad[oa]'],
  ['black', 'negr[oa]'], ['white', 'blanc[oa]'], ['orange', 'naranja'], ['purple', 'morad[oa]|purpura'], ['yellow', 'amarill[oa]'],
  ['auto', 'autografo|autografiad[oa]|firmad[oa]'], ['variation', 'variacion'],
].map(([en, es]) => [palabras(es), en]);
const COMPETENCIAS = [
  ['mundial', 'world cup|copa mundial|copa del mundo'],
  ['uefa', 'uefa|ucl|ucc|champions league|club competitions'],
  ['premier', 'premier league|epl'],
  ['liga', 'la liga|laliga'],
  ['seriea', 'serie a'],
  ['bundesliga', 'bundesliga'],
  ['mls', 'mls|major league soccer'],
  ['ligamx', 'liga mx'],
  ['ufc', 'ufc'],
  ['wwe', 'wwe'],
].map(([id, re]) => [id, palabras(re)]);

const contiene = (t, frase) => ` ${t.replace(/[-#/]/g, ' ')} `.replace(/\s+/g, ' ').includes(` ${frase.replace(/-/g, ' ')} `);
const unificar = (t) => SINONIMOS.reduce((x, [re, por]) => x.replace(re, por), t);
const lineasEn = (t, lista) => lista.filter((l) => contiene(t, l));
const competenciasEn = (t) => COMPETENCIAS.filter(([, re]) => t.search(re) >= 0).map(([id]) => id);

/** Años de un texto: "2019-20" → [{de:2019,a:2020}]. El tiraje "/2018" no es un año. */
export function anios(t) {
  return [...String(t ?? '').matchAll(/(?<![\d/#])((?:19|20)\d{2})(?:\s?[-/]\s?(\d{4}|\d{2}))?(?!\d)/g)].map((m) => {
    const de = Number(m[1]);
    const a = m[2] ? Number(m[2].length === 2 ? m[1].slice(0, 2) + m[2] : m[2]) : de;
    // Solo son temporada dos años seguidos; "1999-00" cambia de siglo.
    return { de, a: a === de + 1 || (m[2] === '00' && de % 100 === 99) ? de + 1 : de };
  });
}
const mismoAnio = (a, b) => a.de <= b.a && b.de <= a.a;

const CALIFICADORAS = 'psa(?:/dna)?|bgs|bvg|bccg|beckett|sgc|cgc|csg|hga|tag|gma|isa|ace|arena club';
const NOTA = new RegExp(
  `(?<![a-z0-9])(${CALIFICADORAS})(?: (?:grade|graded|gem|mt|mint|nm|nm-mt|nm/mt|near|pristine|authentic|auto|black|label|ex|ex-mt|vg|gem-mt|gem-mint)){0,4} ?#?(10|[1-9](?:5(?![0-9]))?)(?![0-9])`,
);

/** "PSA 10", "BGS 9.5" o null. Recibe el título original: el punto de 9.5 importa. */
export function notaEn(titulo) {
  const t = ` ${normalizar(titulo).replace(/(\d)[.,]5(?!\d)/g, '$15').replace(/[^a-z0-9#/-]+/g, ' ')} `;
  const m = NOTA.exec(t);
  if (!m) return null;
  const quien = /^(bgs|bvg|bccg|beckett)$/.test(m[1]) ? 'BGS' : m[1].startsWith('psa') ? 'PSA' : m[1].toUpperCase();
  return `${quien} ${m[2].length === 2 && m[2] !== '10' ? `${m[2][0]}.5` : m[2]}`;
}

// Equipos con un color en el nombre y frases que describen la foto, no la versión.
const NO_ES_VERSION = palabras(
  'green bay(?: packers)?|red sox|white sox|blue jays|golden state|golden knights|red wings|blue jackets|red bulls?|cleveland browns|' +
    '(?:(?:at-?bat|at bat|batting|in|wearing|w|with) )*(?:(?:red|blue|white|gray|grey|black|green|gold|orange|purple|yellow|teal|pink|home|away|and) )+(?:jersey|shirt|uniform|hat|cap|helmet)|' +
    'black label|gold label|silver slugger|gold glove|golden boot|rookie of the year|(?:1st|first|no 1|#1|top) (?:overall )?(?:draft )?picks?',
);
// En el orden en que se nombran ("Red White Blue"): así "Camo Pink" y "Pink Camo" son la misma versión.
const COLORES =
  'neon|sepia|negative|lime|silver|gold|black|red|white|blue|green|yellow|orange|purple|pink|bronze|teal|aqua|turquoise|magenta|platinum|navy|copper|brown|cherry|royal|maroon|gray';
const ACABADOS =
  'hyper|x-?fractor|superfractor|mojo|shimmer|wave|ice|cracked|disco|scope|velocity|laser|fast break|pulsar|camo|tiger stripe|tiger|zebra|snakeskin|dragon scale|lava|choice|sparkle|rainbow|atomic|die-?cut|checkerboard|genesis|reactive|stars and stripes|speckle|raywave|geometric|logofractor|prism|mini|flash|glitter|peacock|elephant|giraffe|leopard|nebula|galaxy|vinyl|premium|press proof|1st edition|anniversary|buyback|stamped|vintage stock|independence day|clear|acetate|canvas|cubic|diamond|pandora|kaleidoscope|optichrome|fluorescent|electric|sun ray|starball|no huddle|jumbo|oversized|error';
// Palabras que solo dicen "es de las brillantes": sobran si hay un color o acabado.
const GENERICOS = 'refractors?|foil|holo|holographic|prizm|parallels?';
const DE_VERSION = palabras(`${COLORES}|${ACABADOS}|${GENERICOS}`);
const ORDEN = `${COLORES}|${ACABADOS}`.replace(/-\?/g, '-').split('|');
const ES_GENERICO = new RegExp(`^(?:${GENERICOS})$`);
const VARIACION = palabras('sp|ssp|variations?|var|short print|image variation|photo variation');
const AUTOGRAFO = palabras('auto|autos|autograph|autographs|autographed|signed|signature|signatures');
const TELA = palabras('patch|rpa|relic|relics|swatch|memorabilia|game[ -]used|game[ -]worn|player[ -]worn');

const LOTE = palabras('lot|lots|lote|bundle|set of|complete set|team set|(?:u|you|your|pick a|choose|choice of) pick|pick your|pick|choose|complete your set|case break|break|x[2-9]|[2-9]x|boxes|hobby box|blaster|sealed pack|cards');
const FALSA = palabras('reprints?|reproduction|rp|custom|aceo|novelty|digital|nft|proxy|replica|homage|fan made|art card|fantasy card');
const CON_DANO = palabras('damaged|crease|creased|creases|altered|trimmed|poor|water damage');

const mayuscula = (p) => p.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

/** Nombre de la versión según las palabras que la describen; '' es la normal. */
function versionDe(t, { lineas = [], tiraje = null, sinAutografo = false, sinTela = false } = {}) {
  const partes = [];
  const vistas = [...t.matchAll(DE_VERSION)].map((m) => m[0]).filter((p) => !(p === 'prizm' && lineas.includes('prizm')));
  const propias = vistas.filter((p) => !ES_GENERICO.test(p));
  const generica = vistas.find((p) => /^refractor/.test(p)) ? 'refractor' : vistas.length ? vistas[0].replace(/s$/, '') : null;
  const cuerpo = propias.length
    ? [...new Set(propias)].sort((a, b) => ORDEN.indexOf(a) - ORDEN.indexOf(b))
    : generica && generica !== 'parallel'
      ? [generica]
      : [];
  partes.push(...cuerpo.map(mayuscula));
  if (t.search(VARIACION) >= 0) partes.push('Variación');
  if (tiraje && !partes.length) partes.push(`Numerada /${tiraje}`);
  if (!sinAutografo && t.search(AUTOGRAFO) >= 0) partes.push('Autógrafo');
  if (!sinTela && t.search(TELA) >= 0) partes.push('Con tela');
  return [...new Set(partes)].join(' ');
}

const juntar = (n) => normalizar(n).replace(/[^a-z0-9]/g, '').replace(/^0+(?=\d)/, '');

/**
 * Prepara la comparación con una tarjeta { jugador, anio, coleccion, numero, autografo, reliquia } y regresa
 * una función (titulo, calificada) → { version, nota, aviso }. Con aviso, el anuncio no cuenta.
 */
export function lector(tarjeta) {
  const jugadores = apellidos(tarjeta.jugador);
  const nombres = palabras(
    String(normalizar(tarjeta.jugador)).replace(/[’'`´.]/g, '').split(/[^a-z0-9]+/).filter((p) => p.length > 1).join('|') || '-',
  );
  const suAnio = anios(tarjeta.anio)[0] ?? null;
  const coleccion = unificar(texto(tarjeta.coleccion));
  const lineas = lineasEn(coleccion, LINEAS);
  const marcas = lineasEn(coleccion, MARCAS);
  const competencias = competenciasEn(coleccion);
  // "Donruss Optic" se vende también como "Panini Optic".
  const obligatorias = lineas.filter((l) => !(l === 'donruss' && lineas.includes('optic')));
  const numero = juntar(tarjeta.numero);
  // CPA-LB, US250: el número ya dice la colección, y si la tarjeta es de autógrafo todas lo son.
  const conLetras = /[a-z]/.test(numero);
  const opciones = { lineas, sinAutografo: Boolean(tarjeta.autografo) && conLetras, sinTela: Boolean(tarjeta.reliquia) && conLetras };

  return function leer(titulo, calificada = null) {
    const nota = notaEn(titulo);
    let t = unificar(texto(String(titulo).replace(/&/g, ' and ')));
    const deAnio = anios(t);
    const apellidoOk = !jugadores.length || jugadores.some((j) => contiene(t, j));

    t = quitar(t, new RegExp(`(?<![a-z0-9])(?:${CALIFICADORAS})(?: (?:grade|graded|gem|mt|mint|nm|nm-mt|nm/mt|near|pristine|authentic|black|label)){0,4} ?#?\\d*(?![a-z0-9])`, 'g'));
    // Tiraje: "12/99", "/99", "#/99". Va antes de buscar el número de la tarjeta.
    const tiraje = /(?<![a-z0-9-])#?\d{0,4}\/(\d{1,4})(?![0-9])/.exec(t.replace(/(?:19|20)\d{2}\/(?:\d{4}|\d{2})(?!\d)/g, ' '))?.[1] ?? null;
    t = quitar(t, /(?<![a-z0-9])(?:19|20)\d{2}(?:[-/](?:\d{4}|\d{2}))?(?![a-z0-9])/g);
    t = quitar(t, /(?<![a-z0-9-])#?\d{0,4}\/\d{1,4}(?![0-9])/g);

    const suyas = lineasEn(t, LINEAS);
    const deCompetencia = competenciasEn(t);
    const deMarca = lineasEn(t, MARCAS);
    // En Select, Mosaic u Optic, "Prizm" es el acabado y no la colección.
    const sobran = suyas.filter((l) => !lineas.includes(l) && !(l === 'prizm' && suyas.some((s) => lineas.includes(s))));
    const faltan = obligatorias.filter((l) => !suyas.includes(l));
    const otraMarca = marcas.length > 0 && deMarca.length > 0 && !deMarca.some((m) => marcas.includes(m));

    const conGato = [...t.matchAll(/#\s?([a-z0-9][a-z0-9-]*)/g)].map((m) => juntar(m[1]));
    const sueltos = t.split(/[\s#]+/).map(juntar).filter(Boolean);
    const varianteDe = (n) => numero && n.startsWith(numero) && /^[a-z]$/.test(n.slice(numero.length));
    const candidatos = conGato.length ? conGato : sueltos;
    const esSuNumero = candidatos.includes(numero) || (conLetras && sueltos.includes(numero));
    const letra = !esSuNumero && candidatos.find(varianteDe);
    const hayOtro = conGato.length > 0 || (conLetras && sueltos.some((s) => /\d/.test(s) && /[a-z]/.test(s) && s.length > 3));

    let limpio = EN_ESPANOL.reduce((x, [es, en]) => x.replace(es, en), quitar(t, nombres));
    limpio = quitar(limpio, NO_ES_VERSION);
    const esLote = quitar(limpio, palabras('draft picks?|trading cards|sports cards|fast break|choice')).search(LOTE) >= 0;
    for (const l of [...suyas.filter((s) => s !== 'prizm'), ...MARCAS]) limpio = quitar(limpio, palabras(l));
    let version = versionDe(limpio, { ...opciones, tiraje });
    if (letra && letra.slice(-1) !== 'a' && !version.includes('Variación')) version = `${version} Variación`.trim();

    let aviso = null;
    if (!apellidoOk) aviso = 'Es de otro jugador';
    else if (limpio.search(FALSA) >= 0) aviso = 'Reimpresión o no oficial';
    else if (esLote) aviso = 'Parece lote o para elegir';
    else if (suAnio && !deAnio.length) aviso = 'No dice el año';
    else if (suAnio && !deAnio.some((a) => mismoAnio(a, suAnio))) aviso = 'Es de otro año';
    else if (numero && !esSuNumero && !letra) aviso = hayOtro ? 'Es otro número' : 'No dice el número';
    else if (sobran.length || otraMarca) aviso = 'Es de otra colección';
    else if (competencias.length && deCompetencia.length && !deCompetencia.some((c) => competencias.includes(c))) aviso = 'Es de otra colección';
    else if (faltan.length && !conLetras) aviso = 'No dice la colección';
    else if (!lineas.length && marcas.length && !deMarca.length) aviso = 'No dice la colección';
    else if (limpio.search(CON_DANO) >= 0) aviso = 'Tiene daños';
    else if (calificada === true && !nota) aviso = 'No dice la calificación';
    else if (calificada === false && nota) aviso = 'No queda claro si está calificada';
    return { version, nota: calificada === false ? null : nota, aviso };
  };
}

/** Versión que dijo la IA (o Pablo), escrita igual que las de los anuncios para poder compararlas. */
export function versionDeTarjeta(tarjeta) {
  const lineas = lineasEn(unificar(texto(tarjeta.coleccion)), LINEAS);
  const conLetras = /[a-z]/i.test(tarjeta.numero ?? '');
  let t = EN_ESPANOL.reduce((x, [es, en]) => x.replace(es, en), unificar(texto(tarjeta.version)));
  for (const l of lineas.filter((s) => s !== 'prizm')) t = quitar(t, palabras(l));
  return versionDe(`${t}${tarjeta.autografo ? ' auto ' : ''}${tarjeta.reliquia ? ' patch ' : ''}`, {
    lineas,
    tiraje: /\/?(\d{1,4})$/.exec(String(tarjeta.numerada ?? '').trim())?.[1] ?? null,
    sinAutografo: conLetras,
    sinTela: conLetras,
  });
}

// ---------- Identificar por foto ----------

const PREGUNTA = (n) => `${n > 1 ? `Las ${n} fotos son de la MISMA tarjeta deportiva coleccionable (frente y reverso).` : 'La foto es de una tarjeta deportiva coleccionable.'} Identificala leyendo lo que trae impreso.
- leido: textos impresos utiles tal como se leen: numero de tarjeta, renglon de copyright con el ano, nombre de la coleccion, numeracion como 12/99 y etiqueta de la calificadora.
- jugador: solo el nombre completo, sin equipo ni deporte ("LeBron James"). Si son varios, separados con coma.
- equipo: equipo o pais.
- deporte: en espanol.
- anio: temporada de la coleccion ("2022", "2019-20"). Sale del copyright del reverso o de la etiqueta de la calificadora; las estadisticas suelen ser del ano anterior.
- coleccion: marca y nombre con que se vende, en ingles y sin ano ("Panini Prizm", "Topps Update", "Topps Chrome UEFA Club Competitions").
- numero: el numero de tarjeta impreso, sin # ("280", "US166", "CPA-LB"). No es el numero de la camiseta ni la numeracion 12/99. Vacio si no se ve.
- version: solo si se nota que NO es la normal: el color o acabado con que se vende ("Silver", "Green Mosaic", "Refractor"). Vacio si es la normal o no se sabe.
- numerada: el tiraje si trae numeracion impresa ("/99"). Vacio si no.
- autografo, reliquia (trae pedazo de tela), novato (logo RC o Rookie).
- calificadora y calificacion: solo si esta en funda rigida con etiqueta (PSA, BGS, SGC, CGC) y la nota ("10"). Vacios si no.
- candidatos: otras versiones o colecciones posibles si no se distingue.
- confianza de 0 a 1.
No adivines ni inventes texto que no se lee. Si no es una tarjeta deportiva, deja jugador y coleccion vacios. Responde SOLO JSON, sin explicaciones: {"leido":[],"jugador":"","equipo":"","deporte":"","anio":"","coleccion":"","numero":"","version":"","numerada":"","autografo":false,"reliquia":false,"novato":false,"calificadora":"","calificacion":"","candidatos":[],"confianza":0}`;

const TEXTO = { type: 'STRING' };
const BOOLEANO = { type: 'BOOLEAN' };
const CAMPOS = {
  leido: { type: 'ARRAY', items: TEXTO },
  jugador: TEXTO,
  equipo: TEXTO,
  deporte: TEXTO,
  anio: TEXTO,
  coleccion: TEXTO,
  numero: TEXTO,
  version: TEXTO,
  numerada: TEXTO,
  autografo: BOOLEANO,
  reliquia: BOOLEANO,
  novato: BOOLEANO,
  calificadora: TEXTO,
  calificacion: TEXTO,
  candidatos: { type: 'ARRAY', items: TEXTO },
  confianza: { type: 'NUMBER' },
};

const VACIO = /^(n\/?a|null|none|ninguno|no|unknown|desconocid[ao]|-+)$/i;
const limpio = (t) => {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return VACIO.test(s) ? '' : s;
};

/** Valida lo que contestó la IA. { tarjeta: null } si no es una tarjeta deportiva; null si no se entiende. */
export function leerTarjeta(respuesta) {
  const o = objetoDe(respuesta);
  if (!o) return null;
  const tarjeta = aTarjeta(o);
  return { tarjeta: tarjeta?.coleccion ? tarjeta : null };
}

/** null si no dice de quién es. */
function aTarjeta(o) {
  // El respaldo a veces junta "Zion Williamson, Pelicans, Baloncesto": si termina en un deporte, solo vale lo primero.
  const jugador = limpio(o.jugador).replace(/\s*[,.;|/-]\s.*(?:f[uú]tbol(?: americano)?|b[aá]squet\w*|baloncesto|b[eé]isbol|hockey|soccer|football|basketball|baseball|ufc|boxeo|tenis|golf|automovilismo)\.?$/i, '');
  const coleccion = limpio(o.coleccion).replace(/\b(?:19|20)\d{2}(?:[-/]\d{2,4})?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!jugador) return null;
  const a = anios(limpio(o.anio))[0];
  const tarjeta = {
    jugador,
    equipo: limpio(o.equipo),
    deporte: limpio(o.deporte),
    anio: !a ? '' : a.a > a.de ? `${a.de}-${String(a.a % 100).padStart(2, '0')}` : String(a.de),
    coleccion,
    numero: limpio(o.numero).replace(/^(?:#|no\.?\s)\s*/i, '').slice(0, 12),
    autografo: o.autografo === true,
    reliquia: o.reliquia === true,
    novato: o.novato === true,
    nota: notaEn(`${limpio(o.calificadora)} ${limpio(o.calificacion)}`),
  };
  return { ...tarjeta, version: versionDeTarjeta({ ...tarjeta, version: limpio(o.version), numerada: limpio(o.numerada) }) };
}

const TARJETA = {
  version: 'tarjeta2', // cambia si cambia la pregunta o la forma de la respuesta
  pregunta: (fotos) => PREGUNTA(fotos.length),
  esquema: () => ({ type: 'OBJECT', required: Object.keys(CAMPOS), properties: CAMPOS }),
  leer: leerTarjeta,
};

// Cámara en vivo: varias tarjetas en una foto, unas por el frente y otras por el reverso.
const PREGUNTA_VARIAS = `La foto muestra una o varias tarjetas deportivas coleccionables, unas por el frente y otras por el reverso. Para CADA tarjeta lee lo que trae impreso:
- lado: "reverso" si trae estadisticas, biografia, el renglon de copyright o el numero de tarjeta en una esquina, aunque tambien traiga foto. Si no, "frente".
- jugador: solo el nombre completo, sin equipo ni deporte. Si son varios, maximo 3, separados con coma.
- numero: el numero de tarjeta impreso en el reverso o en la etiqueta de la calificadora, sin # ("280", "US166", "CPA-LB"). NO es el numero de la camiseta ni la numeracion 12/99. En el frente casi nunca viene: deja "".
- anio: temporada de la coleccion ("2022", "2019-20"). Solo si se lee en el copyright del reverso o en la etiqueta de la calificadora; las estadisticas suelen ser del ano anterior. Si no se lee, "".
- coleccion: marca y nombre con que se vende, en ingles y sin ano ("Panini Prizm", "Topps Update", "Topps Chrome UEFA Club Competitions"). "" si no se sabe.
- version: solo si se nota que NO es la normal: el color o acabado con que se vende ("Silver", "Green Mosaic", "Refractor"). "" si es la normal o no se sabe.
- numerada: el tiraje si trae numeracion impresa ("/99"). "" si no.
- autografo, reliquia (trae pedazo de tela).
- calificadora: solo si esta en funda rigida de PSA, BGS, SGC o CGC. "" si no.
- calificacion: la nota que se lee en la etiqueta del frente ("10"). Por atras no viene: deja "".
- recuadro: [ymin,xmin,ymax,xmax] de la tarjeta completa, de 0 a 1000.
No adivines ni inventes texto que no se lee. Si no hay tarjetas deportivas, responde la lista vacia.
Responde SOLO JSON: {"tarjetas":[{"lado":"","jugador":"","numero":"","anio":"","coleccion":"","version":"","numerada":"","autografo":false,"reliquia":false,"calificadora":"","calificacion":"","recuadro":[0,0,0,0]}]}`;
const { leido, equipo, deporte, novato, candidatos, confianza, ...CAMPOS_COMUNES } = CAMPOS;
const CAMPOS_VARIAS = { lado: TEXTO, ...CAMPOS_COMUNES, recuadro: { type: 'ARRAY', items: { type: 'INTEGER' }, minItems: 4, maxItems: 4 } };

/**
 * Lo que se vio de cada tarjeta. Medido con fotos reales: por el frente la IA inventa el año, y por atrás de la funda,
 * la calificación; eso se quita aquí. El número solo se lee en el reverso o en la etiqueta de la funda.
 */
export function leerVarias(respuesta) {
  const lista = listaDe(respuesta);
  return (
    lista &&
    lista
      .map((o) => {
        const tarjeta = aTarjeta(o);
        if (!tarjeta) return null;
        const enFunda = Boolean(limpio(o.calificadora));
        const atras = normalizar(o.lado).startsWith('rev') || (Boolean(tarjeta.numero) && !enFunda);
        // "PSA Authentic Auto 10" califica la firma, no la tarjeta.
        const nota = atras || /auth/i.test(`${o.calificadora} ${o.calificacion}`) ? null : tarjeta.nota;
        const seLee = atras || (enFunda && Boolean(tarjeta.numero));
        const { equipo: _, deporte: __, novato: ___, ...suya } = tarjeta;
        return { ...suya, nota, anio: seLee ? tarjeta.anio : '', lado: atras ? 'reverso' : 'frente', enFunda, recuadro: recuadroDe(o.recuadro) };
      })
      .filter(Boolean)
      .slice(0, 12)
  );
}

const TARJETAS = {
  version: 'tarjeta-varias1',
  pregunta: () => PREGUNTA_VARIAS,
  esquema: () => ({ type: 'OBJECT', required: ['tarjetas'], properties: { tarjetas: { type: 'ARRAY', items: { type: 'OBJECT', required: Object.keys(CAMPOS_VARIAS), properties: CAMPOS_VARIAS } } } }),
  leer: leerVarias,
  mientras: (env) => usoDeHoy(env).catch(() => null),
  maximo: 2400,
};

/**
 * POST /api/deportivas (fotos del frente y reverso) → { tarjeta | null }. Siempre es aproximado.
 * Con `?varias=1` (cámara en vivo) → { tarjetas: [{ …, lado, enFunda, recuadro }], uso }.
 */
export async function identificarDeportiva(request, env) {
  if (new URL(request.url).searchParams.has('varias')) {
    const r = await verFotos(request, env, TARJETAS);
    return r.error ?? json({ ok: true, tarjetas: r.valor, proveedor: r.proveedor, cache: r.cache, uso: sumarUso(await r.mientras, r.usos) });
  }
  const r = await verFotos(request, env, TARJETA);
  return r.error ?? json({ ok: true, tarjeta: r.valor.tarjeta, proveedor: r.proveedor, cache: r.cache });
}

// ---------- Precios ----------

/**
 * Búsqueda para eBay. El año va entre paréntesis (varias formas de escribirlo) y no es adorno: con comprador
 * en México eBay "traduce" la búsqueda y casi no regresa nada; con paréntesis la respeta.
 */
export function consultaEbay(tarjeta) {
  const a = anios(tarjeta.anio)[0];
  const corto = (n) => String(n % 100).padStart(2, '0');
  const deAnio = !a
    ? null
    : a.a > a.de
      ? [a.de, `${a.de}-${corto(a.a)}`, a.a]
      : [a.de, `${a.de}-${corto(a.de + 1)}`, `${a.de - 1}-${corto(a.de)}`];
  const coleccion = unificar(texto(tarjeta.coleccion));
  const lineas = lineasEn(coleccion, LINEAS).filter((l, _, todas) => !(l === 'donruss' && todas.includes('optic')));
  const apellido = apellidos(tarjeta.jugador)[0] ?? '';
  const resto = [...(lineas.length ? lineas : lineasEn(coleccion, MARCAS)), tarjeta.numero].filter(Boolean).join(' ');
  return `${deAnio ? `(${deAnio.join(',')}) ${apellido}` : `(${apellido})`} ${resto}`.replace(/\s+/g, ' ').trim();
}

const rangoDe = (precios) =>
  precios.length >= MINIMO ? { min: Math.min(...precios), mediana: Math.round(mediana(precios)), max: Math.max(...precios) } : null;

/** Separa los anuncios por versión y calificación y marca los precios fuera de lo normal dentro de cada grupo. */
export function agrupar(ofertas) {
  const grupos = new Map();
  for (const o of ofertas) {
    if (o.aviso) continue;
    const clave = `${o.version}|${o.nota ?? ''}`;
    if (!grupos.has(clave)) grupos.set(clave, { version: o.version, nota: o.nota, suyas: [] });
    grupos.get(clave).suyas.push(o);
  }
  return [...grupos.values()].map(({ version, nota, suyas }) => {
    if (suyas.length >= MINIMO) {
      const m = mediana(suyas.map((o) => o.precio));
      for (const o of suyas) {
        if (o.precio < m * 0.35) o.aviso = 'Precio muy bajo';
        else if (o.precio > m * 2.5) o.aviso = 'Precio muy alto';
      }
    }
    const cuentan = suyas.filter((o) => !o.aviso).map((o) => o.precio);
    return { version, nota, n: cuentan.length, rango: rangoDe(cuentan) };
  });
}

// GET /api/deportivas?jugador=&anio=&coleccion=&numero=&autografo=1&reliquia=1
export async function preciosDeportivas(env, url) {
  if (!env.EBAY_CLIENT_ID || !env.EBAY_CLIENT_SECRET) return json(FALTAN_LLAVES, 500);
  const dato = (k, n = 60) => (url.searchParams.get(k) || '').replace(/[()"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const tarjeta = {
    jugador: dato('jugador'),
    anio: dato('anio', 9),
    coleccion: dato('coleccion', 80),
    numero: dato('numero', 12).replace(/^#\s*/, ''),
    autografo: dato('autografo') === '1',
    reliquia: dato('reliquia') === '1',
  };
  if (!apellidos(tarjeta.jugador).length) return json({ ok: false, error: 'Falta el nombre del jugador' }, 400);
  if (!anios(tarjeta.anio).length) return json({ ok: false, error: 'Falta el año de la tarjeta (por ejemplo 2022 o 2019-20)' }, 400);
  if (!tarjeta.coleccion) return json({ ok: false, error: 'Falta la colección (por ejemplo Panini Prizm)' }, 400);
  if (!tarjeta.numero) return json({ ok: false, error: 'Falta el número de la tarjeta. Casi siempre viene en el reverso.' }, 400);

  const clave = `${VERSION}:${normalizar(Object.values(tarjeta).join('|'))}`;
  const guardado = await env.CACHE?.get(clave, 'json');
  if (guardado) return json({ ...guardado, cache: true });

  // En inglés: si no, eBay traduce parte de los títulos ("Rosa Prizm") y no se reconoce la versión.
  const d = await buscarEnEbay(env, { q: consultaEbay(tarjeta), category_ids: CATEGORIA, limit: '200', filter: 'buyingOptions:{FIXED_PRICE}' }, 'en-US');
  if (!d) return json({ ok: false, error: 'eBay no respondió. Intenta de nuevo.' }, 502);

  const leer = lector(tarjeta);
  const vistos = new Set();
  const ofertas = (d.itemSummaries || [])
    .map((i) => {
      const p = i.price || {};
      const precio = Number(p.value);
      if (!(precio > 0) || p.currency !== 'MXN' || !i.itemWebUrl || vistos.has(i.itemId)) return null;
      vistos.add(i.itemId);
      const titulo = String(i.title || '').trim();
      const envio = i.shippingOptions?.[0]?.shippingCost;
      return {
        titulo,
        precio: Math.round(precio),
        dolares: p.convertedFromCurrency === 'USD' ? Number(p.convertedFromValue) : null,
        envio: envio?.currency === 'MXN' ? Math.round(Number(envio.value)) : null,
        pais: i.itemLocation?.country || null,
        link: i.itemWebUrl,
        imagen: i.image?.imageUrl?.replace(/^http:/, 'https:') || null,
        ...leer(titulo, i.conditionId === '2750' ? true : i.conditionId === '4000' ? false : null),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.precio - b.precio);

  const grupos = agrupar(ofertas);
  const porVersion = new Map();
  for (const g of grupos) porVersion.set(g.version, (porVersion.get(g.version) ?? 0) + g.n);
  const conDolares = ofertas.find((o) => o.dolares > 0);
  const respuesta = {
    ok: true,
    tarjeta,
    // La normal primero; las demás, de la más anunciada a la menos.
    versiones: [...porVersion].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => (a.nombre ? 1 : 0) - (b.nombre ? 1 : 0) || b.n - a.n),
    grupos,
    ofertas: [...ofertas.filter((o) => !o.aviso), ...ofertas.filter((o) => o.aviso)],
    tipoCambio: conDolares ? Math.round((conDolares.precio / conDolares.dolares) * 100) / 100 : null,
    fuente: 'eBay: anuncios activos (precio que piden, convertido a pesos por eBay)',
    fecha: new Date().toISOString(),
  };
  if (ofertas.length) await env.CACHE?.put(clave, JSON.stringify(respuesta), { expirationTtl: CACHE_SEGUNDOS });
  return json({ ...respuesta, cache: false });
}
