// Qué artículo es el de un código de barras, según los vendedores de eBay que pusieron ese código. El nombre sale del modelo que
// traen sus fichas, o de un número de modelo que no se repite ("DCD771C2"), y también lo tienen que decir los títulos. Si no
// alcanza para estar seguros no se contesta nada, porque el código es lo que da por verificado un artículo.
import { analizar, COLORES, comparador, esConsola, esGenerico, limpiar, DEL_FABRICANTE, OTRA_VERSION, TIPOS } from './coincide.js';

const VENDEDORES = 2; // con uno solo no se sabe si puso bien el código
const MAXIMO = 20; // con más no cambia el nombre y sí el tiempo de cálculo
const DE_ACUERDO = 0.6; // parte de los vendedores que debe decir cada palabra, y el nombre completo
const CASI_TODOS = 0.85;
const DUDA = 0.25; // si tantos dicen otra cosa, no se sabe

const palabras = (t) => new Set(t.split(/\s+/).filter(Boolean));

// Lo que se dice del anuncio, no del artículo.
const DE_VENTA = palabras(`new brand nuevo nueva sealed factory nib bnib nisb box boxed genuine original authentic oem official certified
  refurbished renewed preowned pre-owned used tested working excellent good great mint condition free ship shipping fast lot rare sale
  unopened unused defective complete assorted only w/box usa us`);
// Lo que lo describe sin decir cuál es.
export const DESCRIBE = palabras(`smart noise noise-canceling noise-cancelling canceling cancelling cancellation waterproof water-resistant dustproof
  rugged lightweight compact premium advanced ultra-lightweight handheld external internal solid state hard media streamer uhd fhd hdr
  hdr10 dolby vision atmos 1080p 2160p 720p over ear in-ear over-ear on-ear true over-the-ear multi-touch surface graphing color mirrorless
  dslr action film running sport gps fitness voice inkjet all-in-one multifunction android ios stereo surround sound rechargeable
  monochrome performance speed high-speed fast-charging privacy shutter mic adjustable silent quiet touchscreen rgb gigabit usb-c
  turquoise coral lilac charcoal chalk camo camouflage cherry sand starlight titan titanium beige brown orange navy teal ivory cream lavender
  mint violet yellow neon red/blue matte glossy phantom chocolate snow alexa coffee espresso electric
  wireless cordless inalambrico inalambrica inalambricos wired alambrico alambrica cableado bluetooth portable portatil gaming gamer optical
  optico optica laser usb wifi wi-fi dual band dual-band broadband ergonomic ergonomico standard estandar electronico generico desconocido
  unknown streaming video instant hybrid playstation item financial scientific business hand`);
// Además de TIPOS: qué es, en inglés.
const COSAS = palabras(`watch tracker vacuum cleaner fryer drill calculator game card cartridge blender kettle iron saw bank powerbank battery case
  cover strap lens stand mount remote toy figure doll cable toner wheel ssd doorbell mixer shaver toothbrush`);
// Otra versión, aunque la ficha no la diga: "Xbox Elite Series 2 Core", un reloj con señal de celular, una cámara sin lente, el
// Magic Keyboard con Touch ID, el Echo Dot con reloj.
export const VERSIONES = ['core', 'cellular', 'body', 'touch id', 'numeric keypad', 'clock'];
export const VARIANTES = palabras('pro max ultra lite mini plus slim se fe xl oled air core select solar');
const LINEAS = palabras('series gen m12 m18 fuel'); // de muchos aparatos: "Milwaukee M12 FUEL" no dice cuál es
const DE_ENLACE = palabras('for of the and & de del la el para y edition model version');
const CON = /^(with|w\/?|con|incl\w*|includes?)$/i;
const SIN_DATO = /^\s*$|^(does not apply|not supplied|not applicable|n\/?a|various|see (title|description).*|unbranded|generic|games?|other|none|unknown)$/i;
const PIEZAS = /\b([2-9]|\d\d)[ -]?(?:pack|pk|pcs|pieces|count|cameras?|bulbs?)\b|\b(?:pack|set|lot) of ([2-9]|\d\d)\b/i;

const CONSOLAS = /^video game consoles$/i;
export const JUEGOS = /^video games$/i;
// Categorías de eBay de lo que se compra para otro aparato: sin decir qué es, el nombre sería el del aparato.
export const SE_USA_CON_OTRO =
  /^(?!audio docks)(?=.*\b(?:controllers?|remote controls?|parts?|cases?|covers?|bags?|cables?|chargers?|adapters?|power suppl(y|ies)|accessories|batteries|docks?|mounts?|stands?|straps?|bands?|screen protectors?|manuals?)\b)/i;

// Dos palabras que valen por una van unidas con este espacio, para que no se separen.
const UNIDO = '\u00a0';
const preparar = (titulo) =>
  String(titulo)
    .replace(/[^ -~\u00a0-\u024f\u2010-\u2027]/g, ' ') // dibujitos
    .replace(/["”“*]|\bopen[ -]box\b/gi, ' ')
    .replace(/([a-z])\.(?=[A-Z])/g, '$1 ')
    .replace(/\bblu-?ray( disc)? edition\b|\bdisc (version|edition)\b/gi, 'Disc') // el PS5 que lee discos
    .replace(/\bultra[ -](?=(?:hd|high|portable|slim|thin|light\w*|compact|fast|quiet|wide\w*|bright|soft|clear)\b)/gi, ' ') // no es la versión Ultra
    .replace(/\b(usb|hdmi|bluetooth|bt|pcie)[ -]?\d(\.\d)?( ?gen ?\d(x\d)?)?|\b(wi-?fi)[ -]?\d[a-z]?\b/gi, '$1$5') // su versión no es la del artículo
    .replace(/\bm\.2\b|\btype[ -]?[ac]\b|\be-?(?=reader|book)/gi, ' ')
    .replace(/\b([a-z]{4,})-(?=[a-z]{0,3}\d)/gi, '$1 ') // "ARCHER-AX55", "Mini-2nd Gen"
    .replace(/play ?station ?(\d)/gi, `PlayStation${UNIDO}$1`)
    .replace(/\(?\b(\d{1,2})(?:st|nd|rd|th|ª)[ -]?gen(?:eration|eración)?\b\.?\)?/gi, ` $1ª${UNIDO}generación `)
    .replace(/\(?\bgen(?:eration|eración)?[ -](\d{1,2})\b\)?/gi, ` $1ª${UNIDO}generación `)
    .replace(/\b([a-z]+)\+(?=[\s,)]|$)/gi, '$1 Plus') // "Revolve+"
    .replace(/(\d) (gb|tb|mah|mm)\b/gi, '$1$2');
const CORTE = /\s+[-–—|·:+]\s+|\s\/|\/\s|[,;|]+(?:\s|$)|[()[\]]/;

/** Qué aporta una palabra: `claves` dicen cuál es el artículo; `cosa`, qué es; sin ninguna de las dos solo lo describe. */
function leer(cruda) {
  if (CON.test(cruda)) return { texto: 'with', con: true, claves: [] };
  const texto = cruda.replace(/^[^A-Za-z0-9\u00aa\u00c0-\u024f]+|[^A-Za-z0-9\u00aa\u00c0-\u024f+]+$/g, '').replaceAll(UNIDO, ' ');
  const baja = texto.toLowerCase();
  if (!texto || DE_VENTA.has(baja) || DEL_FABRICANTE.test(texto)) return null;
  const clave = limpiar(texto);
  if (!clave) return null;
  if (DE_ENLACE.has(baja) || DESCRIBE.has(baja) || DESCRIBE.has(clave) || COLORES.has(clave) || /^(\d+[/.,]\d+[a-z]*|in|inch|pulgadas)$/.test(baja)) return { texto, claves: [] };
  if (esMedida(clave) || /^\d+(k|mah)$/.test(clave) || clave === 'digital') return { texto, claves: [clave] }; // un PS5 "Digital" es otra versión
  if (COSAS.has(clave) || TIPOS.has(clave)) return { texto, claves: [], cosa: clave };
  const [, letras, cifras] = /^([a-z]{4,})(\d{1,2})$/.exec(clave) ?? []; // "Watch6" es "Watch 6"
  if (letras) return COSAS.has(letras) || TIPOS.has(letras) ? { texto, claves: [cifras], cosa: letras } : { texto, claves: [letras, cifras] };
  const { modelos, orden } = analizar(texto);
  return {
    texto,
    claves: orden,
    modelo: modelos.length > 0,
    // "DCD771C2", LEGO "75192": dicen cuál es sin ayuda. "A2140" es el número que Apple pone por fuera.
    unico: modelos.some((m) => m.replace(/\D/g, '').length >= (/[a-z]/.test(m) ? 3 : 5) && !/^a\d{4}$/.test(m)),
    generacion: / generación$/.test(texto),
  };
}

export const esMedida = (c) => /^(\d+[gt]b|\d\dmm)$/.test(c); // la capacidad, o el tamaño de un reloj o un lente
const enGigas = (c) => parseInt(c, 10) * (c.endsWith('tb') ? 1000 : 1);
/** De "128GB 8GB RAM", "8gb": de dos capacidades, la mucho menor es la memoria. */
function memoriaEn(claves) {
  const [menor, mayor, otra] = claves.filter((c) => /\d[gt]b$/.test(c)).sort((a, b) => enGigas(a) - enGigas(b));
  return mayor && !otra && enGigas(menor) <= 32 && enGigas(menor) * 8 <= enGigas(mayor) ? menor : null;
}
const clavesDe = (lista) => [...new Set(lista.flatMap((p) => p.claves))];
const conMayuscula = (t) => `${t[0].toUpperCase()}${t.slice(1)}`;

/** Lo que más se repite en la lista, si se repite por lo menos `minimo` veces. */
export function masComun(lista, minimo) {
  const veces = new Map();
  for (const x of lista) if (x) veces.set(x, (veces.get(x) ?? 0) + 1);
  const [x, cuantas] = [...veces].sort((a, b) => b[1] - a[1])[0] ?? [];
  return cuantas >= minimo ? x : null;
}

/**
 * Los anuncios que cuentan, uno por vendedor: diez iguales del mismo no prueban nada. Si alcanza, solo los nuevos: quien
 * vende uno usado a veces escoge la ficha de otro parecido. `anuncios`: { id, titulo, vendedor, categoria, nuevo }.
 */
export function votantesDe(anuncios) {
  const uno = (lista) => [...new Map(lista.toReversed().map((a) => [a.vendedor, a])).values()].toReversed().slice(0, MAXIMO);
  const nuevos = uno(anuncios.filter((a) => a.nuevo));
  return nuevos.length > VENDEDORES ? nuevos : uno(anuncios);
}

/** Lo que dice cuál es: "KitchenAid Hand Mixer" solo da "kitchenaid". */
export const loQueDistingue = (texto) => clavesDe(preparar(texto).split(/ +/).filter(Boolean).map(leer).filter(Boolean));

/** Lee los títulos de los votantes. `parte(clave)` es qué parte de ellos la dice. */
export function leerVotantes(votantes) {
  const n = votantes.length;
  const memoria = new Map();
  const leerTexto = (texto) =>
    preparar(texto).split(CORTE).map((trozo) => (trozo ?? '').split(/ +/).filter(Boolean).map((p) => {
      if (!memoria.has(p)) memoria.set(p, leer(p));
      return memoria.get(p);
    }).filter(Boolean));
  const leidos = votantes.map(({ titulo }) => {
    const partes = leerTexto(titulo);
    const todas = partes.flat();
    const trae = todas.findIndex((p) => p.con);
    const claves = clavesDe(todas);
    const memoria = memoriaEn(claves);
    const para = todas.findIndex((p, i) => i > 0 && (p.con || p.texto.toLowerCase() === 'for'));
    return {
      partes,
      todas,
      dichas: new Set(claves.filter((c) => c !== memoria)),
      suyas: new Set(clavesDe(para < 0 ? todas : todas.slice(0, para))), // sin lo que trae ni para qué aparato es
      // "32GB 64GB 128GB" no dice cuál es: para la medida, ese no vota.
      varias: [/[gt]b$/, /mm$/].some((u) => claves.filter((c) => esMedida(c) && c !== memoria && u.test(c)).length > 1),
      medida: claves.some(esMedida),
      marca: todas.find((p) => p.claves.length)?.texto,
      cosa: todas.find((p) => p.cosa)?.cosa,
      // La de después de "with" es de lo que trae: "Fire TV Stick 4K with Alexa Voice Remote (3rd Gen)".
      generacion: todas.find((p, i) => p.generacion && (trae < 0 || i < trae))?.claves[0],
      piezas: PIEZAS.exec(titulo)?.slice(1).find(Boolean) ?? null,
    };
  });
  const calculadas = new Map();
  const parte = (c) => {
    if (!calculadas.has(c)) {
      const votan = esMedida(c) ? leidos.filter((l) => !l.varias) : leidos;
      calculadas.set(c, votan.length >= VENDEDORES ? votan.filter((l) => l.dichas.has(c)).length / votan.length : 0);
    }
    return calculadas.get(c);
  };
  return {
    n,
    alcanzan: n >= VENDEDORES,
    titulos: votantes.map((a) => a.titulo),
    categoria: masComun(votantes.map((a) => a.categoria), n / 2) ?? '',
    leidos,
    leerTexto,
    parte,
  };
}

/** Los anuncios de los que conviene ver la ficha: los que dicen lo mismo que la mayoría. */
export function tipicos(votantes, { leidos, parte }) {
  const comunes = [...new Set(leidos.flatMap((l) => [...l.dichas]))].filter((c) => parte(c) >= DE_ACUERDO);
  const faltan = leidos.map((l) => comunes.filter((c) => !l.dichas.has(c)).length);
  return votantes.map((a, i) => ({ a, faltan: faltan[i] })).sort((x, y) => x.faltan - y.faltan).slice(0, 3).map((x) => x.a);
}

/**
 * `leido`: de leerVotantes. `fichas`: { marca, modelo, juego, plataforma } de algunos de esos anuncios. Regresa { nombre, marca }
 * ("Amazon Fire TV Stick 4K Select"), o null si no alcanza para estar seguros. `completo` es el nombre sin recortar.
 */
export function articuloEnComun(leido, fichas) {
  const { n, leidos, categoria, parte } = leido;
  const { nombre, marca, completo } = (JUEGOS.test(categoria) ? nombreDeJuego(leido, fichas) : nombreDeAparato(leido, fichas)) ?? {};
  if (!nombre) return null;
  // Un paquete de 4 no vale lo que uno: o casi todos dicen de cuántas piezas es, o casi nadie.
  const piezas = masComun(leidos.map((l) => l.piezas), n * DE_ACUERDO);
  if (!piezas && leidos.filter((l) => l.piezas).length > n * DUDA) return null;
  // "Philips Hue (4 piezas)" no dice cuáles focos son: faltan tres palabras que sí ponen casi todos.
  const sinDecir = piezas && !/\d/.test(nombre) ? [...new Set(leidos.flatMap((l) => [...l.dichas]))].filter((c) => c !== piezas && parte(c) >= DE_ACUERDO && !limpiar(nombre).includes(c)) : [];
  if (sinDecir.length > 2) return null;
  const empieza = (m) => m && nombre.toLowerCase().startsWith(`${m.toLowerCase()} `);
  const conPiezas = (texto) => (piezas ? `${texto} (${piezas} piezas)` : texto);
  return { nombre: conPiezas(nombre), completo: conPiezas(completo ?? nombre), marca: [marca, marca?.split(' ')[0]].find(empieza) ?? null };
}

const conDato = (t) => (SIN_DATO.test(t ?? '') ? null : t.trim());

/** "Elden Ring PlayStation 5": en un videojuego la ficha trae aparte el título y para qué consola es. */
function nombreDeJuego({ n, titulos }, fichas) {
  const textos = titulos.map(sinSignos);
  const suficientes = Math.max(VENDEDORES, n * DE_ACUERDO);
  const [juego] = fichas
    .map((f) => (conDato(f.juego) ?? '').replace(/(?<=.)\s*[-–:]?\s*([[(]|\bstandard edition\b|(for )?\b(nintendo switch|(sony )?playstation|(microsoft )?xbox)\b).*$/i, ''))
    .filter((j) => sinSignos(j) && textos.filter((x) => x.includes(sinSignos(j))).length >= suficientes)
    .sort((x, y) => y.length - x.length);
  const plataforma = masComun(fichas.flatMap((f) => (conDato(f.plataforma) ?? '').split(/, */)), 1);
  if (!juego || !plataforma) return null;
  // La ficha dice "Gran Turismo" y los títulos "Gran Turismo 7"; "Collector's Edition" también vale otra cosa.
  const numeros = /\d$/.test(sinSignos(juego)) ? [] : textos.map((x) => x.split(sinSignos(juego))[1]?.match(/^\d{1,2}(?!\d)/)?.[0]).filter(Boolean);
  const numero = masComun(numeros, n * DE_ACUERDO);
  if (!numero && numeros.length > n * DUDA) return null;
  const edicion = masComun(titulos.map((t) => /([A-Za-z\u00c0-\u024f'’]+) edition\b/i.exec(t)?.[1].toLowerCase()), n * DE_ACUERDO);
  const falta = edicion && edicion !== 'standard' && !sinSignos(juego).includes(sinSignos(edicion));
  return { nombre: [juego.slice(0, 60), numero, falta ? `${conMayuscula(edicion)} Edition` : null, plataforma.replace(/^(sony|microsoft) /i, '')].filter(Boolean).join(' ') };
}
const ROMANOS = { iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xv: 15, xvi: 16 };
const sinSignos = (t) => limpiar(t).replace(/\b(iv|vi|vii|viii|ix|xv|xvi)\b/g, (r) => ROMANOS[r]).replace(/\b(the|of|and|for|a)\b|[^a-z0-9]+/g, '');

function nombreDeAparato({ n, titulos, categoria, leidos, leerTexto, parte }, fichas) {
  const loDicen = (claves) => claves.every((c) => parte(c) >= DE_ACUERDO);
  const paraOtro = SE_USA_CON_OTRO.test(categoria);
  const cosa = masComun(leidos.map((l) => l.cosa), Math.max(VENDEDORES, n * DE_ACUERDO));
  if (paraOtro && !cosa) return null;
  const marcaFicha = masComun(fichas.map((f) => conDato(f.marca)), 1);
  // La marca de la ficha, si algunos títulos también la dicen ("Texas Instruments"); si no, con la que empiezan casi todos.
  const dicha = clavesDe(leerTexto(marcaFicha ?? '').flat()).some((c) => !VARIANTES.has(c) && parte(c) >= DUDA) || titulos.filter((t) => marcaFicha && t.toLowerCase().includes(marcaFicha.toLowerCase())).length >= n * DUDA;
  const segura = fichas.filter((f) => f.marca === marcaFicha).length > 1; // una sola ficha puede traerla mal escrita
  const completa = (dicha ? marcaFicha : (masComun(leidos.map((l) => l.marca), n * DE_ACUERDO) ?? (segura ? marcaFicha : null))) ?? '';
  const marca = completa.split(' ').filter((p, i) => i === 0 || clavesDe(leerTexto(p).flat()).every((c) => parte(c) >= DUDA)).join(' '); // "Logitech G" → "Logitech"
  const deMarca = clavesDe(leerTexto(marca).flat());
  // La generación no la ponen todos: basta que varios la digan y que casi nadie diga otra.
  const generaciones = leidos.map((l) => l.generacion).filter(Boolean);
  const generacion = generaciones.length >= Math.max(2, n * 0.2) ? masComun(generaciones, generaciones.length * CASI_TODOS) : null;

  // El modelo de la ficha cuenta si los títulos también lo dicen: así se descarta el de otro artículo. Los números de parte no van.
  const [deFicha] = fichas
    .filter((f) => conDato(f.modelo) && (CONSOLAS.test(categoria) || !esConsola(f.modelo)))
    .map((f) => leerTexto(f.modelo.replace(/\b(play ?station ([1-5])) ps\2\b/i, '$1')).flat().filter((p) => !/^(model|edition|version|20\d\d|\d+(v|w|hz|mp|ft))$/i.test(p.texto) && !(p.modelo && p.texto.length >= 5 && !loDicen(p.claves))))
    .map((lista) => ({ lista, claves: clavesDe(lista).filter((c) => !deMarca.includes(c)) }))
    .filter((m) => m.claves.some((c) => /[a-z]/.test(c)) && loDicen(m.claves.filter((c) => c !== generacion)))
    .sort((a, b) => b.claves.length - a.claves.length || Math.min(...b.claves.map(parte)) - Math.min(...a.claves.map(parte)));
  const numero = masComun(leidos.map((l) => l.todas.find((p) => p.unico && loDicen(p.claves))?.texto), 1);
  if (!deFicha && (!numero || paraOtro)) return null;

  // Como lo escriben los títulos si ahí dice algo más: la ficha pone "MX Keys Plus" y todos "MX Keys S Plus", "HP DeskJet 2755e".
  const deTitulos = deFicha ? comoLoEscriben(leidos, deFicha.claves, loDicen) : comoLoEscriben(leidos, [...deMarca.slice(0, 1), ...leer(numero).claves], loDicen);
  const propiasDe = (lista) => lista.filter((p) => p.claves.length && !p.claves.every((c) => deMarca.includes(c)));
  const escrito = deFicha && propiasDe(deTitulos).every((p) => p.claves.every((c) => deFicha.claves.includes(c))) ? deFicha.lista : deTitulos.length ? propiasDe(deTitulos) : [leer(numero)];
  // "Milwaukee M18 FUEL Hammer Drill/Driver 2904-20" se busca como "Milwaukee 2904-20", que es lo que ponen todos.
  const recorta = !deFicha && escrito.length > 3 && escrito.some((p) => p.texto === numero);
  const sinSuNumero = escrito.filter((p) => p.texto !== numero);
  const nadieLoUsa = /media streamers/i.test(categoria) && sinSuNumero.some((p) => p.claves.some((c) => /[a-z]{3}/.test(c) && !deMarca.includes(c))); // "Roku Express 3900RW"
  const base = nadieLoUsa ? sinSuNumero : recorta ? [leer(numero)] : escrito;
  const textos = base.map((p) => p.texto);
  const claves = clavesDe(base);
  const agregar = (texto) => {
    const suyas = clavesDe(leerTexto(texto).flat());
    if (suyas.every((c) => claves.includes(c))) return;
    textos.push(texto);
    claves.push(...suyas);
  };
  const { cola, cortada } = loQueSigue(leidos, claves.filter((c) => !deMarca.includes(c)), textos);
  for (const p of cola) agregar(p.texto);
  // Al "Galaxy Watch FE" no le hace falta su SM-R861.
  const sobraNumero = nadieLoUsa || (/^sm-/i.test(numero) && claves.some((c) => VARIANTES.has(c)));
  if (numero && !sobraNumero && !claves.some((c) => /\d/.test(c) && !esMedida(c) && !LINEAS.has(c))) agregar(numero);
  if (generacion) agregar(`${generacion}ª generación`);
  const anio = masComun(titulos.map((t) => /\b20[12]\d\b/.exec(t)?.[0]), Math.max(VENDEDORES, n * DE_ACUERDO)); // "Moto G Power 2024"
  if (anio) textos.push(anio);
  const dichas = [...new Set(leidos.flatMap((l) => [...l.dichas]))];
  const resolucion = dichas.find((c) => /^\dk$/.test(c) && parte(c) >= CASI_TODOS); // "Google 4K Chromecast with Google TV"
  if (resolucion) agregar(resolucion.toUpperCase());
  else if (/media streamers/i.test(categoria) && parte('hd') >= DE_ACUERDO && parte('4k') < DUDA) agregar('HD');
  const medida = dichas.find((c) => esMedida(c) && parte(c) >= DE_ACUERDO);
  if (medida) agregar(/mm$/.test(medida) ? medida : medida.toUpperCase());
  else if (dichas.filter((c) => esMedida(c) && leidos.filter((l) => l.dichas.has(c)).length >= Math.max(VENDEDORES, n * DUDA)).length > 1) return null; // ¿el de 512 GB o el de 1 TB?
  if (!numero) for (const v of VERSIONES) if (v.split(' ').every((c) => parte(c) >= DE_ACUERDO)) agregar(v.split(' ').map(conMayuscula).join(' '));
  const lente = /digital cameras/i.test(categoria) && masComun(titulos.map((t) => /\b\d\d-\d{2,3} ?mm\b/i.exec(t)?.[0].toLowerCase().replace(' ', '')), n * DE_ACUERDO);
  if (lente && !claves.includes('body')) textos.push(lente);
  const lugar = /security cameras/i.test(categoria) ? ['indoor', 'outdoor'].filter((c) => parte(c) >= DUDA) : [];
  if (lugar.length === 1) agregar(conMayuscula(lugar[0]));
  // Qué es, si hace falta: "QuietComfort Ultra Headphones" no es "QuietComfort Ultra Earbuds", y un control no es la consola.
  const propias = claves.filter((c) => !deMarca.includes(c) && !esMedida(c) && !VARIANTES.has(c) && !LINEAS.has(c)).join(' ');
  const distingue = /\d/.test(propias) && /[a-z]/.test(propias);
  const hayQueDecirla = paraOtro || (!distingue && cosa !== 'remote'); // el control que trae no es lo que es
  if (cosa && hayQueDecirla && !CONSOLAS.test(categoria) && !base.some((p) => p.cosa === cosa)) textos.push(cosa === 'ssd' ? 'SSD' : conMayuscula(cosa));

  const texto = textos.join(' ');
  // La ficha dice "Sony Interactive Entertainment" o "Logitech G" y el nombre ya empieza con "Sony" o "Logitech".
  const yaLaDice = texto.toLowerCase().includes(marca.toLowerCase()) || deMarca.some((c) => clavesDe(base.slice(0, 1)).includes(c)) || (deMarca.length > 0 && deMarca.every((c) => claves.includes(c)));
  const nombre = yaLaDice ? texto : `${marca} ${texto}`;
  const soloLinea = !propias && claves.some((c) => LINEAS.has(c));
  if (soloLinea || (cortada && !/\d/.test(claves)) || esGenerico(nombre) || (esConsola(nombre) && !CONSOLAS.test(categoria))) return null;

  // Cuántos dicen todo eso; a cada uno le puede faltar una palabra, pero no un número.
  const completos = leidos.filter((l) => {
    const faltan = [...new Set([...deMarca.filter((c) => parte(c) >= DE_ACUERDO), ...claves])].filter((c) => !l.dichas.has(c) && !(esMedida(c) && (l.varias || !l.medida)) && !(c === generacion && !l.generacion));
    const deLaMarca = faltan.filter((c) => deMarca.includes(c)).length; // "Texas Instruments" vale por una
    return faltan.length - Math.max(0, deLaMarca - 1) <= 1 && !faltan.some((c) => /\d/.test(c));
  }).length;
  if (completos < Math.max(VENDEDORES, n * DE_ACUERDO)) return null;
  // Un número como "DCD771C2" ya dice cuál es. Sin él, no se sabe cuál es si casi todos ponen un número, una letra o una versión
  // que falta en el nombre ("Galaxy Tab S9" y es la "S9 FE"), o si varios dicen que es otra versión ("Wonderboom", "Wonderboom 2").
  const completo = recorta && !nadieLoUsa ? `${marca} ${escrito.map((p) => p.texto).join(' ')}`.slice(0, 80) : undefined;
  if (numero && leer(numero).claves.every((c) => claves.includes(c))) return { nombre: nombre.slice(0, 80), marca, completo };
  const distintiva = (c) => (VARIANTES.has(c) || /^([a-z]|[a-z]?\d{1,2}|\d{1,2}[a-jl-z])$/.test(c)) && !esConsola(c) && !/^[45]g$/.test(c);
  const falta = dichas.some((c) => distintiva(c) && !claves.includes(c) && !deMarca.includes(c) && leidos.filter((l) => l.suyas.has(c) && l.piezas !== c).length > (n * 2) / 3);
  const comparar = comparador(nombre);
  const esOtra = (t) => comparar(preparar(t).split(/ (?:with|w\/|con) /i)[0].replaceAll(UNIDO, ' ')) === OTRA_VERSION;
  if (falta || titulos.filter(esOtra).length > n * DUDA) return null;
  return { nombre: nombre.slice(0, 80), marca };
}

/** Cómo escriben casi todos los títulos lo que va de la primera a la última de esas claves, sin lo que pocos ponen. */
function comoLoEscriben(leidos, claves, loDicen) {
  const trozos = leidos.map(({ todas }) => {
    const inicio = todas.findIndex((p) => p.claves.some((c) => claves.includes(c)));
    const faltan = new Set(claves);
    const fin = todas.findIndex((p, i) => i >= inicio && (p.claves.forEach((c) => faltan.delete(c)), !faltan.size));
    return inicio < 0 || fin < 0 ? null : todas.slice(inicio, fin + 1).filter((p) => p.claves.length && loDicen(p.claves));
  });
  const escritos = trozos.map((trozo) => trozo?.map((p) => p.texto).join(' '));
  const comun = masComun(escritos.map((e) => e?.toLowerCase()), 1);
  return trozos[escritos.indexOf(masComun(escritos.filter((e) => e?.toLowerCase() === comun), 1))] ?? [];
}

/**
 * Lo que casi todos ponen pegado después del modelo: "Fire TV Stick 4K" → "Select", "Galaxy Tab S9" → "FE Plus". Si son más de
 * dos palabras ya es descripción ("Single Serve K-Cup Pod…") y solo va lo del principio que sea otra versión.
 */
function loQueSigue(leidos, claves, textos) {
  const suyo = (p) => p && !p.claves.length && textos.some((t) => t.toLowerCase() === p.texto.toLowerCase());
  const colas = leidos.map(({ partes }) => {
    for (const lista of partes) {
      let donde = lista.findLastIndex((p) => p.claves.length && p.claves.every((c) => claves.includes(c)));
      if (donde < 0 || !claves.every((c) => lista.some((p) => p.claves.includes(c)))) continue;
      while (suyo(lista[donde + 1])) donde++; // "Galaxy Watch" termina en "Watch", aunque lo que lo distingue sea "Galaxy"
      const fin = lista.findIndex((p, i) => i > donde && (!p.claves.length || p.claves.some(esMedida)));
      return lista.slice(donde + 1, fin < 0 ? undefined : fin);
    }
    return [];
  });
  const dice = (p) => p?.claves.join(' ');
  const cola = [];
  for (let i = 0; ; i++) {
    const clave = masComun(colas.map((c) => (cola.every((p, j) => dice(c[j]) === dice(p)) ? dice(c[i]) : null)), leidos.length * DE_ACUERDO);
    if (!clave) break;
    cola.push(colas.find((c) => dice(c[i]) === clave)[i]);
  }
  if (cola.length <= 2) return { cola };
  const fin = cola.findIndex((p) => !/\d/.test(dice(p)) && !VARIANTES.has(dice(p)));
  return fin < 0 ? { cola } : { cola: cola.slice(0, fin), cortada: true };
}
