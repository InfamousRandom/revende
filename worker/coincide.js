// ¿El anuncio es del modelo que se buscó? Google, eBay y Mercado Libre contestan con lo "parecido":
// al buscar "Logitech M100" también traen el M196 o un repuesto. Aquí se decide por el título; lo que
// no coincide se marca (no se quita) y no cuenta para el rango.
import { normalizar } from './util.js';

const palabras = (t) => new Set(t.split(/\s+/).filter(Boolean));

// Qué es el aparato, no cuál. "Logitech Cordless Mouse" no dice el modelo.
export const TIPOS = palabras(`mouse mice raton ratones teclado keyboard router ruteador modem monitor pantalla display tv television
  audifonos auriculares audifono headset headphones headphone earbuds diadema bocina bocinas altavoz speaker speakers parlante
  camara camera webcam control controller mando gamepad consola console videoconsola laptop notebook portatil computadora pc
  desktop tablet celular telefono phone smartphone impresora printer escaner scanner cargador charger receptor receiver
  transmisor adaptador adapter microfono microphone disco drive memoria reloj smartwatch proyector projector reproductor player
  dvd cd dock docking hub switch-de-red trackball trackman aparato dispositivo device electronico
  inalambrico inalambrica inalambricos cordless wireless wired alambrico alambrica cableado optico optica optical laser usb
  bluetooth gaming gamer ergonomico ergonomic mini-pc estandar standard slim-line digital portable generico desconocido unknown
  wifi wi-fi band dual broadband`);
const RELLENO = palabras(`de del la el los las con para por y o en the for with and of a original nuevo nueva new usado usada used
  negro negra black blanco blanca white gris gray grey plata plateado silver azul blue rojo roja red verde green rosa pink dorado
  gold grafito graphite morado purple amarillo modelo model marca version edicion edition gen`);
const VARIANTES = ['pro', 'max', 'ultra', 'lite', 'mini', 'plus', 'oled'];
// "Color negro" lo describe; "SoundLink Color" es el nombre.
const DICE_COLOR =
  /\b(?:(?:a|en|full) color\b|colou?r(?=[\s:-]+(?:negr|black|blanc|white|gris|gr[ae]y|plat|silver|azul|blue|roj|red\b|verde|green|ros[ae]|pink|dorad|gold|grafito|graphite|morad|purple|amarill|yellow|naranja|orange|carb|midnight|beige|caf|marr|brown)))/gi;
const UNIDAD = /^\d+(gb|tb|mb|mah|w|v|hz|khz|mhz|ghz|mm|cm|in|p|k|g|mbps|gbps|dpi|fps|pulgadas)$/;
// Clase de WiFi, de USB o de resistencia al agua: la comparten muchos modelos.
const CLASE = /^((n|ac|ax|be)\d{3,4}|usb\d*|wifi\d*|ps2|80211\w*|ip[x\d]\d)$/;
const ANIO = /^(19|20)\d\d$/;
const ORDINALES = { primera: 1, first: 1, segunda: 2, second: 2, tercera: 3, third: 3, cuarta: 4, fourth: 4, quinta: 5, fifth: 5, sexta: 6, sixth: 6, septima: 7, octava: 8, novena: 9, decima: 10 };

export const limpiar = (t) =>
  normalizar(t)
    .replace(/ps\/2/g, ' ')
    // "PS2" también es el conector de un mouse: el PlayStation 2 se llama distinto para no confundirlos.
    .replace(/play ?station ?2\b/g, 'psdos2')
    .replace(/\bps ?2\b/g, (ps2, _, todo) => (/\b(mouse|mice|raton|teclado|keyboard|trackball)\b/.test(todo) ? ps2 : 'psdos2'))
    .replace(/play ?station ?(\d)/g, 'ps$1')
    .replace(/\bps (\d)\b/g, 'ps$1')
    .replace(/\bnintendo 64\b/g, 'n64')
    // "2nd Gen", "2da generación", "segunda generación" y "Gen 2" → "2 gen"; "Wi-Fi 6E" es una clase, no un modelo.
    .replace(/\b([a-z]+) (?=gen(?:eracion|eration)?\b)/g, (todo, p) => (ORDINALES[p] ? `${ORDINALES[p]} ` : todo))
    .replace(/\b(\d{1,2})(?:st|nd|rd|th|da|ra|ta|va|era|a)?[ª°.]{0,2} ?gen(?:eracion|eration)?\b/g, '$1 gen')
    .replace(/\bgen(?:eracion|eration)? (\d{1,2})\b(?! gen)/g, '$1 gen')
    .replace(/(\d)\+(?![a-z0-9])/g, '$1 plus') // "Surface Pro 7+"
    .replace(/\bwi-?fi \d[a-z]?\b/g, 'wifi')
    .replace(/\bii\b/g, '2') // "Cloud II" y "Cloud 2"
    .replace(/\biii\b/g, '3')
    .replace(/(\d)[.,](\d)/g, '$1$2')
    .replace(/(\d+) (gb|tb|mb|ghz|mhz|hz|dpi|mm|pulgadas)\b/g, '$1$2')
    .replace(/[^a-z0-9+-]+/g, ' ')
    .trim();

const frontera = (patron) => new RegExp(`(?<![a-z0-9])${patron}(?![a-z0-9])`);
// "wh-1000xm4" también se escribe "WH1000XM4" o "WH 1000 XM4"; "R7000" no es "R7000P", pero sí "R7000v2".
const patronDe = (clave) => frontera(`${clave.match(/[a-z]+|\d+/g).map((s) => [...s].join('-?')).join('[\\s-]*')}(?:[\\s-]*v\\d+)?`);

/** Separa lo que se busca en números de modelo, palabras propias y palabras genéricas; `orden` son las dos primeras, como vienen. */
export function analizar(consulta, conColor = false) {
  const modelos = [];
  const propias = [];
  const orden = [];
  let tipos = 0;
  for (const cruda of limpiar(conColor ? consulta : String(consulta ?? '').replace(DICE_COLOR, ' ')).split(' ')) {
    const p = cruda.replace(/^[-+]+|[-+]+$/g, '');
    const junta = p.replace(/[-+]/g, '');
    if (!junta || RELLENO.has(p) || UNIDAD.test(junta) || ANIO.test(junta)) continue;
    if (TIPOS.has(p) || CLASE.test(junta)) tipos++;
    else if ((/[a-z]/.test(junta) && /\d/.test(junta) && junta.length >= 3) || /^\d{3,}$/.test(junta)) modelos.push(junta), orden.push(junta);
    else {
      const partes = p.split(/[-+]/).filter(Boolean);
      propias.push(...partes);
      orden.push(...partes);
    }
  }
  return { modelos, propias, orden, tipos };
}

/** Modelos con letras y números que menciona un título: "Mouse Logitech B100 M-U0026" → ["b100", "mu0026"]. */
export const modelosEn = (titulo) => [...new Set(analizar(titulo).modelos.filter((m) => /[a-z]/.test(m) && m.length <= 10))];

/** ¿Solo dice la marca y qué es ("Logitech Cordless Mouse"), pero no el modelo? */
export function esGenerico(nombre) {
  const { modelos, propias, tipos } = analizar(nombre);
  return !modelos.length && (!propias.length || (propias.length === 1 && tipos > 0));
}

const REFACCION =
  /\b(repuesto|refaccion(es)?|reemplazo|replacement|pieza|piezas|parte|partes|part|parts|reparacion|repair|guia|manual|instructivo|recambio|remplacement|chargeur|ersatz\w*|tecla|teclas|keys|touches|key ?caps?|cradle|cubierta|paperback|hardcover|libro|book|anuncio|power supply|ac adapter|netzkabel|ladegerat|fuente de (poder|alimentacion)|(adaptador|cable|cargador) de (ca|corriente|alimentacion)|solamente|empty|vacia|carcasa|shell|solo (la )?(caja|base|receptor|cargador)|(box|receiver|charger|dongle|base|dock|cable) only)\b/;
const LOTE = /^\d+ ?x? (?=[a-z])(?!en )|\b\d+ ?x (?=[a-z])|\b(lote|lot|paquete|pack|bundle|combo|set) (de|of|\d)|\b(par de|pair of)\b|\blote\b|\bbundle\b/;
// Lo que viene incluido no lo hace accesorio: "mouse óptico con cable", "3 botones".
const INCLUIDO = /\b(con|with|w|incluye|y|mit) (su |cable )?(cables?|cargador|charger|adaptador|receptor|receiver|estuche|caja|bateria|usb|control)\b|\b(\d+|dos|tres|cinco) ?-?(hot )?(botones|button|buttons|tasten|teclas|keys)\b/g;
// "Parte # V-U0018" es el número del aparato, no una parte suelta.
const NUMERO_DE_PARTE = /\b(part|parte|p\/?n)\s*(#|no\.|number|numero|num\.)/g;

// "Sin fallas", "no dañado" y "caja dañada" no quieren decir que el artículo esté mal.
const NO_ES_DANO = '(?<!\\b(?:sin|no|ni|nada|nunca|cero|0|ninguna?|no tiene|not|never|caja|empaque|box) )';
/** El título dice que está dañado o que es para piezas: no vale lo que el bueno. Al compararlo se ve la frase: "pantalla rota". */
export const DANADO = new RegExp(
  [
    // Un "kit para reparar celulares" sí sirve.
    '(?<!\\b(?:kit|herramientas?|tools?|estaci[oó]n|juego)\\b.*)(?:\\b(?:para|por|solo|for) |\\bp/ ?)(?:refacci[oó]n(?:es)?|piezas|partes|repuestos?|reparar|reparaci[oó]n|arreglar|parts|spares?|repair)\\b',
    '\\bno (?:prende|enciende|funcionan?|carga|sirven?|lee|jala|da (?:imagen|video|se[ñn]al|audio))\\b',
    "\\b(?:not|isn'?t|doesn'?t|won'?t) (?:work(?:ing)?|turn on|power on|charg(?:e|ing))\\b",
    `${NO_ES_DANO}\\bfall[ao]s?\\b(?: (?:de|en) (?:el |la |los |las )?[a-záéíóúñ]+)?`,
    `${NO_ES_DANO}\\b(?:(?:pantalla|cristal|vidrio|display|touch|tapa|carcasa|bisagra)(?: traser[oa]| delanter[oa])? (?:muy )?)?(?:descompuest|da[ñn]ad|rot|estrellad|quebrad|agrietad|defectuos|averiad)[oa]s?(?![a-zñ])`,
    `${NO_ES_DANO}\\b(?:broken|cracked|damaged|faulty|defective)\\b`,
    '\\b(?:con icloud(?! (?:libre|limpi[oa]|desactivad[oa]))|icloud (?:activo|activad[oa]|bloquead[oa]|locked)|(?:bloquead[oa]|locked) (?:por|con|de|by|to) icloud)\\b',
  ].join('|'),
  'i',
);

/** Título sin lo que solo describe lo incluido, para buscar palabras de accesorio. */
export const sinIncluidos = (titulo) => ` ${limpiar(normalizar(titulo).replace(NUMERO_DE_PARTE, ' ')).replace(INCLUIDO, ' ').replace(/[^a-z0-9+]+/g, ' ').trim()} `;

// Donde acaba el nombre y empieza la descripción: "JBL Flip 6 - Portable Waterproof Speaker, Black".
const CORTE = /\s+[-–—|·:+]\s+|[,;|([\]).]+(?:\s|$)|[([]/;
const DESCRIBE = palabras(`de del con para por y en the for with and of a to mit fur model modelo edition edicion version`);
export const COLORES = palabras(`negro negros negra negras black blanco blancos blanca blancas white gris grises gray grey plata plateado silver azul azules
  blue rojo rojos roja rojas red verde verdes green rosa pink dorado gold grafito graphite morado purple amarillo carbon midnight
  morada lila turquesa marron cafe naranja violeta celeste crema rosado rosada dorada plateada titanio obsidiana lavanda menta multicolor`);

/**
 * Los catálogos dan nombres largos ("Consola Nintendo Switch Oled Blanco 64gb 4gb Ram Portátil") y así casi
 * ningún anuncio coincide. Deja qué es, la marca y el modelo: "Consola Nintendo Switch Oled". null si no alcanza.
 */
export function busquedaCorta(nombre, marca) {
  const primera = normalizar(marca).split(' ')[0];
  const dice = (p) => !['', primera].includes(p) && !TIPOS.has(p) && !RELLENO.has(p);
  // "NETGEAR - Nighthawk…": si la primera parte es solo la marca, sigue en la siguiente.
  let texto = '';
  for (const p of String(nombre ?? '').replace(/[®™©"]/g, ' ').replace(DICE_COLOR, ' ').split(CORTE)) {
    texto = `${texto} ${p ?? ''}`.trim();
    if (limpiar(texto).split(' ').filter(dice).length > (primera ? 0 : 1)) break;
  }
  const todas = texto.split(/\s+/).map((p) => p.split('/')[0]); // "X/S/One" → "X"
  const claves = todas.map((p) => limpiar(p));
  // Antes de la marca solo importa qué es ("Control Microsoft Xbox…"), salvo "SoundLink Flex de la marca Bose".
  const dondeMarca = primera ? claves.indexOf(primera) : -1;
  const alFinal = dondeMarca > 0 && claves[dondeMarca - 1] === 'marca';
  const inicio = dondeMarca > 0 && !alFinal ? dondeMarca : 0;
  const antes = todas.slice(0, inicio).filter((_, i) => TIPOS.has(claves[i]) && claves[i - 1] !== 'para'); // "Control para celular Backbone"
  const cortas = alFinal ? [todas[dondeMarca]] : antes;
  const vistas = new Set(primera ? [primera] : []);
  if (inicio === dondeMarca) cortas.push(todas[inicio]);
  let marcaVista = Boolean(primera);
  let propias = 0;
  let conTipo = false;
  for (let i = inicio; i < todas.length; i++) {
    const p = claves[i];
    const junta = p.replace(/[-+]/g, '');
    if (!junta || vistas.has(p) || ANIO.test(junta)) continue;
    if (DESCRIBE.has(p) || COLORES.has(p)) {
      if (propias) break;
      continue;
    }
    if (UNIDAD.test(junta)) {
      // La capacidad y el 4K sí cambian el precio.
      const que = /(gb|tb|\dk)$/.exec(junta)?.[1].slice(-1);
      if (que && !vistas.has(`unidad ${que}`)) vistas.add(`unidad ${que}`), cortas.push(todas[i]);
      if (!que && [...vistas].some((v) => /\d/.test(v))) break; // "Ryzen 5 5600X 3.7ghz 6 Core"
      continue;
    }
    const deTipo = (TIPOS.has(p) && !(p === 'tv' && ['fire', 'apple', 'google'].includes(claves[i - 1]))) || CLASE.test(junta);
    // Ya se dijo el modelo y qué es: lo demás lo describe ("Xbox Wireless Controller | Carbon"), menos su número ("Mi Band 8").
    const numero = /\d/.test(p) && ![...vistas].some((v) => /\d/.test(v));
    if (!deTipo && ((conTipo && !numero) || (propias >= 4 && !VARIANTES.includes(p) && p !== 'core'))) break;
    vistas.add(p);
    cortas.push(todas[i]);
    if (deTipo) conTipo ||= propias > 0;
    else if (marcaVista) propias++;
    else marcaVista = true;
  }
  // La generación suele venir al final: "… Speaker (2nd Gen)".
  const generacion = / (\d{1,2}) gen /.exec(` ${limpiar(nombre)} `)?.[1];
  const conGeneracion = generacion && !limpiar(cortas.join(' ')).split(' ').includes(generacion);
  const sueltas = /^(gen\w*|\d{1,2}(st|nd|rd|th|da|ra|ta|va|era)\.?)$/i; // "Tab M10 Plus 2nd Gen" → "Tab M10 Plus 2ª generación"
  const corta = (conGeneracion ? [...cortas.filter((p) => !sueltas.test(p)), `${generacion}ª generación`] : cortas).join(' ').slice(0, 80);
  return !propias || cortas.length < 2 || esGenerico(corta) ? null : corta;
}

// "910-005470", "V-U0040", "GA03131-US", "TLL-00020", "MN893LL/A", "SNV3S/1000G": son del fabricante; nadie busca así el artículo. En
// cambio "2567-20" es el modelo de una herramienta Milwaukee.
export const DEL_FABRICANTE =
  /^(?!\d{4}-\d\d$)\d[\d-]{5,}$|^[a-z]-[a-z]{1,2}\d{4}$|^[a-z]{3}-\d{5}$|^[a-z]{1,3}\d{4,}-(us|ca|eu|uk|na|gl)$|^(?=\w*\d)[a-z0-9]{4,}\/(?=\w*[a-z])\w+$/i;
/** El número que por sí solo dice qué modelo es: "KSM150PS", "2767-20". Los más largos, o "C2H4R9" en un Echo, son del fabricante. */
export const numeroDe = (nombre) =>
  analizar(String(nombre ?? '').split(' ').filter((p) => !DEL_FABRICANTE.test(p)).join(' ')).modelos.find((m) => m.length <= 9 && m.replace(/\D/g, '').length >= (/[a-z]/.test(m) ? 3 : 5) && !/^([a-z]\d){3}$|^a\d{4}$/.test(m)) ?? null;

/**
 * Sin los números de parte: "Samsung T7 MU-PC1T0" → "Samsung T7", "Roku Express 4K+ 3941R" → "Roku Express 4K+". El que sí dice
 * qué modelo es se queda ("Logitech G502 Hero", "Seiko 5 Sports SRPD51K1").
 */
export function sinNumeroDeParte(corta) {
  let antes = 0;
  let distinto = false;
  const p = corta.split(' ').filter((palabra) => {
    const clave = limpiar(palabra);
    const largo = Math.max(0, ...analizar(palabra).modelos.map((m) => m.length));
    const deParte = DEL_FABRICANTE.test(palabra) || largo > 10 || (largo >= 5 && /[a-z]/.test(clave) && (distinto || (antes >= 3 && !numeroDe(palabra))));
    if (!TIPOS.has(clave) && !RELLENO.has(clave)) antes++;
    distinto ||= /^[a-z]+-?\d+$|^\dk\+?$/.test(clave);
    return !deParte;
  });
  return analizar(p.join(' ')).orden.length < 2 ? corta : p.join(' ');
}

/** ¿El nombre trae un número que distingue el modelo ("Flip 6", "R7000")? "Netgear Nighthawk AC2300" no. */
export const traeNumero = (nombre) => {
  const { modelos, propias } = analizar(nombre);
  return modelos.some((m) => !CON_NUMERO.test(m)) || propias.some((p) => /\d/.test(p));
};

// Lo buscado es una consola si solo dice eso: ni "Control Xbox One" ni "Mario Kart Nintendo Switch".
const DE_CONSOLA = palabras('consola console videoconsola digital portatil portable gaming');
const CONSOLA =
  /^(?:(?:sony|microsoft|sega|valve) )?(?:(?:nintendo )?(?:switch(?: (?:2|oled|lite|v[12]))*|wii(?: (?:u|mini))?|(?:new )?(?:nintendo )?[23]ds(?: (?:xl|ll))?|ds(?:i|lite)?(?: (?:lite|xl))?|gamecube|n64|s?nes|game ?boy(?: (?:pocket|color|advance|sp))*)|super nintendo|(?:ps1|psdos2|ps[345])(?: (?:slim|pro|fat|disc|disco))*|psp(?: (?:go|\d{4}))?|(?:ps|playstation) vita(?: slim)?|xbox(?: (?:360|one|series|x|s|e|slim|elite))*|genesis|dreamcast|steam deck(?: (?:oled|lcd))?)$/;

/** ¿Lo que se busca es una consola, y no un juego, un control u otra cosa para ella? */
export const esConsola = (consulta) =>
  CONSOLA.test(
    limpiar(String(consulta ?? '').replace(DICE_COLOR, ' '))
      .split(' ')
      .filter((p) => !DE_CONSOLA.has(p) && !RELLENO.has(p) && !UNIDAD.test(p) && !ANIO.test(p))
      .join(' '),
  );

// "LG 24\"", "14 pies" y "rodada 26" no dicen qué modelo es.
const MEDIDA =
  /\b(?:talla|rodada|size)\s+\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*(?:["”″]|''|(?:pies|pulgadas?|pulg|cm|metros?|kg|kilos?|litros?|lts?|velocidades|tazas|puertas|piezas|pzas?|canales|plazas|personas|quemadores)\b)/gi;
const EN_PULGADAS = /\b(?:tv|televisi[oó]n|pantalla|monitor)\b/i;

/**
 * "Audífonos Sony" con modelo "WH-1000XM4" → "Audífonos Sony WH-1000XM4". Si el nombre ya lo dice, queda igual. Tampoco se agrega el
 * número de fábrica de algo que ya se sabe cuál es ("PlayStation 5 Slim", CFI-2015): nadie lo anuncia así y no habría precios.
 */
export function nombreConModelo(nombre, modelo) {
  const junto = (t) => limpiar(t).replace(/[^a-z0-9]/g, '');
  const [n, m] = [junto(nombre), junto(modelo ?? '')];
  if (!m || n.includes(m)) return nombre;
  const { modelos, propias } = analizar(nombre.replace(MEDIDA, ' ').replace(EN_PULGADAS.test(nombre) ? /\b\d\d\b/g : '', ' '));
  const seSabeCual = esConsola(nombre) || (!esGenerico(nombre) && [...modelos, ...propias].some((p) => /\d/.test(p)));
  const deFabrica = DEL_FABRICANTE.test(modelo) || (/^\S+$/.test(modelo) && m.length >= 4 && /\d/.test(m));
  if (seSabeCual && deFabrica) return nombre;
  return m.includes(n) ? modelo : `${nombre} ${modelo}`; // "Flip 6" y "JBL Flip 6"
}

const ANTES_DE_CONSOLA = palabras(`nintendo sony microsoft sega valve playstation videojuegos juegos-de-video reacondicionado reacondicionada
  refurbished renewed seminuevo seminueva semi oficial official genuine authentic autentico autentica paquete bundle system sistema increible`);
// "Mario Kart 8 Deluxe - Nintendo Switch": el nombre de la consola va después del nombre del juego.
function esJuego(t) {
  if (/\b(consolas?|consoles?|videoconsola|konsolen?|system|sistema)\b/.test(t)) return false;
  const donde = t.search(/(?<![a-z0-9])(?:nintendo|switch|wii|[23]ds|gamecube|n64|ps[1345]|psdos2|psp|playstation|xbox|sony|microsoft|sega|steam)(?![a-z0-9])/);
  const antes = t.slice(0, Math.max(0, donde)).split(' ');
  return antes.some((p) => /^[a-z]{3,}$/.test(p) && !TIPOS.has(p) && !RELLENO.has(p) && !ANTES_DE_CONSOLA.has(p));
}

const capacidades = (t) => t.match(/(?<![a-z0-9])\d+(?:gb|tb)(?![a-z0-9])/g) ?? [];
const otraCapacidad = (a, b) => a.length > 0 && b.length > 0 && !a.some((c) => b.includes(c));

// Lo que se cuenta, no una versión: "Nintendo Switch 2 controles", "Crosley Cruiser 3 velocidades".
const SE_CUENTA =
  'controles|controllers?|mandos?|joy|juegos?|games?|accesorios|unidades|piezas|pzas?|pcs|pack|pares|pairs?|x|in|en|de|of|way|vias|puertos?|ports?|botones|buttons?|velocidades|speeds?|cables?|baterias?|batteries|bocinas|speakers|altavoces|antenas|antennas|usb|canales|channels?|anos|years?|meses|months?|dias|days?|veces|times';
const LETRAS = 'nano|x|s|se|sl|fe|xl|air';
// Del 10 en adelante solo con "Series" o "generación": "Switch 1.1" queda como 11 y es la misma.
const OTRO = `(?:[2-9](?:anc)?|series? (?:[2-9]|1\\d))(?![a-z0-9])(?![ -](?:${SE_CUENTA})\\b)|(?!x \\d+(?![a-z0-9]))(?:${LETRAS})(?![a-z0-9])`;

// La PlayStation 5 y la Xbox One S sin lector de discos valen menos; la Series S nunca lo trae.
const esDigital = (t) => /\bdigital\b(?! (?:code|download|game|copy|codigo|juego))/.test(t) && !/\bseries s\b/.test(t);

export const OTRA_VERSION = 'Es otra versión';
export const OTRO_MODELO = 'Es otro modelo';
const LOTE_O_PAQUETE = 'Parece lote o paquete';
const SIN_MODELO = 'Falta el modelo';
const JUEGO = 'Parece un juego, no la consola';
const ACCESORIO = 'Parece accesorio o refacción';

/** ¿Ese motivo dice que es otro artículo? Un lote o un accesorio no lo dicen. */
export const noEsElArticulo = (motivo) => [OTRO_MODELO, OTRA_VERSION, SIN_MODELO, JUEGO].includes(motivo) || (motivo ?? '').startsWith(NO_SON);
const NO_SON = 'No dice que sean';

const ROMANOS = { iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xv: 15, xvi: 16 };
// "Final Fantasy XVI" es "Final Fantasy 16"; "20V MAX" es la batería de DeWalt y no otra versión; la 1ª generación casi nunca se dice.
const igualar = (t) =>
  limpiar(String(t ?? '').replace(/['’´`](?=s\b)/gi, '')) // "Luigi's" y "Luigis"
    .replace(/(?<![a-z0-9])(?:iv|vi{1,3}|ix|xvi?)(?![a-z0-9])/g, (r) => ROMANOS[r])
    .replace(/\bparte? (?:i\b|(?=\d))/g, (p) => (p.endsWith('i') ? 'part 1' : 'part ')) // "The Last of Us Parte I"
    .replace(/\bversion (?=\d)/g, 'v') // "Keychron K2 Version 2" y "K2 V2"
    .replace(/\bcolour\b/g, 'color')
    .replace(/\b(now|buds|revolve|express|stick|premiere|4k)\+(?![a-z0-9])/g, '$1 plus') // "Galaxy Buds+"; "Alexa+" no es una versión
    .replace(/\bhdr10 plus\b/g, 'hdr10')
    // Los AirPods 4 con cancelación de ruido son otros y valen más.
    .replace(/\bairpods 4\b(?=.*(?<!\b(?:no|non|sin|without) (?:activ[ea] )?)(?:\banc\b|noise cancel|cancelacion))/g, 'airpods 4anc')
    .replace(/(?<=\bairpods 4anc\b.*)\banc\b/g, ' ')
    .replace(/\bmicro ?sd(?:hc|xc)?\b/g, 'micro sd')
    .replace(/\b\d+v max\b|\b1 gen\b/g, ' ');
// Los que traen número. En "Elden Ring PlayStation 5" dicen para qué consola es, no qué juego.
const CON_NUMERO = /^(ps[1345]|psdos2|n64)$/;
const paraJuego = (t) =>
  t
    .replace(/\bnintendo (?=(?:switch|wii|[23]ds)(?! sports)(?![a-z0-9]))|\bsony (?=dual(?:sense|shock)|playstation|ps[1345]|psdos2)|\bmicrosoft (?=xbox)/g, '')
    .replace(/\bseries x s\b/g, 'series x');

// El control de otra marca o el de gama alta no es el mismo, y la consola no es su control.
const CONTROL = /(?<![a-z0-9])(?:control|controles|controlador|controller|mando|dual ?sense|dual ?shock|joy ?con)(?![a-z0-9])/;
// "Control Xbox One" no es la consola; "Controlador DJ Pioneer DDJ-400" sí es el aparato, lo diga o no el anuncio.
const TIENE_CONTROL = /xbox|playstation|(?<![a-z0-9])(?:ps[1-5]|psdos2|switch|wii|n64|gamecube|tv|roku|chromecast|fire)(?![a-z0-9])/;
const SE_LLAMA_CONTROL = /control|mando|remot|gamepad|joystick|joy ?con|palanca|dual ?(?:sense|shock)/;
const OTRO_CONTROL =
  /(?<![a-z0-9])(?:elite|edge|adaptive|adaptativo|power ?a|pdp|victrix|razer|8bitdo|nacon|hori|gamesir|easysmx|turtle beach|thrustmaster|hyperkin|scuf|rematch)(?![a-z0-9])/;

// "Mando Sony PlayStation 5 DualSense Edge" entre las consolas; "Control y consola PS5" sí es la consola.
const SOLO_CONTROL =
  /^(?:(?:sony|microsoft|nintendo|original|oficial|official|genuine|nuevo|new|usado|used|\d) )*(?:control|controles|controlador|controllers?|mandos?|dual ?sense|dual ?shock|joy ?cons?)(?![a-z0-9])(?!.*\bconsol[ae]s?\b)/;

/** "Apple AirTag (4 piezas)" → 4: un paquete no vale lo que uno. */
export const piezasDe = (nombre) => /\((\d{1,2}) piezas\)/.exec(nombre)?.[1] ?? null;

/** Regresa una función: título → por qué no cuenta (o null si es el modelo buscado). */
export function comparador(consulta) {
  const piezas = piezasDe(consulta);
  if (piezas) {
    const comparar = comparador(consulta.replace(/\(\d+ piezas\)/, ' '));
    const lasTrae = frontera(`(?:${piezas}[ -]?(?:pack|pk|pcs|pzas?|piezas?|pieces?|count|ct|unidades|x|cameras?|camaras?)|(?:pack|paquete|set|juego|lote|lot|kit) (?:of |de |con )?${piezas})`);
    return (titulo) => {
      const t = limpiar(titulo);
      if (!lasTrae.test(t)) return `${NO_SON} ${piezas}`;
      const aviso = comparar(t.replace(lasTrae, ' '));
      return aviso === LOTE_O_PAQUETE ? null : aviso;
    };
  }
  if (esGenerico(consulta)) return () => SIN_MODELO;
  const consola = esConsola(consulta);
  const leer = consola ? igualar : (t) => paraJuego(igualar(t));
  const buscado = leer(consulta);
  const analizada = analizar(leer(String(consulta ?? '').replace(DICE_COLOR, ' ')));
  const { propias } = analizada;
  const esControl = CONTROL.test(buscado);
  const debeDecirlo = esControl && TIENE_CONTROL.test(buscado);
  const sinOtroControl = esControl && !OTRO_CONTROL.test(buscado);
  // Si el único número es el de la consola, el juego se compara por su nombre y la consola aparte.
  const esDeConsola = !consola && propias.length > 0 && analizada.modelos.every((m) => CON_NUMERO.test(m));
  const paraConsola = esDeConsola ? analizada.modelos.map(patronDe) : [];
  const modelos = esDeConsola ? [] : analizada.modelos;
  const pedidas = capacidades(buscado);
  const patrones = modelos.map(patronDe);
  // El número va pegado a su palabra: "Charge 5" no es "Charge 3 … x 5"; también vale "AirPods Pro … (2nd Gen)".
  const conNumero = (p, n) => frontera(`${p}(?:[\\s-]*${n}(?![a-z0-9])|(?![a-z0-9]).*(?<![a-z0-9])${n} gen)`);
  const partes = [];
  propias.forEach((p, i) => {
    if (/^\d+$/.test(p) && i > 0) partes[partes.length - 1] = conNumero(propias[i - 1], p);
    else partes.push(frontera(p));
  });
  const marcaSola = propias.length >= 3 && !/^\d+$/.test(propias[1]);
  // Un solo patrón, armado una vez: esto se corre con 100 títulos y el plan gratis da poco tiempo de cálculo.
  const ajenas = VARIANTES.filter((v) => !frontera(v).test(buscado));
  const otraVersion = ajenas.length ? frontera(`(?:${ajenas.join('|')})`) : null;
  // Lo buscado no dice número: si el anuncio lo trae justo después del nombre ("Color II", "Yeti X", "One S") o dice
  // "2ª generación", es otra versión. La primera generación sí cuenta: casi siempre es la que no lleva número.
  const sinNumero = !modelos.length && !propias.some((p) => /\d/.test(p));
  const otroNumero = sinNumero
    ? new RegExp(`(?<![a-z0-9])(?:${propias.at(-1)}[\\s-]+(?:${OTRO})|(?:[2-9]|1\\d) gen(?![a-z0-9]))`)
    : null;

  const esDelModelo = (t) => {
    if (!paraConsola.every((p) => p.test(t))) return false;
    if (patrones.length) {
      const cual = patrones.findIndex((p) => p.test(t));
      if (cual < 0) return false;
      // Un número corto ("M100") lo usan otras marcas: pide además la marca o la línea.
      const corto = modelos[cual].length <= 4 || /^\d+$/.test(modelos[cual]);
      return !corto || !partes.length || partes.some((p) => p.test(t));
    }
    const faltan = partes.filter((p) => !p.test(t)).length;
    // La marca (primera palabra) se suele omitir: "Switch OLED".
    return !faltan || (faltan === 1 && marcaSola && !partes[0].test(t));
  };

  return (titulo) => {
    const t = leer(titulo);
    if (!esDelModelo(t) || (debeDecirlo && !SE_LLAMA_CONTROL.test(t)) || (sinOtroControl && OTRO_CONTROL.test(t))) return OTRO_MODELO;
    if (otraVersion?.test(t) || otroNumero?.test(t) || otraCapacidad(pedidas, capacidades(t))) return OTRA_VERSION;
    if (consola && esJuego(t)) return JUEGO;
    if (consola && esDigital(t) !== esDigital(buscado)) return OTRA_VERSION;
    const limpio = sinIncluidos(titulo).trim();
    if ((consola && SOLO_CONTROL.test(t)) || (REFACCION.test(limpio) && !REFACCION.test(buscado))) return ACCESORIO;
    // "Bola para Logitech M570": es algo para ese aparato, no el aparato.
    const para = /^(.*?)\b(para|for|fits|compatible (con|with)|fur|pour)\b(.*)$/.exec(limpio);
    const mismoTipo = para && para[1].split(' ').some((p) => TIPOS.has(p) && buscado.split(' ').includes(p)); // se busca "Control Xbox One"
    if (para && !mismoTipo && !esDelModelo(para[1]) && esDelModelo(para[4])) return ACCESORIO;
    if (LOTE.test(t) && !LOTE.test(buscado)) return LOTE_O_PAQUETE;
    return null;
  };
}

const SIGLAS = new Set(['oled', 'se', 'sl', 'fe', 'xl', 'x', 's']);
const comoSeEscribe = (p) => (SIGLAS.has(p) ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1));

/**
 * Las versiones que más se anuncian de lo buscado, con su nombre completo, para que Pablo elija cuál es:
 * "Amazon Echo Dot" → "Amazon Echo Dot 3ª generación". `titulos` son los que el comparador marcó como otra versión.
 */
export function versionesDe(consulta, titulos) {
  const palabrasDe = consulta.split(' ');
  let donde = palabrasDe.findLastIndex((p) => analizar(p).orden.length);
  const ultima = analizar(consulta).orden.at(-1);
  if (donde < 0 || !ultima) return [];
  while (TIPOS.has(limpiar(palabrasDe[donde + 1]))) donde++; // "Apple Magic Keyboard 2", no "Apple Magic 2 Keyboard"
  const pedidas = capacidades(limpiar(consulta));
  const variante = `(?:${VARIANTES.join('|')})`;
  // "Series X/S" dice las dos: no es una versión.
  const letra = LETRAS.split('|').includes(ultima) ? '' : `|(?:${LETRAS})(?! (?:${LETRAS})(?![a-z0-9]))`;
  const digital = esConsola(consulta) ? '|digital' : ''; // "PS5 Slim Digital"
  const sigue = new RegExp(`(?<![a-z0-9])${ultima}[\\s-]+(?:(?:nest|modelo|model|edicion|slim) )?(${variante}(?: ${variante})*${letra}${digital}|[2-9])(?![a-z0-9])`);
  const veces = new Map();
  for (const titulo of titulos) {
    const t = limpiar(titulo);
    const despues = sigue.exec(t)?.[1];
    const gen = / ([2-9]|1\d) gen /.exec(` ${t} `)?.[1];
    // "Mini (1ª generación)" es la Mini; "Paperwhite 3 (7ª generación)" se conoce por su generación.
    const clave = (despues && !/\d/.test(despues) ? despues : (gen ?? despues)) ?? (pedidas.length ? capacidades(t).find((c) => !pedidas.includes(c)) : null);
    if (!clave) continue;
    const v = veces.get(clave) ?? { anuncios: 0, gen: 0, romanos: 0 };
    v.anuncios++;
    if (gen) v.gen++;
    if (/\bi{2,3}\b/i.test(titulo)) v.romanos++;
    veces.set(clave, v);
  }
  const nombre = (clave, v) => {
    if (/[gt]b$/.test(clave)) return consulta.replace(/\d+ ?[gt]b/i, clave.toUpperCase());
    const numero = v.gen * 2 >= v.anuncios ? `${clave}ª generación` : v.romanos * 2 >= v.anuncios && clave <= 3 ? 'I'.repeat(clave) : clave;
    return palabrasDe.toSpliced(donde + 1, 0, /^\d+$/.test(clave) ? numero : clave.split(' ').map(comoSeEscribe).join(' ')).join(' ');
  };
  return [...veces]
    .filter(([, v]) => v.anuncios >= 3)
    .sort((a, b) => b[1].anuncios - a[1].anuncios)
    .slice(0, 4)
    .map(([clave, v]) => ({ nombre: nombre(clave, v), anuncios: v.anuncios }));
}

const VERSIONES = new Set([...VARIANTES, ...LETRAS.split('|'), 'slim']);

// Qué es cada cosa, con una sola palabra para cada una.
const COSAS = new Map(
  Object.entries({
    mouse: 'mouse mice raton ratones trackball trackman',
    teclado: 'teclado keyboard',
    router: 'router ruteador modem',
    pantalla: 'pantalla monitor display tv television televisor',
    audifonos: 'audifonos audifono auriculares headset headphones headphone earbuds diadema airpods',
    bocina: 'bocina bocinas altavoz speaker speakers parlante',
    camara: 'camara camera webcam',
    control: 'control controles controller mando gamepad joy joycon',
    computadora: 'laptop notebook computadora pc desktop macbook',
    tablet: 'tablet ipad',
    celular: 'celular telefono phone smartphone iphone redmi poco moto xperia',
    reloj: 'reloj smartwatch watch',
    impresora: 'impresora printer',
    dock: 'dock docking base',
    cargador: 'cargador cargadores charger',
    bateria: 'bateria baterias battery',
    cable: 'cable cables',
    funda: 'funda fundas case estuche carcasa',
    correa: 'correa correas strap',
    mica: 'mica micas protector',
    soporte: 'soporte stand',
    lente: 'lente lens',
    refaccion: 'refaccion refacciones repuesto tapa filtro placa bisel',
  }).flatMap(([cosa, dichas]) => dichas.split(' ').map((p) => [p, cosa])),
);
// Si uno lo dice y el otro no, son dos cosas: "Cargador iPhone 13" no es el iPhone 13, ni "Control PS4" la consola.
const SIN_DUDA = /consola|cargador|bateria|cable|funda|correa|mica|soporte|lente|refaccion/;
const GALAXY = { tab: 'tablet', watch: 'reloj', fit: 'reloj', book: 'computadora' };

function cosasDe(nombre) {
  const t = limpiar(nombre);
  if (esConsola(nombre)) return esDigital(t) ? 'consola digital' : 'consola';
  const cosas = new Set();
  // "Laptop con cargador" es una laptop, y "Bocina para PC", una bocina.
  const p = t.split(/ (?:con|with|incluye) /)[0].split(' ');
  p.forEach((palabra, i) => {
    const cosa = palabra === 'galaxy' ? (/^buds/.test(p[i + 1]) ? 'audifonos' : (GALAXY[p[i + 1]] ?? 'celular')) : COSAS.get(palabra);
    if (cosa && !(TIPOS.has(palabra) && /^(para|for)$/.test(p[i - 1]))) cosas.add(cosa);
  });
  return [...cosas].sort().join(' ');
}
const mismaCosa = (a, b) => a === b || ((!a || !b) && !SIN_DUDA.test(a + b));

/**
 * ¿Dos nombres son el mismo artículo? Para tomar de referencia una venta propia: ante la duda, no. Al nombre más largo
 * le puede sobrar la marca o la línea ("Nighthawk R7000"), pero nada después del modelo ("Color II", "G502 Hero").
 * La app hace lo mismo sin internet (movil/src/datos/ventas.ts).
 */
export const mismoArticulo = (a, b) => sonElMismo(paraComparar(a), paraComparar(b));

/** Un nombre listo para compararlo con muchos (al importar una lista): lo tardado se hace una sola vez. */
export const paraComparar = (nombre) => ({
  normal: normalizar(nombre),
  limpio: ` ${limpiar(nombre)} `,
  cosas: cosasDe(nombre),
  // Hasta el primer número: "JBL Flip 6 12 horas de batería" no es una batería.
  empieza: cosasDe(/^\D*\d\S*/.exec(nombre)?.[0] ?? nombre),
  capacidades: capacidades(limpiar(nombre)),
  // La segunda vuelta es para "SoundLink Color negro", que trae las dos cosas.
  palabras: [false, true].map((conColor) => analizar(nombre, conColor).orden),
});

export const sonElMismo = (x, y) =>
  x.normal === y.normal ||
  (mismaCosa(x.cosas, y.cosas) && !otraCapacidad(x.capacidades, y.capacidades) && !esParaElOtro(x, y) && x.palabras.some((p, i) => mismasPalabras(p, y.palabras[i])));

/**
 * ¿Podría ser el mismo, si uno solo describe más? Sirve para preguntar, no para darlo por hecho: "Air Jordan 1 Mid" y "Tenis Nike Air
 * Jordan 1 Mid Chicago".
 */
export function podriaSer(x, y) {
  if (!mismaCosa(x.empieza, y.empieza) || otraCapacidad(x.capacidades, y.capacidades) || esParaElOtro(x, y)) return false;
  const [corto, largo] = [x.palabras[0], y.palabras[0]].sort((a, b) => a.length - b.length);
  if (!distingue(corto) || !corto.every((p) => largo.includes(p))) return false;
  const sigue = largo[Math.max(...corto.map((p) => largo.lastIndexOf(p))) + 1] ?? '';
  return !/^\d+$/.test(sigue) && !largo.some((p) => VERSIONES.has(p) && !corto.includes(p));
}

/** "Lente para Canon T7": es algo para ese aparato, no el aparato. */
const esParaElOtro = (x, y) =>
  (!x.cosas || x.cosas !== y.cosas) && [[x, y], [y, x]].some(([a, b]) => / (?:para|for) (\S+)/.exec(a.limpio)?.[1] === b.palabras[0][0] && !/ (?:para|for) /.test(b.limpio));

const distingue = (p) => p.length > 1 || /[a-z]\d|\d[a-z]/.test(p.join(''));

function mismasPalabras(x, y) {
  const [corto, largo] = x.join('').length <= y.join('').length ? [x, y] : [y, x];
  if (!distingue(corto)) return false;
  let falta = corto.join('');
  for (const p of largo) {
    if (falta && falta.startsWith(p)) falta = falta.slice(p.length);
    else if (!falta || VERSIONES.has(p) || !/^[a-z]{3,}$/.test(p)) return false;
  }
  return !falta;
}
