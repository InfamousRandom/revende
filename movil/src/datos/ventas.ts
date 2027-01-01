/** "Vendí $X": la última venta propia de ese mismo modelo. Sin internet; el servidor compara igual (`mismoArticulo` en worker/coincide.js). */
import { diasEntre, normal } from './formato';
import type { Articulo, OperacionApi } from './tipos';

const lista = (t: string) => new Set(t.split(/\s+/).filter(Boolean));
// Dicen qué es, no cuál.
const TIPOS = lista(`mouse raton teclado keyboard router ruteador modem monitor pantalla display tv televisor television audifonos audifono
  auriculares headset headphones diadema bocina bocinas altavoz speaker camara camera webcam control controller mando consola console videoconsola
  laptop notebook portatil computadora pc desktop tablet celular telefono phone smartphone impresora printer escaner cargador charger receptor
  adaptador microfono disco reloj smartwatch proyector reproductor base dock docking inalambrico inalambrica inalambricos wireless alambrico cableado
  optico optica usb bluetooth gaming gamer wifi wi fi digital`);
const RELLENO = lista(`de del la el los las con para por y the for with and of a original nuevo nueva usado usada negro negra black blanco blanca white
  gris gray grey plata plateado silver azul blue rojo roja red verde green rosa pink dorado gold grafito morado purple amarillo modelo model marca
  version edicion edition gen`);
// "Color negro" lo describe; "SoundLink Color" es el nombre.
const DICE_COLOR = /\bcolou?r (?=negr|black|blanc|white|gris|gr[ae]y|plat|silver|azul|blue|roj|red\b|verde|green|ros[ae]|pink|dorad|gold|grafito|morad|purple|amarill|naranja|orange|beige|cafe|marron|brown)/g;
const VERSIONES = lista('pro max ultra lite mini plus oled air se slim fe nano xl');
const MEDIDA = /^\d+(gb|tb|mb|mah|w|v|hz|mm|cm|in|p|k)$/;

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
  }).flatMap(([cosa, dichas]) => dichas.split(' ').map((p): [string, string] => [p, cosa])),
);
// Si uno lo dice y el otro no, son dos cosas: "Cargador iPhone 13" no es el iPhone 13, ni "Control PS4" la consola.
const SIN_DUDA = /consola|cargador|bateria|cable|funda|correa|mica|soporte|lente|refaccion/;
const GALAXY: Record<string, string> = { tab: 'tablet', watch: 'reloj', fit: 'reloj', book: 'computadora' };

const DE_CONSOLA = lista('consola console videoconsola digital portatil portable gaming');
const CONSOLA =
  /^(?:(?:sony|microsoft|sega|valve) )?(?:(?:nintendo )?(?:switch(?: (?:2|oled|lite|v[12]))*|wii(?: (?:u|mini))?|(?:new )?(?:nintendo )?[23]ds(?: (?:xl|ll))?|ds(?:i|lite)?(?: (?:lite|xl))?|gamecube|n64|s?nes|game ?boy(?: (?:pocket|color|advance|sp))*)|super nintendo|ps[1-5](?: (?:slim|pro|fat|disc|disco))*|psp(?: (?:go|\d{4}))?|(?:ps|playstation) vita(?: slim)?|xbox(?: (?:360|one|series|x|s|e|slim|elite))*|genesis|dreamcast|steam deck(?: (?:oled|lcd))?)$/;

const limpiar = (nombre: string) =>
  normal(nombre.replace(/(\d)\+/g, '$1 plus ')) // "Galaxy S21+"
    .replace(/\bplay ?station ?(\d)/g, 'ps$1')
    .replace(/\bps (\d)\b/g, 'ps$1')
    .replace(/\bnintendo 64\b/g, 'n64')
    // "2da generación", "2ª gen" y "Gen 2" → "2 gen"; "Color II" → "Color 2".
    .replace(/\b(\d{1,2})(?:st|nd|rd|th|da|ra|ta|va|era|a)? gen(?:eracion|eration)?\b/g, '$1 gen')
    .replace(/\bgen(?:eracion|eration)? (\d{1,2})\b(?! gen)/g, '$1 gen')
    .replace(/\bii\b/g, '2')
    .replace(/\biii\b/g, '3')
    .replace(/\b(\d+) (gb|tb|mb|hz|mm)\b/g, '$1$2');

function cosasDe(limpio: string): string {
  const palabras = limpio.replace(DICE_COLOR, '').split(' ');
  if (CONSOLA.test(palabras.filter((p) => !DE_CONSOLA.has(p) && !RELLENO.has(p) && !MEDIDA.test(p) && !/^(19|20)\d\d$/.test(p)).join(' '))) {
    // La PlayStation 5 y la Xbox One S sin lector de discos valen menos; la Series S nunca lo trae.
    return palabras.includes('digital') && !/\bseries s\b/.test(limpio) ? 'consola digital' : 'consola';
  }
  const cosas = new Set<string>();
  // "Laptop con cargador" es una laptop, y "Bocina para PC", una bocina.
  const p = limpio.split(/ (?:con|with|incluye) /)[0].split(' ');
  p.forEach((palabra, i) => {
    const sigue = p[i + 1] ?? '';
    const cosa = palabra === 'galaxy' ? (sigue.startsWith('buds') ? 'audifonos' : (GALAXY[sigue] ?? 'celular')) : COSAS.get(palabra);
    if (cosa && !(TIPOS.has(palabra) && /^(para|for)$/.test(p[i - 1] ?? ''))) cosas.add(cosa);
  });
  return [...cosas].sort().join(' ');
}

function partes(limpio: string) {
  const palabras = limpio.split(' ').filter(Boolean);
  const propias = palabras.filter((p) => !MEDIDA.test(p) && !TIPOS.has(p) && !RELLENO.has(p));
  return {
    propias,
    // "WH-1000XM4" y "WH1000XM4" son lo mismo: se comparan pegados.
    junto: propias.join(''),
    versiones: propias.filter((p) => VERSIONES.has(p)).sort().join(' '),
    medidas: palabras.filter((p) => MEDIDA.test(p)).sort().join(' '),
  };
}

function leer(nombre: string) {
  const limpio = limpiar(nombre);
  // La segunda vuelta es para "SoundLink Color negro", que trae las dos cosas.
  return { limpio, cosas: cosasDe(limpio), vueltas: [partes(limpio.replace(DICE_COLOR, '')), partes(limpio)] };
}
type Leido = ReturnType<typeof leer>;

// En vivo se compara lo que se ve con todas las ventas: cada nombre se lee una sola vez.
const leidos = new Map<string, Leido>();
function leido(nombre: string): Leido {
  let l = leidos.get(nombre);
  if (!l) leidos.set(nombre, (l = leer(nombre)));
  return l;
}

/** ¿Son el mismo modelo? Ante la duda, no: la app no debe decir que ya se vendió algo que era otra cosa. */
export function mismoModelo(a: string, b: string): boolean {
  const [x, y] = [leido(a), leido(b)];
  if (x.limpio === y.limpio) return true;
  const mismaCosa = x.cosas === y.cosas || ((!x.cosas || !y.cosas) && !SIN_DUDA.test(x.cosas + y.cosas));
  return mismaCosa && !esParaElOtro(x, y) && x.vueltas.some((v, i) => iguales(v, y.vueltas[i]));
}

/** "Lente para Canon T7": es algo para ese aparato, no el aparato. */
const esParaElOtro = (x: Leido, y: Leido) =>
  (!x.cosas || x.cosas !== y.cosas) &&
  [[x, y], [y, x]].some(([a, b]) => / (?:para|for) (\S+)/.exec(` ${a.limpio}`)?.[1] === b.vueltas[0].propias[0] && !/\b(?:para|for)\b/.test(b.limpio));

function iguales(x: ReturnType<typeof partes>, y: ReturnType<typeof partes>): boolean {
  if (x.versiones !== y.versiones || (x.medidas && y.medidas && x.medidas !== y.medidas)) return false;
  const [corto, largo] = x.junto.length <= y.junto.length ? [x, y] : [y, x];
  if (corto.propias.length < 2 && !/[a-z]\d|\d[a-z]/.test(corto.junto)) return false;
  // Al largo le puede sobrar la marca o la línea ("Nighthawk R7000"), pero nada después del modelo ("G502 Hero").
  let falta = corto.junto;
  for (const p of largo.propias) {
    if (falta && falta.startsWith(p)) falta = falta.slice(p.length);
    else if (!falta || !/^[a-z]{3,}$/.test(p)) return false;
  }
  return !falta;
}

const UN_ANIO = 365 * 86_400_000;
const mediana = (numeros: number[]) => {
  const orden = [...numeros].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return Math.round(orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2);
};
/** Tus ventas de ese modelo en el último año, con lo que ya está en el celular: salen al instante, sin esperar al servidor. */
export function resumenDeVentas(operaciones: OperacionApi[], nombre: string) {
  const desde = new Date(Date.now() - UN_ANIO).toISOString().slice(0, 10);
  const ventas = operaciones.filter((o) => o.precio_venta != null && o.fecha_venta && o.fecha_venta >= desde && mismoModelo(o.producto, nombre));
  if (!ventas.length) return null;
  const precios = ventas.map((o) => o.precio_venta!);
  const dias = ventas.flatMap((o) => (o.fecha_compra ? [diasEntre(o.fecha_compra, o.fecha_venta!)] : []));
  return { rango: { n: precios.length, mediana: mediana(precios), min: Math.min(...precios), max: Math.max(...precios) }, diasMediana: dias.length ? mediana(dias) : null };
}

/** La venta más reciente de ese modelo; null si nunca se ha vendido. De una tarjeta, `exacta`: otro número ya es otra. */
export function ultimaVenta(articulos: Articulo[], nombre: string, exacta = false): { precio: number; fecha: string; veces: number } | null {
  const ventas = articulos.filter((a) => a.fechaVenta && a.precioVenta != null && (exacta ? normal(a.nombre) === normal(nombre) : mismoModelo(a.nombre, nombre)));
  if (!ventas.length) return null;
  const ultima = ventas.reduce((m, a) => (a.fechaVenta! > m.fechaVenta! || (a.fechaVenta === m.fechaVenta && a.id > m.id) ? a : m));
  return { precio: ultima.precioVenta!, fecha: ultima.fechaVenta!, veces: ventas.length };
}
