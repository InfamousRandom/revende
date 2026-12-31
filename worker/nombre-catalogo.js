// Con qué nombre corto se guarda y se busca lo que un catálogo (Mercado Libre o UPCitemdb) dice de un código de barras. A veces el
// catálogo trae otro artículo: por eso, si hay quien venda ese código en eBay, el nombre tiene que coincidir con lo que dicen ahí.
import { analizar, busquedaCorta, comparador, esConsola, esGenerico, limpiar, noEsElArticulo, DEL_FABRICANTE, numeroDe, OTRA_VERSION, sinNumeroDeParte, TIPOS, traeNumero } from './coincide.js';
import { articuloEnComun, DESCRIBE, esMedida, JUEGOS, loQueDistingue, masComun, SE_USA_CON_OTRO, tipicos, VARIANTES, VERSIONES } from './nombre-comun.js';
import { normalizar } from './util.js';

const MITAD = 0.5; // parte de los anuncios de ese código que deben ser del artículo que dice el catálogo
const CASI_TODOS = 0.6;

const CONSOLA = /\b(?:nintendo )?switch(?: 2\b)?(?! sports)|\bplay ?station ?[1-5]\b|\bps ?[1-5]\b|\bxbox (?:one|360|series [xs](?: ?[|/] ?s)?)\b|\b(?:nintendo )?(?:3ds|wii(?: u)?)\b/i;
const EMPIEZA_CON_CONSOLA = new RegExp(`^(?:(?:video ?)?juegos? (?:multimedia )?(?:f[ií]sico )?(?:para |de )?)?(?:(?:${CONSOLA.source})[\\s:–-]+)?`, 'i');
// Lo que queda al final del título al quitarle la consola: "Elden Ring Standard", "Metroid Prime - Juego físico para".
const FORMATO = /(?:\s|[-–:.,|([+]|\b(?:standard(?: edition)?|edici[oó]n est[aá]ndar|est[aá]ndar|(?:juego |medi[oa] )?f[ií]sic[oa]|en disco|cross-gen|espa[ñn]ol|sony|microsoft|para|for)\b)+$/i;

/** "Videojuego Ps5 Gran Turismo 7 Edición Estándar Físico" → "Gran Turismo 7". */
function tituloDeJuego(texto) {
  const sin = texto.replace(EMPIEZA_CON_CONSOLA, '').replace(/\s*[[(].*$/, '');
  const donde = sin.search(CONSOLA);
  return (donde > 0 ? sin.slice(0, donde) : sin).replace(FORMATO, '').trim();
}

function nombreDeConsola(texto) {
  const c = normalizar(CONSOLA.exec(texto ?? '')?.[0] ?? (/^switch|^xbox|^play/i.test(texto ?? '') ? texto : ''));
  const numero = /(?:station|ps) ?(\d)/.exec(c)?.[1];
  if (numero) return `PlayStation ${numero}`;
  if (/switch/.test(c)) return /2/.test(c) ? 'Nintendo Switch 2' : 'Nintendo Switch';
  return /^xbox (one|360)/.test(c) ? `Xbox ${c.includes('360') ? '360' : 'One'}` : /^xbox s/.test(c) ? 'Xbox Series X' : c ? c.toUpperCase() : null;
}

/** El nombre del juego y para qué consola es. Si el catálogo se contradice, se dan las dos formas y decide lo que se anuncia. */
function opcionesDeJuego({ nombre, juego, consola }) {
  const edicion = /([a-z\u00c0-\u024f’']+) edition\b/i.exec(nombre)?.[1];
  const conEdicion = (t) => (edicion && !/^standard$/i.test(edicion) && !normalizar(t).includes(normalizar(edicion)) ? `${t} ${edicion} Edition` : t);
  const consolas = [...new Set([nombreDeConsola(nombre), nombreDeConsola(consola)])].filter(Boolean);
  const titulos = [juego && conEdicion(tituloDeJuego(juego)), tituloDeJuego(nombre)].filter((t) => t?.length > 2);
  return titulos.flatMap((t) => (consolas.length ? consolas.map((c) => `${t.slice(0, 70)} ${c}`) : [t.slice(0, 80)]));
}

/** Une sin repetir palabras: "FIRE 7 KIDS" y "7" → "FIRE 7 KIDS". */
function unir(...partes) {
  const vistas = new Set();
  return partes.flatMap((p) => (p ?? '').split(/\s+/)).filter((p) => p && !vistas.has(normalizar(p)) && vistas.add(normalizar(p))).join(' ');
}

// Lo que no ayuda a encontrarlo, y lo que viene después de decir qué es.
const LO_DESCRIBE =
  /(?<![\w-])(?:ssd|hdd|nvme|pcie(?: ?gen ?\d)?|m\.2|ram|g?ddr\d\w*|r?dimm|uhs-i+|litio(?:-ion)?|li-ion|fhd|qhd|full hd|lcd|\d[.,]\d+ ?pulg\w*|nfc|tws|a?nc|p\/\w+|ed|(?:over|in|on)-ear|(?<=(?:negr[oa]|blanc[oa]|gris|azul|roj[oa]|verde) )mate|\d+k? ?dpi|dpi|[1-3]\dk|[257]\.1|2\.5|\d{1,2} (?:en 1|botones|teclas|velocidades)|by dr\.? dre|pack|externo|interno|inal[aá]mbric[oa]s?|bluetooth|gamer|port[aá]til(?:es)?|profesional|standard|est[aá]ndar|caballero|dama|unisex|tcg|financier[ao]|cient[ií]fic[ao]|(?:1(?:ra|era|st|ª)|primera) gen(?:eraci[oó]n)?|(?:[a-z]\d){3}|\d{2,3} ?%|(?<!mr\.? )coffee(?: and espresso)?(?: (?:maker|machine))?(?: (?:by|with)\b.*)?)(?![\w-])|["®™©]/gi;
const LO_QUE_TRAE = /\s(?:sin|incluye|incl|s[oó]lo|original|cancelaci[oó]n|control (?:con|de|por))\b.*$/i;
const ANTES_DE_LA_MARCA = /^(?:(?:wireless|digital|[oó]ptic[oa]|gaming|electr[oó]nic[oa])\s+)+/i;
const AL_FINAL = /^(?:barra|medidor|calculadora|cientifica|robot|cuerpo|(?:ax|ac|be)\d{4}|wifi\d?)$/;
// "Funda iPhone 13" con modelo "iPhone 13": el modelo es del aparato, no de lo que se vende.
const PARA_OTRO =
  /\b(?:fundas?|estuches?|carcasas?|correas?|micas?|protector(?:es)?|cubiertas?|soportes?|repuestos?|refacci[oó]n(?:es)?|cases?|covers?|straps?|bater[ií]as?|cables?|cargador(?:es)?|chargers?)\b/i;
const CONTROL = /\b(?:control(?:es)?|mandos?|controllers?)\b/i;
const esParaOtro = (t) => PARA_OTRO.test(t) || CONTROL.test(t.split(' ').slice(0, 3).join(' '));
// Lo que se usa con otro aparato, como lo dicen el catálogo y los anuncios. Vale la que se dice primero.
const CLASES = {
  Cargador: /\bcarg(?:ador|a\b)|\bcharg|\bdock/i,
  Funda: /\b(?:fundas?|estuches?|carcasas?|cubiertas?|capas?|cases?|covers?|skins?)\b/i,
  Control: /\b(?:control|mando|remote|gamepad|joy-?con)/i,
  Correa: /\b(?:correas?|straps?|bands?)\b/i,
  Mica: /\b(?:micas?|protector|protectors)\b/i,
  Cable: /\bcables?\b/i,
  Batería: /\bbater[ií]as?\b|\bbatter(?:y|ies)\b/i,
};
function claseDe(texto) {
  const donde = Object.entries(CLASES).map(([clase, r]) => ({ clase, i: texto.search(r) })).filter((c) => c.i >= 0);
  return donde.sort((a, b) => a.i - b.i)[0]?.clase ?? null;
}
const GUARDA_DATOS = /\b(?:tarjeta|memoria|disco|ssd|micro ?sd|usb)\b/i;
const A_LA_MEDIDA = /^(?:\S+ ){0,3}(?:fundas?|estuches?|carcasas?|correas?|micas?|protector(?:es)?|cubiertas?|capas?|cases?)\b/i; // hay que decir para qué es
const SIN_MARCA = /^gen[eé]ric|^sin marca|^unbranded/i;

const limpio = (t) =>
  (t ?? '')
    .replace(/\bairpods 4(?:(?:ta|th|ª)? gen\S*)?(?=.*(?:\banc\b|noise cancel|cancelaci))/i, 'AirPods 4-ANC') // valen más que los otros
    .replace(/\bcontrolador(?:es)?(?: de (?:video)?juegos?)?\b/gi, 'Control')
    .replace(/(\d)(?:ra|da|ta|ma|va|na|st|nd|rd|th|ª) gen(?:eraci[oó]n|eration)?\b/gi, '$1ª generación')
    .replace(/\bcolour\b/gi, 'Color').replace(/\bGPS ?[+y] ?cel(?:l?ular)\b/gi, 'Cellular').replace(/(?<=\b(?!alexa|disney)[a-z]{4,})\+(?=\s|$)/gi, ' Plus').replace(/(\d) (mm|gb|tb|mah|w|v|hz)\b/gi, '$1$2').replace(LO_DESCRIBE, ' ').replace(LO_QUE_TRAE, '').replace(/(?<=AirPods 4)-/, ' ').replace(/\s+/g, ' ').trim();
const propiasDe = (t) => analizar(t).orden;
const distingue = (p) => (/\d/.test(p) && !/^m1[28]$/.test(p)) || VARIANTES.has(p) || /^(x|s|sl|nano|tkl)$/.test(p); // Milwaukee "M12" es la batería
const loDescribe = (p) => DESCRIBE.has(p) || /^(health|tracker|resistente)$/.test(p);

/** Lo que dice el nombre: "Consola Nintendo Switch Oled Blanco 64gb 4gb Ram Portátil" → "Consola Nintendo Switch Oled". */
function delNombre(nombre, marca) {
  const primera = normalizar(marca).split(' ')[0];
  // Si el modelo va antes de la marca ("Stream Deck Mk.2 Elgato"), se empieza por el modelo.
  const antes = primera ? nombre.slice(0, Math.max(0, normalizar(nombre).indexOf(primera))) : '';
  const deMarca = propiasDe(antes).some((p) => /[a-z]\d|\d[a-z]|^\d$/.test(p)) ? null : busquedaCorta(nombre, marca);
  const corta = deMarca ?? busquedaCorta(nombre, null);
  if (!corta) return null;
  const p = corta.replace(ANTES_DE_LA_MARCA, '').split(' ');
  // "Google Pixel 7a Teléfono Celular", "Parlante Bose Soundlink Micro bocina": ya se sabe qué es.
  const sobra = (t) => TIPOS.has(limpiar(t)) || AL_FINAL.test(limpiar(t));
  while (/^(?:wi-?fi\d?|-)$/i.test(p.at(-1))) p.pop();
  while (p.length > 2 && sobra(p.at(-1)) && (traeNumero(p.slice(0, -1).join(' ')) || (TIPOS.has(limpiar(p[0])) && propiasDe(p.join(' ')).length > 2))) p.pop();
  if (primera && !deMarca && !normalizar(corta).includes(primera)) p.push(marca);
  return p.join(' ');
}

/** Lo que dicen los datos del catálogo: "Fitbit", "Smartband Charge 6" → "Fitbit Charge 6"; null si no ayudan. */
function delModelo(nombre, marca, linea, modelo) {
  if (!marca || /^no |gen[eé]ric|^\d*(?:ra|da|º|ª)? ?gen\b/i.test(modelo ?? '')) return null;
  const junto = propiasDe(nombre).join('');
  const esta = (p) => /^generaci[oó]n$/i.test(p) || propiasDe(p).every((c) => junto.includes(c));
  const utiles = (t) => limpio((t ?? '').replace(/\(.*?\)/g, ' ')).split(' ').filter((p) => p && !DEL_FABRICANTE.test(p) && !/^a\d{4}$/i.test(p) && limpiar(p).replace(/\W/g, '').length <= 11);
  const todas = utiles((modelo ?? '').replace(/-\d{2,3}[A-Z]{2,4}$/, '')); // "R7000P-100NAS"
  const dichas = todas.filter(esta);
  const m = (traeNumero(dichas.join(' ')) || propiasDe(dichas.join(' ')).length > 1 ? dichas : todas).join(' ');
  if (!m) return null;
  // De puros números sirve si lo dice el nombre o si completa la línea (Garmin Edge 540); si no, es el del catálogo.
  const l = utiles(linea).join(' ');
  const soloNumero = !/\D/.test(m);
  if (soloNumero && !esta(m) && !(l && m.length <= 4)) return null;
  const conLinea = l && !numeroDe(m) && (soloNumero || esta(l)) && !propiasDe(m).join('').includes(propiasDe(l).join(''));
  const base = conLinea ? unir(l, m) : m;
  return (normalizar(base).includes(normalizar(marca).split(' ')[0]) ? base : `${marca} ${base}`).replace(/\b(\w+) \1\b/gi, '$1');
}

function marcaDe({ marca }) {
  const m = (marca ?? '').replace(/^alexa$/i, 'Amazon').replace(/^playstation$/i, 'Sony').replace(/\s+-\s.*$|,?\s*\b(?:inc|corp|llc|ltd)\b.*$/i, '');
  return !m || SIN_MARCA.test(m) || TIPOS.has(limpiar(m)) ? null : m;
}

/**
 * Formas cortas de decir lo que dice el catálogo, sin cuántas piezas trae; primero la que mejor dice cuál es. Con `dudosas` van
 * también las que podrían ser de otro artículo: solo sirven si las confirman los vendedores.
 */
export function opcionesDe(articulo, dudosas = false) {
  if (articulo.juego !== undefined) return opcionesDeJuego(articulo);
  const piezas = piezasDelCatalogo(articulo);
  const sinPiezas = piezas ? articulo.nombre.replace(PIEZAS, ' ') : articulo.nombre;
  let nombre = limpio(A_LA_MEDIDA.test(sinPiezas) ? sinPiezas.replace(/ (?:de piel )?para (?:la |el )?/i, ' ') : sinPiezas);
  const marca = marcaDe(articulo);
  const set = /lego/i.test(marca) && /\b\d{5}\b/.exec(nombre)?.[0]; // LEGO se busca por su número
  if (set) return [`LEGO ${set}`];

  // El control de Xbox tiene muchos nombres: "Xbox Wireless Controller 2025", "Control Xbox Series X/S/One". El de otra marca es otro.
  if (/^(?:xbox|microsoft)\b/i.test(marca) && /xbox/i.test(`${marca} ${nombre}`) && /^(?:\S+ ){0,3}control\b/i.test(nombre) && !/adapt|360/i.test(nombre)) {
    if (/elite/i.test(nombre)) return [/series? 2/i.test(nombre) ? 'Control Xbox Elite Series 2' : 'Control Xbox Elite'];
    return [/\bone\b/i.test(nombre) && !/series|1914|20[2-9]\d/i.test(nombre) ? 'Control Xbox One' : 'Control Xbox Series X'];
  }
  if (/^roku$/i.test(marca)) nombre = nombre.replace(/\b\d{4}[a-z]{0,2}\b/gi, ' '); // nadie busca un Roku por su número

  let corta = delNombre(nombre, marca);
  const capacidad = [...new Set(nombre.match(/\b(?:\d[tT]b|(?:1[6-9]|[2-9]\d|\d{3,})gb)\b/gi))];
  const importa = GUARDA_DATOS.test(articulo.nombre) || (/tb/i.test(capacidad[0]) && esConsola(corta));
  if (corta && importa && capacidad.length === 1 && !corta.includes(capacidad[0])) corta += ` ${capacidad[0].toUpperCase()}`;
  const conModelo = delModelo(nombre, marca, articulo.linea, piezas ? articulo.modelo?.replace(PIEZAS, ' ') : articulo.modelo);
  const sinParte = corta && sinNumeroDeParte(corta);
  const deMarca = propiasDe(marca);
  const diceCual = (q) => !esGenerico(q) && loQueDistingue(q).some((c) => !deMarca.includes(c)); // "KitchenAid Hand Mixer" no
  const cortas = (numeroDe(corta) ? [corta, sinParte] : [sinParte, corta]).filter((q) => propiasDe(q).length > 1 && diceCual(q));
  const unicas = (lista) => [...new Map(lista.map((q) => [normalizar(q), q])).values()];
  if (!conModelo || !diceCual(conModelo)) return unicas(cortas);
  if (!cortas.length) return [conModelo];

  // ¿Al modelo del catálogo le falta algo de lo que dice el nombre?
  const suyas = propiasDe(conModelo).filter((p) => !deMarca.includes(p));
  const dice = (p, lista) => lista.includes(p) || (p.length > 1 && (lista.join('').includes(p) || lista.some((s) => s.length > 1 && p.includes(s))));
  const delCorto = propiasDe(corta).filter((p) => !deMarca.includes(p));
  const faltan = delCorto.filter((p) => !dice(p, suyas));
  const medida = (t) => /\b\d+(?:[gt]b|k)\b/i.exec(t)?.[0].slice(-1);
  const completo = !faltan.some((p) => distingue(p) || !loDescribe(p)) && (!medida(corta) || Boolean(medida(conModelo)));
  const suNumero = numeroDe(suyas.join(' '));
  const esParte = delCorto.join('').includes(suyas.join('')) || suyas.every((p) => dice(p, delCorto));
  const deOtro = esParaOtro(nombre.split(/ (?:con|para|with|for) /i)[0]) && !PARA_OTRO.test(conModelo) && !CONTROL.test(conModelo) && !/(?=[a-z]*\d)(?=\d*[a-z])[a-z0-9]{4,}/i.test(suyas.join(' '));
  if (deOtro || (esParte && !completo && !suNumero) || (esConsola(conModelo) && !esConsola(corta))) return unicas(dudosas ? [...cortas, conModelo] : cortas);
  // Va primero si concuerda con el nombre y no le falta nada, o si el nombre no dice cuál es.
  const junto = propiasDe(nombre).join('');
  const concuerda = suyas.every((p) => junto.includes(p)) || (suyas.length > 1 && suyas.every((p) => /^\d+$/.test(p) || junto.includes(p))); // "Garmin Edge 540"
  if (concuerda && ((completo && !(esParte && suNumero)) || (suNumero && !esParte))) {
    const alCorto = suyas.filter((p) => !dice(p, delCorto)).some(distingue); // "Tp-link Router Gigabit" es más general que "TP-Link Archer AX55"
    return unicas(alCorto ? [conModelo] : [conModelo, ...cortas]);
  }
  const sinNumero = !traeNumero(corta.replace(/\bm1[28]\b/gi, ''));
  return unicas(sinNumero && (concuerda || suNumero) ? [conModelo, ...cortas] : [...cortas, conModelo]);
}

const PIEZAS = /\b(\d{1,2})[ -]?(?:pack|unidades|piezas|pzas)\b|\b(?:paquete|pack|set) (?:de (\d{1,2})\b|(doble)\b)/gi;
/** Cuántas trae, si es un paquete. En "DJI Osmo Action 4 Pack Estándar" el 4 es del modelo. */
export function piezasDelCatalogo({ nombre, modelo }) {
  const [, a, b, doble] = [...`${nombre} | ${modelo ?? ''}`.matchAll(PIEZAS)][0] ?? [];
  const n = doble ? '2' : (a ?? b);
  return n > 1 && !new RegExp(`[a-z] ${n}$`, 'i').test(modelo ?? '') ? n : null;
}
export const conPiezas = (nombre, piezas) => (piezas && !/ piezas\)$/.test(nombre) ? `${nombre} (${piezas} piezas)` : nombre);

const cuantos = (lista, cumple) => lista.filter(cumple).length;

/**
 * Qué artículo es, si lo que dice el catálogo concuerda con quienes venden ese código: { nombre, marca }, o null si dicen otra
 * cosa. `votantes`: los anuncios; `leido`: lo que da leerVotantes, con un vendedor o más; `fichas`: las de esos anuncios.
 */
export function segunVendedores(dado, votantes, leido, fichas) {
  const { n, titulos, leidos, alcanzan } = leido;
  const articulo = JUEGOS.test(leido.categoria) ? { juego: null, ...dado } : dado;
  const opciones = opcionesDe(articulo, true);
  if (articulo.juego !== undefined) {
    const r = alcanzan && articuloEnComun(leido, [...fichas, ...opciones.map((q) => ({ juego: q, plataforma: nombreDeConsola(q) }))]);
    if (r && apoyoDe(r.nombre, titulos) >= n * MITAD) return r;
    const [mejor] = opciones.map((q) => ({ q, apoyo: apoyoDe(q, titulos) })).filter((o) => o.apoyo >= n * MITAD).sort((a, b) => b.apoyo - a.apoyo);
    return mejor ? { nombre: mejor.q, marca: null } : null;
  }

  // Un paquete no vale lo que uno: el que no dice cuántas trae no contradice; el que dice otra cantidad, sí.
  const delCatalogo = piezasDelCatalogo(articulo);
  const dicen = (p) => cuantos(leidos, (l) => l.piezas === p);
  const piezas = (alcanzan && leidos.map((l) => l.piezas).find((p) => p && dicen(p) >= n * CASI_TODOS)) || delCatalogo;
  if ((delCatalogo && !dicen(delCatalogo)) || (alcanzan && cuantos(leidos, (l) => l.piezas && l.piezas !== piezas) > dicen(piezas))) return null;
  // Tampoco la consola es su control, ni el control su cargador.
  const clase = SE_USA_CON_OTRO.test(leido.categoria) ? masComun(titulos.map(claseDe), n * CASI_TODOS) : null;
  if (clase && claseDe(articulo.nombre) !== clase) return null;
  const listo = (nombre, marca = null) => ({ nombre: conPiezas(nombre, piezas), marca });

  // Las formas del catálogo que concuerdan con los anuncios, con lo que ellos agregan ("11ª generación", "Mini", "Pro").
  const { generacion, versiones, otras, medida } = loQueAgregan(leido);
  const otraCosa = dicenOtraCosa(articulo, leido);
  const [mejor] = opciones
    .map((opcion) => {
      const q = clase && claseDe(opcion) !== clase ? `${clase} ${opcion}` : opcion;
      const g = generacion && !propiasDe(q).includes(generacion) ? `${generacion}ª generación` : null;
      const conVersion = unir(q, versiones);
      const base = apoyoDe(q, titulos, g) < n * MITAD && apoyoDe(conVersion, titulos, g) > apoyoDe(q, titulos, g) ? conVersion : q;
      const suMedida = medida && !propiasDe(q).some((p) => esMedida(p) && p.slice(-1) === medida.slice(-1)) ? medida : null;
      const nombre = comoLoDicen(unir(base, otras, g, suMedida), titulos);
      const conNumero = titulos.map((t) => dicenSuNumero(q, t).length > 0);
      const suNumero = cuantos(conNumero, Boolean);
      const otro = otroNumero(articulo, leidos.filter((_, i) => !conNumero[i]));
      const apoyo = apoyoDe(base, titulos, g);
      return { nombre, apoyo, numero: suNumero > otro, segura: !otraCosa && apoyo > otro && apoyo >= deOtraVersion(nombre, titulos) };
    })
    .filter(({ numero, apoyo, segura }) => numero || apoyo >= n * MITAD || segura)
    .sort((a, b) => b.numero - a.numero || traeNumero(b.nombre) - traeNumero(a.nombre) || (b.apoyo >= n * MITAD) - (a.apoyo >= n * MITAD));
  if (mejor?.numero) return listo(mejor.nombre);

  if (alcanzan) {
    // El modelo del catálogo cuenta como el de una ficha más, si los vendedores dicen todas sus palabras.
    const marca = marcaDe(articulo);
    const dicha = (p) => p.claves.every((c) => leido.parte(c) >= CASI_TODOS);
    const fichaDe = (texto) => {
      const lista = leido.leerTexto(limpio(texto)).flat().filter((p) => p.claves.length);
      return lista.every((p) => dicha(p) || /\d/.test(p.texto)) ? { marca, modelo: lista.filter(dicha).map((p) => p.texto).join(' ') } : null;
    };
    const r = articuloEnComun(leido, [...fichas, ...[articulo.modelo, unir(articulo.linea, articulo.modelo)].map(fichaDe).filter(Boolean)]);
    const [suyas, delMejor] = [r, mejor].map((o) => propiasDe(o?.nombre));
    const seQueda = mejor?.apoyo >= n * MITAD && (clase || / ANC$/.test(mejor.nombre)); // "Control Xbox Series X", "AirPods 4 ANC"
    if (r && !seQueda && suyas.join('') !== delMejor.join('') && delMejor.every((p) => !/\d/.test(p) || suyas.join('').includes(p))) return listo(r.nombre, r.marca);
  }
  if (mejor) return listo(conLoQueSigue(mejor.nombre, articulo.nombre, leido));
  // El catálogo dice otra cosa, pero la marca sí concuerda.
  const r = loDeTodos(articulo, votantes, leido);
  return r ? listo(r.nombre, r.marca) : null;
}

/** Lo que casi todos los vendedores ponen, si también dicen la marca del catálogo; null si no dice cuál es. */
function loDeTodos(articulo, votantes, leido) {
  const { n, titulos, alcanzan } = leido;
  const marca = marcaDe(articulo);
  const laDicen = marca && cuantos(titulos, (t) => normalizar(t).includes(normalizar(marca))) >= n * CASI_TODOS;
  if (!alcanzan || !laDicen || SE_USA_CON_OTRO.test(leido.categoria)) return null;
  const titulo = tipicos(votantes, leido)[0].titulo.replace(/\b\d+[ -]?pack\b/gi, ' ');
  const comunes = leido.leerTexto(titulo).flat().filter((p) => p.claves.length && p.claves.every((c) => leido.parte(c) >= CASI_TODOS));
  const dicenCual = comunes.some((p) => /[a-z]{3}/i.test(p.texto) && p.claves.some((c) => !VARIANTES.has(c) && c !== 'digital' && !propiasDe(marca).includes(c)));
  return dicenCual ? articuloEnComun(leido, [{ marca, modelo: comunes.map((p) => p.texto).join(' ') }]) : null;
}

/** ¿Lo que dice el catálogo es ese artículo? A veces, el código que tiene es de otro. */
export const esEse = (articulo, nombre) =>
  !noEsElArticulo(comparador(nombre)(articulo.nombre)) || opcionesDe(articulo, true).some((q) => !noEsElArticulo(comparador(q)(nombre)));

/** Le suma lo que el catálogo pone enseguida, si casi todos los vendedores también lo dicen: "Elite Trainer Box" → "… Box Scarlet". */
function conLoQueSigue(q, nombre, { leerTexto, parte }) {
  const p = limpio(nombre).split(' ');
  const donde = p.findLastIndex((x) => normalizar(x) === normalizar(q.split(' ').at(-1)));
  const fin = donde < 0 ? 0 : p.findIndex((x, i) => i > donde && !leerTexto(x).flat().some((y) => y.claves.length && y.claves.every((c) => parte(c) >= CASI_TODOS)));
  return unir(q, ...(donde < 0 ? [] : p.slice(donde + 1, fin < 0 ? undefined : fin)));
}

/** Cuántos de esos títulos son de ese artículo, digan o no su generación. */
function apoyoDe(q, titulos, generacion = null) {
  const comparan = [q, generacion && `${q} ${generacion}`].filter(Boolean).map(comparador);
  return cuantos(titulos, (t) => comparan.some((comparar) => !noEsElArticulo(comparar(t))));
}
function deOtraVersion(q, titulos) {
  const comparar = comparador(q);
  return cuantos(titulos, (t) => comparar(t) === OTRA_VERSION);
}

/**
 * Lo que ponen los vendedores: la generación (no la ponen todos), las versiones ("Mini", "Pro"), otras que siempre hay que decir
 * ("Cellular") y la medida ("44mm", "1TB").
 */
function loQueAgregan({ n, leidos, parte }) {
  const dicen = (v) => n > 1 && v.split(' ').every((c) => cuantos(leidos, (l) => l.suyas.has(c)) >= n * CASI_TODOS);
  const conMayuscula = (lista) => lista.map((v) => v.replace(/(?<=^| )./g, (l) => l.toUpperCase())).join(' ');
  const medida = [...new Set(leidos.flatMap((l) => [...l.dichas]))].find((c) => esMedida(c) && parte(c) >= CASI_TODOS);
  const dichas = leidos.map((l) => l.generacion).filter(Boolean);
  const [mas] = dichas.toSorted((a, b) => cuantos(dichas, (g) => g === b) - cuantos(dichas, (g) => g === a));
  const segura = dichas.length >= Math.min(n, Math.max(2, n * 0.2)) && cuantos(dichas, (g) => g === mas) >= dichas.length * 0.85;
  return {
    generacion: segura && mas !== '1' ? mas : null,
    versiones: conMayuscula([...VARIANTES].filter(dicen)),
    otras: conMayuscula(VERSIONES.filter((v) => !VARIANTES.has(v) && dicen(v))),
    medida: medida && (/mm$/.test(medida) ? medida : medida.toUpperCase()),
  };
}

// "SRPD51K1" es "SRPD51" para otro país, y "GA01318-MX", "GA01318-US".
const sinPais = (m) => m.replace(/(?<=\d)(us|mx|ca|eu|uk|na|gl|la)$/, '');
const mismoNumero = (a, b) => [a, b].every((m) => sinPais(m).length >= 5) && (sinPais(a).startsWith(sinPais(b)) || sinPais(b).startsWith(sinPais(a)) || a.endsWith(b) || b.endsWith(a));
const dicenSuNumero = (q, titulo) => {
  const numero = numeroDe(q) ?? analizar(q).modelos.find((m) => m.length > 9);
  return numero ? analizar(titulo).modelos.filter((m) => mismoNumero(m, numero)) : [];
};
/** Con el número como lo ponen los vendedores, si es más corto: "Revlon RVDR5222LA1N2" → "Revlon RVDR5222". */
function comoLoDicen(q, titulos) {
  const dichos = titulos.flatMap((t) => dicenSuNumero(q, t).map(sinPais)).sort((a, b) => a.length - b.length);
  if (!dichos.length) return q;
  const deOtroPais = (m) => mismoNumero(m, dichos[0]) && sinPais(m).length >= dichos[0].length && !titulos.some((t) => analizar(t).modelos.includes(m));
  const p = q.split(' ');
  const cual = p.findIndex((x) => analizar(x).modelos.some(deOtroPais));
  return p.map((x, i) => (i === cual ? dichos[0].toUpperCase() : x)).filter((x, i) => i <= cual || !analizar(x).modelos.some(deOtroPais)).join(' ');
}

/** En cuántos anuncios se repite un número de modelo que el catálogo no dice. */
function otroNumero({ nombre, modelo }, leidos) {
  const suyos = analizar(`${nombre} ${modelo ?? ''}`).modelos;
  const veces = new Map();
  for (const l of leidos) {
    for (const m of new Set(l.todas.filter((p) => p.unico).flatMap((p) => p.claves))) if (!suyos.some((s) => s.includes(m) || mismoNumero(s, m))) veces.set(m, (veces.get(m) ?? 0) + 1);
  }
  return Math.max(0, ...veces.values());
}

/** ¿Casi todos los vendedores ponen una palabra que el catálogo no dice? */
function dicenOtraCosa({ nombre, marca, modelo, linea }, { n, leidos }) {
  const suyas = propiasDe([marca, linea, modelo, nombre].join(' ')).join('');
  return [...new Set(leidos.flatMap((l) => [...l.dichas]))].some((c) => !VARIANTES.has(c) && !suyas.includes(c) && cuantos(leidos, (l) => l.dichas.has(c)) >= n * 0.85);
}
