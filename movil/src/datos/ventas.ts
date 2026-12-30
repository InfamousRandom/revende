/** "Vendí $X": la última venta propia de ese mismo modelo. Sin internet; el servidor compara igual (`mismoArticulo` en worker/coincide.js). */
import { normal } from './formato';
import type { Articulo } from './tipos';

const lista = (t: string) => new Set(t.split(/\s+/).filter(Boolean));
// Dicen qué es o de qué color, no cuál.
const NO_DICE_CUAL = lista(`mouse raton teclado keyboard router ruteador modem monitor pantalla display tv televisor television audifonos audifono
  auriculares headset headphones diadema bocina bocinas altavoz speaker camara camera webcam control controller mando consola console videoconsola
  laptop notebook portatil computadora pc desktop tablet celular telefono phone smartphone impresora printer escaner cargador charger receptor
  adaptador microfono disco reloj smartwatch proyector reproductor base dock docking inalambrico inalambrica wireless alambrico cableado optico
  optica usb bluetooth gaming gamer wifi wi fi de del la el los las con para por y the for with and of a original nuevo nueva usado usada negro
  negra black blanco blanca white gris gray grey plata plateado silver azul blue rojo roja red verde green rosa pink dorado gold grafito morado
  purple amarillo modelo model marca version edicion edition gen generacion`);
// "Color negro" lo describe; "SoundLink Color" es el nombre.
const DICE_COLOR = /\bcolou?r (?=negr|black|blanc|white|gris|gr[ae]y|plat|silver|azul|blue|roj|red\b|verde|green|ros[ae]|pink|dorad|gold|grafito|morad|purple|amarill|naranja|orange|beige|cafe|marron|brown)/g;
const VERSIONES = lista('pro max ultra lite mini plus oled air se slim fe digital nano xl');
const MEDIDA = /^\d+(gb|tb|mb|mah|w|v|hz|mm|cm|in|p|k)$/;

function partes(nombre: string, conColor: boolean) {
  const palabras = normal(nombre)
    .replace(DICE_COLOR, conColor ? '$&' : '')
    .replace(/\bplay ?station ?(\d)/g, 'ps$1')
    .replace(/\bps (\d)\b/g, 'ps$1')
    .replace(/\b(\d+) (gb|tb|mb|hz|mm)\b/g, '$1$2')
    .split(' ')
    .filter(Boolean);
  const propias = palabras.filter((p) => !MEDIDA.test(p) && !NO_DICE_CUAL.has(p));
  return {
    propias,
    // "WH-1000XM4" y "WH1000XM4" son lo mismo: se comparan pegados.
    junto: propias.join(''),
    versiones: propias.filter((p) => VERSIONES.has(p)).sort().join(' '),
    medidas: palabras.filter((p) => MEDIDA.test(p)).sort().join(' '),
  };
}

/** ¿Son el mismo modelo? Ante la duda, no: la app no debe decir que ya se vendió algo que era otra cosa. */
export function mismoModelo(a: string, b: string): boolean {
  // La segunda vuelta es para "SoundLink Color negro", que trae las dos cosas.
  return normal(a) === normal(b) || iguales(partes(a, false), partes(b, false)) || iguales(partes(a, true), partes(b, true));
}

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

/** La venta más reciente de ese modelo; null si nunca se ha vendido. */
export function ultimaVenta(articulos: Articulo[], nombre: string): { precio: number; fecha: string; veces: number } | null {
  const ventas = articulos.filter((a) => a.fechaVenta && a.precioVenta != null && mismoModelo(a.nombre, nombre));
  if (!ventas.length) return null;
  const ultima = ventas.reduce((m, a) => (a.fechaVenta! > m.fechaVenta! || (a.fechaVenta === m.fechaVenta && a.id > m.id) ? a : m));
  return { precio: ultima.precioVenta!, fecha: ultima.fechaVenta!, veces: ventas.length };
}
