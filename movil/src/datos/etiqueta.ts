/** Leer el modelo en el texto de una etiqueta. Solo texto: no usa cámara ni internet. */

// Palabras que parecen modelo pero no lo son.
const NO_MODELO = /^(\d+(gb|tb|mb|mah|w|v|hz|mm|cm|in)|v\d|usb\d?|hdmi\d?|\d{1,4})$/i;
const CONTRASENA = /contrase[nñ]a|password|passphrase|(wifi|wi-fi|network|security|wpa2?|wep)\s*(key|clave|pw)|clave (de )?(la )?red/i;
// Renglones con datos del aparato o de su dueño que no son el modelo.
const PRIVADO = /\b(ssid|wpa2?|wep|pin|imei|meid|serial|serie|mac)\b|\bs\/?n\b/i;

const DICE_MODELO = /\b(?:modelo?|m\/n)\b\.?(.*)$/i;

/** ¿Se alcanza a leer una contraseña (por ejemplo, la del WiFi en un router)? */
export const traeContrasena = (lineas: string[] | null) => lineas?.some((l) => CONTRASENA.test(l)) ?? false;

const pareceModelo = (t: string) => t.length >= 4 && t.length <= 15 && /[A-Za-z]/.test(t) && /\d/.test(t) && !NO_MODELO.test(t);
const partes = (l: string) => l.split(/[\s,;:()]+/).map((t) => t.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')).filter(Boolean);

const privado = (l: string) => CONTRASENA.test(l) || PRIVADO.test(l);

// Quita los renglones privados; si solo traen el título ("Password:"), también el dato de abajo.
function sinPrivados(lineas: string[]): string[] {
  return lineas.filter((l, i) => {
    if (privado(l)) return false;
    const arriba = lineas[i - 1];
    const esDatoDeArriba = arriba != null && privado(arriba) && !partes(arriba).some(pareceModelo);
    return !esDatoDeArriba || DICE_MODELO.test(l);
  });
}

/**
 * Posibles números de modelo de la etiqueta: mezclan letras y números, de 4 a 15 caracteres
 * (ej. CFI-2015, A2084, WH-1000XM4). Primero los que vienen junto a "Modelo"; luego los más largos.
 */
export function modelosEnEtiqueta(lineas: string[]): string[] {
  const utiles = sinPrivados(lineas);
  const junto = utiles.flatMap((l, i) => {
    const m = DICE_MODELO.exec(l);
    if (!m) return [];
    const aqui = partes(m[1]).filter(pareceModelo);
    return aqui.length ? aqui.slice(0, 1) : partes(utiles[i + 1] ?? '').filter(pareceModelo).slice(0, 1);
  });
  const demas = utiles.flatMap(partes).filter(pareceModelo).sort((a, b) => b.length - a.length);
  return [...new Set([...junto, ...demas].map((t) => t.toUpperCase()))].slice(0, 3);
}

const palabra = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').trim().split(' ')[0];

/**
 * ¿El producto del catálogo es de la marca que se ve? Un número solo no basta: "M110" también es una
 * bomba de aceite. La marca debe ser la que reconoció la IA o estar escrita en la etiqueta.
 */
export function mismaMarca(delCatalogo: string | null, deLaIa: string | null, lineas: string[]): boolean {
  const marca = palabra(delCatalogo ?? '');
  if (marca.length < 2) return false;
  if (deLaIa) return palabra(deLaIa) === marca;
  return sinPrivados(lineas).some((l) => l.split(/\s+/).some((t) => palabra(t) === marca));
}

const clave = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** La opción cuyo número de modelo aparece tal cual en la etiqueta; null si ninguna o si hay duda. */
export function opcionEnEtiqueta(lineas: string[], opciones: string[]): string | null {
  const leidos = new Set(sinPrivados(lineas).flatMap(partes).map(clave));
  const coinciden = opciones.filter((o) => partes(o).some((t) => clave(t).length >= 4 && /[A-Za-z]/.test(t) && /\d/.test(t) && leidos.has(clave(t))));
  return coinciden.length === 1 ? coinciden[0] : null;
}
