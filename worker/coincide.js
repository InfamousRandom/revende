// ¿El anuncio es del modelo que se buscó? Google, eBay y Mercado Libre contestan con lo "parecido":
// al buscar "Logitech M100" también traen el M196 o un repuesto. Aquí se decide por el título; lo que
// no coincide se marca (no se quita) y no cuenta para el rango.
import { normalizar } from './util.js';

const palabras = (t) => new Set(t.split(/\s+/).filter(Boolean));

// Qué es el aparato, no cuál. "Logitech Cordless Mouse" no dice el modelo.
const TIPOS = palabras(`mouse mice raton ratones teclado keyboard router ruteador modem monitor pantalla display tv television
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
  gold grafito graphite morado purple amarillo color modelo model marca version edicion edition`);
const VARIANTES = ['pro', 'max', 'ultra', 'lite', 'mini', 'plus', 'oled'];
const UNIDAD = /^\d+(gb|tb|mb|mah|w|v|hz|khz|mhz|ghz|mm|cm|in|p|k|g|mbps|gbps|dpi|fps|pulgadas)$/;
// Clase de WiFi o de USB: la comparten muchos modelos.
const CLASE = /^((n|ac|ax|be)\d{3,4}|usb\d*|wifi\d*|ps2|80211\w*)$/;
const ANIO = /^(19|20)\d\d$/;

const limpiar = (t) =>
  normalizar(t)
    .replace(/play ?station ?(\d)/g, 'ps$1')
    .replace(/\bps (\d)\b/g, 'ps$1')
    .replace(/ps\/2/g, ' ')
    .replace(/(\d)[.,](\d)/g, '$1$2')
    .replace(/(\d+) (gb|tb|mb|ghz|mhz|hz|dpi|mm|pulgadas)\b/g, '$1$2')
    .replace(/[^a-z0-9+-]+/g, ' ')
    .trim();

const frontera = (patron) => new RegExp(`(?<![a-z0-9])${patron}(?![a-z0-9])`);
// "wh-1000xm4" también se escribe "WH1000XM4" o "WH 1000 XM4"; "R7000" no es "R7000P", pero sí "R7000v2".
const patronDe = (clave) => frontera(`${clave.match(/[a-z]+|\d+/g).map((s) => [...s].join('-?')).join('[\\s-]*')}(?:[\\s-]*v\\d+)?`);

/** Separa lo que se busca en números de modelo, palabras propias y palabras genéricas. */
function analizar(consulta) {
  const modelos = [];
  const propias = [];
  let tipos = 0;
  for (const cruda of limpiar(consulta).split(' ')) {
    const p = cruda.replace(/^[-+]+|[-+]+$/g, '');
    const junta = p.replace(/[-+]/g, '');
    if (!junta || RELLENO.has(p) || UNIDAD.test(junta) || ANIO.test(junta)) continue;
    if (TIPOS.has(p) || CLASE.test(junta)) tipos++;
    else if ((/[a-z]/.test(junta) && /\d/.test(junta) && junta.length >= 3) || /^\d{3,}$/.test(junta)) modelos.push(junta);
    else propias.push(...p.split(/[-+]/).filter(Boolean));
  }
  return { modelos, propias, tipos };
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

/** Título sin lo que solo describe lo incluido, para buscar palabras de accesorio. */
export const sinIncluidos = (titulo) => ` ${limpiar(normalizar(titulo).replace(NUMERO_DE_PARTE, ' ')).replace(INCLUIDO, ' ').replace(/[^a-z0-9+]+/g, ' ').trim()} `;

/** Regresa una función: título → por qué no cuenta (o null si es el modelo buscado). */
export function comparador(consulta) {
  if (esGenerico(consulta)) return () => 'Falta el modelo';
  const { modelos, propias } = analizar(consulta);
  const buscado = limpiar(consulta);
  const patrones = modelos.map(patronDe);
  const palabrasPropias = propias.map((p) => frontera(p));

  const esDelModelo = (t) => {
    if (patrones.length) {
      const cual = patrones.findIndex((p) => p.test(t));
      if (cual < 0) return false;
      // Un número corto ("M100") lo usan otras marcas: pide además la marca o la línea.
      const corto = modelos[cual].length <= 4 || /^\d+$/.test(modelos[cual]);
      return !corto || !palabrasPropias.length || palabrasPropias.some((p) => p.test(t));
    }
    const faltan = palabrasPropias.filter((p) => !p.test(t)).length;
    // La marca (primera palabra) se suele omitir: "Switch OLED".
    return !faltan || (faltan === 1 && propias.length >= 3 && !palabrasPropias[0].test(t));
  };

  return (titulo) => {
    const t = limpiar(titulo);
    if (!esDelModelo(t)) return 'Es otro modelo';
    const variante = VARIANTES.find((v) => frontera(v).test(t) && !frontera(v).test(buscado));
    if (variante) return 'Es otra versión';
    const limpio = sinIncluidos(titulo).trim();
    if (REFACCION.test(limpio) && !REFACCION.test(buscado)) return 'Parece accesorio o refacción';
    // "Bola para Logitech M570": es algo para ese aparato, no el aparato.
    const para = /^(.*?)\b(para|for|fits|compatible (con|with)|fur|pour)\b(.*)$/.exec(limpio);
    const mismoTipo = para && para[1].split(' ').some((p) => TIPOS.has(p) && buscado.split(' ').includes(p)); // se busca "Control Xbox One"
    if (para && !mismoTipo && !esDelModelo(para[1]) && esDelModelo(para[4])) return 'Parece accesorio o refacción';
    if (LOTE.test(t) && !LOTE.test(buscado)) return 'Parece lote o paquete';
    return null;
  };
}
