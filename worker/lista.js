// Importar ventas (y compras) de una lista: el respaldo de la app, un CSV de Excel o la tabla que da Muse, en archivo o
// pegada. Primero se revisa sin guardar: qué es nuevo, qué está repetido, qué artículo del inventario se vendió y qué se
// contradice con lo guardado. Eso último no se resuelve solo: lo decide Pablo.
import { DANADO, esConsola, modelosEn, nombreConModelo, paraComparar, podriaSer, sonElMismo, traeNumero } from './coincide.js';
import { leerCsv } from './csv.js';
import {
  CAMPOS_OPERACION, cambiarOperacion, codigoDe, completarOperacion, ErrorDatos, fallar, hoyMexico, insertarOperacion, insertarProducto,
  limpiarOperacion, limpiarProducto, MAX_NOTAS, MAX_TEXTO, situacionDe,
} from './operaciones.js';
import { normalizar } from './util.js';

const MAX_LETRAS = 1024 * 1024;
const MAX_FILAS = 2000;
const LOTE = 50;
const DIAS_PARECIDA = 3; // la misma venta apuntada con otra fecha
const CANDIDATOS = 4;

// ---------- La tabla y sus columnas ----------

/** Los encabezados de cada dato: primero los que lo nombran sin duda; luego los que solo sirven si no hay otro mejor. */
const COLUMNAS = {
  codigo_articulo: [/^(codigo (de |del )?(articulo|revende|anuncio)|codigo r|clave|sku|ref(erencia)?)$/],
  codigo_barras: [/^(codigo( de)? barras|barcode|upc|ean|gtin)$/, /^codigo$/],
  producto: [
    /^((nombre|titulo)( del?( la)? (producto|articulo|anuncio|publicacion))?|producto|articulo|(item|product|listing)( name| title)?|title)$/,
    /^(name|anuncio|publicacion)$/,
  ],
  descripcion: [/^(descripcion|description|texto)( del anuncio)?$/],
  modelo: [/^(modelo|model)$/],
  marca: [/^(marca|brand)$/],
  categoria: [/^(categoria|category)$/],
  variante: [/^variante$/],
  precio_publicado: [/^(precio|price) .*(public|lista|pedido|original|inicial|anunci|listed|asking)|^(list(ed|ing)?|asking) price$/],
  precio_compra: [/^(precio|price|costo|cost) .*(compra|purchase)|^(purchase|buy|buying) price$/, /^(compra|costo|cost|pague|pagado)$/],
  precio_nuevo_ref: [/^precio nuevo( ref)?$/],
  precio_venta: [
    /^(precio|price|monto|importe|total) .*(vent|vend|final|real|sold|sale)|^(sold|sale|selling|final) price$|^sold for$|^venta$/,
    /^(precio|price|monto|importe|total|amount)$/,
  ],
  fecha_publicado: [/^(fecha|dia|date) .*(public|listed)|^(publicado el|listed( on)?|(listed|listing) date)$/],
  fecha_compra: [/^(fecha|dia|date) .*(compra|purchase|bought)|^(comprado el|purchase date|bought on)$/],
  fecha_apartado: [/^fecha( de)? apartado$/],
  fecha_descartado: [/^(fecha( de)? descart(ado|e)|descartado)$/],
  fecha_venta: [/^(fecha|dia|date) .*(vent|vend|sold|sale)|^(vendido el|sold on|(sold|sale) date)$/, /^(fecha|date|dia)$/],
  lugar_compra: [/^lugar( de)?( compra)?$/],
  canal: [/^(canal|donde( se vendio)?|lugar de venta|plataforma|channel|platform)$/],
  envio_mxn: [/^(envio|shipping)$/],
  otros_gastos_mxn: [/^(otros( gastos)?|gastos|expenses)$/],
  notas: [/^(notas?|notes?|comentarios?|observaciones)$/],
  verificado_por: [/^verificado por$/],
  trae_cargador: [/^(trae )?cargador$/],
  trae_caja: [/^(trae )?caja$/],
  enlace_anuncio: [/^(enlace|link|url)( (del? )?(anuncio|publicacion))?$/],
  condicion: [/^(condicion|condition|estado del (articulo|producto))$/],
  // A veces dice si se vendió y a veces cómo está el artículo: se ve en cada renglón.
  estado: [/^(estado|estatus|status|situacion|disponibilidad|availability|vendido|sold)$/],
};
const nombreColumna = (t) =>
  normalizar(t).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b(mxn|mx|pesos)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** En qué columna viene cada dato: { producto: 0, precio_venta: 2, ... }. */
function ubicar(encabezados) {
  const nombres = encabezados.map(nombreColumna);
  const donde = {};
  for (const vuelta of [0, 1]) {
    for (const [dato, patrones] of Object.entries(COLUMNAS)) {
      if (donde[dato] !== undefined || !patrones[vuelta]) continue;
      const i = nombres.findIndex((n, j) => patrones[vuelta].test(n) && !Object.values(donde).includes(j));
      if (i >= 0) donde[dato] = i;
    }
  }
  return donde;
}

/**
 * Busca la tabla en el texto, aunque traiga un saludo antes o algo escrito después. Una columna que solo dice «Precio» puede ser el
 * real o el publicado: `precioEs` ('venta' o 'publicado') trae lo que contestó Pablo.
 */
function leerTabla(contenido, precioEs) {
  if (contenido.length > MAX_LETRAS) fallar('La lista es demasiado grande (máximo 1 MB)');
  const lineas = contenido.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  for (let i = 0; i < Math.min(lineas.length, 40); i++) {
    for (const sep of ['\t', ';', ',', '|']) {
      if (!lineas[i].includes(sep)) continue;
      const encabezados = (leerCsv(lineas[i], sep)[0] ?? []).map((e) => e.replace(/[*`]/g, '').trim());
      const donde = ubicar(encabezados);
      if ((donde.producto ?? donde.descripcion ?? donde.codigo_articulo) === undefined) continue;
      if ((donde.precio_venta ?? donde.precio_compra ?? donde.precio_publicado) === undefined) continue;
      // Una lista de puras compras puede decir solo «fecha».
      if (donde.precio_venta === undefined && donde.precio_compra !== undefined) donde.fecha_compra ??= donde.fecha_venta;
      if (donde.fecha_compra === donde.fecha_venta) delete donde.fecha_venta;
      const precio = encabezados[donde.precio_venta];
      const precioDudoso = precio && donde.precio_publicado === undefined && !COLUMNAS.precio_venta[0].test(nombreColumna(precio)) ? precio : null;
      if (precioDudoso && precioEs === 'publicado') {
        donde.precio_publicado = donde.precio_venta;
        delete donde.precio_venta;
      }
      const filas = leerCsv(lineas.slice(i + 1).join('\n'), sep).filter(
        // Ni la raya de las tablas (|---|---|) ni lo que se escribió después de la tabla son artículos.
        (f) => !f.every((c) => /^[\s:=–—-]*$/.test(c)) && !/^```/.test(f[0].trim()) && (encabezados.length < 3 || f.filter((c) => c.trim()).length > 1),
      );
      if (!filas.length) fallar('La lista trae los encabezados, pero ningún artículo');
      if (filas.length > MAX_FILAS) fallar(`Máximo ${MAX_FILAS} artículos por lista`);
      return { encabezados, donde, filas, precioDudoso };
    }
  }
  return fallar('No encontré los encabezados. El primer renglón debe decir qué es cada columna, por ejemplo: producto, precio_venta, fecha_venta');
}

// ---------- Datos escritos de muchas formas ----------

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const EN_INGLES = { jan: 'ene', apr: 'abr', aug: 'ago', set: 'sep', dec: 'dic' };
const EN_NUMEROS = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/;

const iso = (anio, mes, dia) => `${anio.length === 2 ? `20${anio}` : anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

/** "16/10/2026" es día/mes, salvo que la lista entera solo tenga sentido como mes/día. null si no trae fechas así. */
function ordenDe(fechas) {
  const pares = fechas.map((f) => EN_NUMEROS.exec(f)).filter(Boolean);
  if (!pares.length) return null;
  return pares.some((m) => m[2] > 12) && !pares.some((m) => m[1] > 12) ? 'mes/día' : 'día/mes';
}

/** "2026-10-16", "16/10/2026", "16 de octubre de 2026" y "Oct 16, 2026" → "2026-10-16". */
export function comoFecha(valor, orden = 'día/mes') {
  const crudo = String(valor ?? '').trim();
  // Con hora y zona ("2026-10-16T03:12:00Z") se pasa al día de México.
  if (/^\d{4}-\d\d-\d\dT.*(z|[+-]\d\d:?\d\d)$/i.test(crudo) && !Number.isNaN(Date.parse(crudo))) return hoyMexico(new Date(crudo));
  const t = normalizar(crudo);
  const deAnio = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t);
  const enNumeros = EN_NUMEROS.exec(t);
  // El último que parezca mes: en «martes 6 de octubre» no es marzo.
  const mes = (t.match(/[a-z]{3,}/g) ?? []).map((p) => EN_INGLES[p.slice(0, 3)] ?? p.slice(0, 3)).findLast((p) => MESES.includes(p));
  let f = '';
  if (deAnio) f = iso(...deAnio.slice(1));
  else if (enNumeros) f = orden === 'mes/día' ? iso(enNumeros[3], enNumeros[1], enNumeros[2]) : iso(enNumeros[3], enNumeros[2], enNumeros[1]);
  else if (mes) f = iso(/(?<!\d)20\d\d(?!\d)/.exec(t)?.[0] ?? '', MESES.indexOf(mes) + 1, /(?<!\d)\d{1,2}(?!\d|:)/.exec(t)?.[0] ?? '');
  const existe = /^\d{4}(-\d\d){2}$/.test(f) && new Date(`${f}T12:00:00Z`).toJSON()?.startsWith(f); // el 31 de febrero no
  return existe ? f : fallar(`No entiendo la fecha «${crudo.slice(0, 40)}»`);
}

/** "$1,200 MXN", "1200 pesos", "1.200" y "1200,00" → "1200". */
export function comoDinero(valor) {
  const t = String(valor).trim();
  if (/usd|us\$|dlls|d[oó]lar/i.test(t)) fallar(`«${t.slice(0, 30)}» está en dólares; escribe el precio en pesos`);
  const n = t.replace(/\([^)]*\)|mxn?\$?|pesos|m\.\s?n\.?|[$\s]/gi, '');
  return /^\d{1,3}(\.\d{3})+(,\d{1,2})?$|^\d+,\d{1,2}$/.test(n) ? n.replace(/\./g, '').replace(',', '.') : n;
}

// Como lo dicen Marketplace y Muse. "Nuevo" es sellado: no hay otro para lo nuevo.
const CONDICION = [
  ['como_nuevo', /como nuev|like new|semi ?nuev|excelente/],
  ['con_detalles', /detalle|aceptable|regular|\bfair\b/],
  ['sellado', /sellad|sealed|^(brand )?new\b|^nuev/],
  ['usado_bueno', /buen|good|^(usad|used)/],
];
const sinGuiones = (v) => normalizar(v).replace(/_/g, ' ');
const comoCondicion = (v) => CONDICION.find(([, patron]) => patron.test(sinGuiones(v)))?.[0] ?? null;
const comoCanal = (v) => {
  const t = sinGuiones(v);
  return /market|facebook|\bfb\b/.test(t) ? 'marketplace' : /persona|person\b|local|mano/.test(t) ? 'en_persona' : 'otro';
};
/** ¿El renglón dice que se vendió? true, false o null si esa columna habla de otra cosa. */
const comoVendido = (v) => {
  const t = sinGuiones(v);
  if (/^no\b|^(false|0)$|dispon|activ|public|pend|apart|reserv|borrador|avail|draft|listed|inventario/.test(t)) return false;
  return /^(si|yes|true|1|x|✓|✅)$|vend|sold|entregad|complet/.test(t) ? true : null;
};

// El código va al final del anuncio: «R-0042». En medio del texto puede ser un modelo.
const CODIGO = /(?:^|\s)r-(\d{4,6})[\s.)]*$/i;
const codigoEn = (t) => Number(CODIGO.exec(t)?.[1] ?? 0) || null;

const lista = (t) => new Set(t.split(/\s+/).filter(Boolean));
// Cómo está o cómo se vende, no cuál es.
const SOBRA = lista(`nuevo nueva nuevos nuevas seminuevo seminueva seminuevos seminuevas semi usado usada usados usadas sellado sellada sellados
  selladas original originales excelente excelentes perfecto perfecta perfectos perfectas impecable impecables buen bueno buena buenos buenas
  estado condicion condiciones funciona funcionan funcionando funcional garantia liberado liberada liberados desbloqueado desbloqueada remato
  remate barato barata urge oferta negociable poco poca uso detalle detalles como muy casi al en de del y con sin factura caja completo completa
  completos completas used sealed unlocked`);
// Solo en español: en inglés suele ser parte del nombre («GoPro Hero 7 White», «Jordan 4 Military Black»).
const COLOR = lista(`negro negra negros negras blanco blanca blancos blancas gris grises plata plateado plateada azul azules rojo roja rojos rojas
  verde verdes rosa rosas dorado dorada grafito morado morada morados moradas amarillo amarilla lila turquesa cafe naranja violeta celeste
  crema rosado rosada titanio obsidiana lavanda multicolor camuflaje medianoche neon beige coral vino fucsia salmon menta`);
const TONO = lista('sierra pacifico alpino espacial estelar natural cielo marino oscuro oscura claro clara mate brillante metalico perla neon medianoche');
// Al final: "talla 27", "27 mx", "batería 85%", "al 100", "10/10", "2 controles".
const FINAL =
  /\s+(?:(?:talla|n[uú]mero|size)\s*(?:\d+(?:[.,]\d+)?(?:\s*(?:mx|us|cm))?|xs|s|ch|m|g|l|x{1,2}[gl]|eg|unitalla)|\d+(?:[.,]\d+)?\s*(?:mx|us|cm)|(?:bater[ií]a\s*)?(?:(?:al?|de)\s*)?\d+\s*%|al\s+100|\d+\s*\/\s*10|(?:\d+|un|una|dos|tres|cuatro) (?:controles|control|mandos?|juegos?|cables?|fundas?|estuches?|correas?|accesorios))$/i;
// Sin batería o sin control no vale lo mismo: eso se queda en el nombre.
const INCLUYE = /\s+(?:con|sin(?=\s+(?:caja|cargador|accesorios|detalles|fallas|uso|abrir|estrenar)\b)|incluye|incluyendo|para|with|c\/|\+)\s+/gi;
const SEPARA = /\s+[-–—·|:]\s+|\s*[,;|([]\s*/g;
// Donde deja de decir qué es y empieza a decir cómo está o cómo se vende.
const DESCRIBE =
  /\s+(?:resistente|ideal|excelentes?|perfect[oa]s?|impecables?|buen|muy|casi|como\s+nuev[oa]s?|semi\s?nuev[oa]s?|nuev[oa]s?|usad[oa]s?|funciona\w*|en\s+(?:buen|excelente|perfect|su\b|caja|venta|oferta|remate)\w*|reci[eé]n|apenas|poco\s+uso|garant[ií]a|liberad[oa]|desbloquead[oa]|libres?\s+(?:de|para)|(?:no\s+tiene|sin)\s+(?:ning[uú]na?|bloqueos?|icloud|reportes?|golpes?|rayones|problemas?|detalles?|fallas?|fallos|da[ñn]os)|(?:nada|no(?:\s+est[aá])?)\s+(?:bloquead|da[ñn]ad|golpead|rayad|reportad|rot)[oa]|env[ií]os?|entregas?|acepto|negociable|urge|remato|oferta|vendo)(?=[\s.,;:!)]|$)/gi;
const ANUNCIA = /^[¡!\s]*(?:se\s+venden?|vendo|en\s+venta|venta\s+de|remato|oferta|urge(?:\s+vender)?)[!:,.\s]+(?=\S)/i;
const VERSION = /\d|\b(?:pro|max|ultra|lite|mini|plus|oled|slim|digital|edici[oó]n|edition|gps|lte|cellular)\b/i;
const DE_CONSOLA = /\b(?:xbox|playstation|ps\s?\d|nintendo|switch|wii)\b/i;

const BLOQUEADO = /(?<!\b(?:no|sin|nunca) )\bbloquead[oa]s?\b/i;

/** ¿Ese pedazo del título ya dice qué modelo es, sin perder ningún otro número de modelo? */
const diceCual = (corto, titulo) => (traeNumero(corto) || esConsola(corto)) && modelosEn(titulo).every((m) => modelosEn(corto).includes(m));

/**
 * Nombre limpio para comparar ventas: "Bocina JBL Flip 6 roja excelente estado" → "Bocina JBL Flip 6". Solo se quita del final lo que
 * describe cómo está o qué trae. Lo que la app no conoce se queda, porque puede ser la versión: "Air Jordan 1 Mid", "Yeezy 350 V2".
 * Lo dañado lo sigue diciendo: "iPhone 11 negro, no prende" → "iPhone 11 no prende".
 */
export function nombreDeLista(anuncio, modelo) {
  const titulo = anuncio.replace(ANUNCIA, '');
  // Lo que se corta no puede decir otro modelo ni para qué consola es: "FIFA 23 para PS4".
  const cabe = (antes, cola) => diceCual(antes, titulo) && (esConsola(antes) || !DE_CONSOLA.test(cola));
  const cortar = (t, patron, sirve) => {
    const corte = [...t.matchAll(patron)].find((m) => sirve(t.slice(0, m.index), t.slice(m.index + m[0].length)));
    return corte ? t.slice(0, corte.index) : t;
  };
  let corto = cortar(titulo, INCLUYE, cabe);
  for (const patron of [SEPARA, DESCRIBE]) corto = cortar(corto, patron, (antes, cola) => cabe(antes, cola) && !VERSION.test(cola));
  corto = corto.replace(SEPARA, ' ').replace(/[\])]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (;;) {
    const p = corto.split(' ');
    const [penultima, ultima] = p.slice(-2).map((x) => normalizar(x).replace(/[^a-z0-9]/g, ''));
    const deColor = COLOR.has(penultima) && TONO.has(ultima);
    const palabraColor = p.at(-1) === 'color' && !/(?:boy|soundlink) color$/i.test(corto); // "Game Boy color" se llama así
    const sigue = FINAL.test(corto)
      ? corto.replace(FINAL, '')
      : deColor
        ? p.slice(0, -2).join(' ')
        : !ultima || SOBRA.has(ultima) || COLOR.has(ultima) || palabraColor
          ? p.slice(0, -1).join(' ')
          : corto;
    if (sigue === corto || !(sigue.includes(' ') || /\d/.test(sigue))) break;
    corto = sigue;
  }
  const limpio = corto || titulo;
  const dano = (DANADO.exec(titulo) ?? BLOQUEADO.exec(titulo))?.[0].trim();
  return nombreConModelo(dano && !limpio.includes(dano) ? `${limpio} ${dano}` : limpio, modelo);
}

const DATOS = [
  'condicion', 'precio_compra', 'fecha_compra', 'lugar_compra', 'precio_publicado', 'fecha_publicado', 'fecha_apartado', 'precio_venta',
  'fecha_venta', 'canal', 'envio_mxn', 'otros_gastos_mxn', 'precio_nuevo_ref', 'fecha_descartado', 'verificado_por', 'trae_cargador',
  'trae_caja', 'enlace_anuncio',
];

/**
 * Un renglón ya limpio: { o: la operación, p: el producto, id: el de su código R-0042 }. Falla con el motivo. `real` es el precio de
 * venta que confirmó Pablo cuando la lista no lo trae. En el respaldo de la app (`deLaApp`) el nombre ya es el bueno.
 */
function leerRenglon(celda, { orden, hoy, real, deLaApp }) {
  const crudo = {};
  const notas = [celda('notas')];
  for (const dato of DATOS) {
    const valor = celda(dato);
    if (!valor) continue;
    if (dato.startsWith('fecha')) crudo[dato] = comoFecha(valor, orden);
    else if (/^(precio|envio|otros)/.test(dato)) crudo[dato] = comoDinero(valor);
    else if (dato === 'canal') crudo[dato] = comoCanal(valor);
    else if (dato !== 'condicion') crudo[dato] = valor;
    else if (!(crudo[dato] = comoCondicion(valor))) notas.push(`Estado: ${valor}`);
  }
  const estado = celda('estado');
  const vendido = estado ? comoVendido(estado) : null;
  if (estado && vendido === null && !(crudo.condicion ??= comoCondicion(estado))) notas.push(`Estado: ${estado}`);
  if (Number(crudo.precio_venta) === 0) delete crudo.precio_venta;
  // Lo que sigue a la venta no es una venta, aunque traiga precio y fecha.
  if (vendido === false) delete crudo.precio_venta;
  if (vendido === false && !crudo.precio_compra) return { que: 'sin-vender' };

  const descripcion = celda('descripcion');
  const titulo = celda('producto') || descripcion;
  const id =
    (Number(/^r?[\s-]*(\d{1,6})$/i.exec(celda('codigo_articulo'))?.[1] ?? 0) || null) ??
    codigoEn(celda('codigo_barras')) ??
    codigoEn(descripcion) ??
    codigoEn(celda('notas'));
  if (!titulo && !id) fallar('Falta el nombre del artículo');
  // Se vendió, pero no dice en cuánto. El precio publicado no sirve, porque pudo haber regateo: se le pregunta a Pablo.
  const faltaReal = !crudo.precio_venta && vendido !== false && (vendido || crudo.fecha_venta || (crudo.precio_publicado && !crudo.precio_compra));
  if (faltaReal && real) crudo.precio_venta = real;
  if (!crudo.precio_venta && !crudo.precio_compra && !faltaReal) fallar('Falta el precio');
  // En una lista la fecha es obligatoria: "hoy" no tiene sentido para ventas pasadas.
  if ((crudo.precio_venta || faltaReal) && !crudo.fecha_venta) fallar('Falta la fecha de venta');
  if (crudo.precio_compra && !crudo.fecha_compra) fallar('Falta la fecha de compra');
  if (crudo.fecha_venta > hoy || crudo.fecha_compra > hoy) fallar('Esa fecha todavía no llega; revisa el día y el mes');

  const p = titulo
    ? limpiarProducto({
        nombre: (deLaApp ? titulo : nombreDeLista(titulo, celda('modelo'))).slice(0, MAX_TEXTO),
        modelo: celda('modelo'),
        marca: celda('marca'),
        categoria: celda('categoria'),
        variante: celda('variante'),
        codigo_barras: /^\d{8,14}$/.exec(celda('codigo_barras').replace(/[\s-]/g, ''))?.[0],
      })
    : null;
  const limpia = limpiarOperacion({ ...crudo, notas: notas.filter(Boolean).join('. ').slice(0, MAX_NOTAS) });
  if (faltaReal && !real) return { que: 'falta-precio', p, id, publicado: limpia.precio_publicado, fecha: limpia.fecha_venta };
  const o = completarOperacion(limpia);
  return { o, p, id, tipo: o.precio_venta != null ? 'venta' : 'compra' };
}

// ---------- Contra lo guardado ----------

/** Los artículos por nombre. Si los números no son los mismos no es el mismo artículo: así no se compara todo con todo. */
function directorio() {
  const nombres = new Map();
  const porNumeros = new Map();
  const de = (nombre) => {
    const clave = normalizar(nombre);
    if (!nombres.has(clave)) {
      const listo = paraComparar(nombre);
      const numeros = listo.palabras[0].join('').replace(/\D/g, '');
      nombres.set(clave, { listo, numeros, articulos: [], producto: null });
      if (!porNumeros.has(numeros)) porNumeros.set(numeros, []);
      porNumeros.get(numeros).push(nombres.get(clave));
    }
    return nombres.get(clave);
  };
  /** El nombre igual primero y luego los que son el mismo artículo. Se pregunta cuando ya están todos los nombres. */
  const mismos = (nombre) => {
    const n = de(nombre);
    return (n.mismos ??= [n, ...porNumeros.get(n.numeros).filter((otro) => otro !== n && sonElMismo(n.listo, otro.listo))]);
  };
  return { de, mismos };
}

const igual = (a, b, tipo) => a[`precio_${tipo}`] === b[`precio_${tipo}`] && a[`fecha_${tipo}`] === b[`fecha_${tipo}`];
/** La misma venta: que una traiga la compra y la otra no, no las hace distintas. */
const mismaVenta = (a, b) => igual(a, b, 'venta') && (a.precio_compra == null || b.precio_compra == null || igual(a, b, 'compra'));
const mismo = (a, b, tipo) => (tipo === 'venta' ? mismaVenta(a, b) : igual(a, b, 'compra'));
const dias = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
const parecida = (a, b) =>
  a.fecha_venta != null &&
  (a.fecha_venta === b.fecha_venta || (a.precio_venta === b.precio_venta && dias(a.fecha_venta, b.fecha_venta) <= DIAS_PARECIDA));

/** Lo que cambia en un artículo guardado: al venderlo solo se llena lo que faltaba; si Pablo eligió la lista, manda la lista. */
function mezclar(guardado, o, mandaLista) {
  const falta = (k) => guardado[k] == null || (guardado[k] === 0 && k.endsWith('_mxn'));
  const trae = Object.fromEntries(Object.entries(o).filter(([k, v]) => v != null && (mandaLista || falta(k) || k.endsWith('_venta'))));
  // Sus notas no se borran: se juntan.
  if (trae.notas && guardado.notas) trae.notas = guardado.notas.includes(trae.notas) ? guardado.notas : `${guardado.notas}. ${trae.notas}`.slice(0, MAX_NOTAS);
  return completarOperacion({ ...guardado, ...(o.fecha_venta && { fecha_descartado: null }), ...trae });
}
/** Lo que la lista dice distinto y no se va a cambiar, para que Pablo lo sepa antes de guardar. */
function avisoDeOtros(guardado, o) {
  const otros = [['precio_compra', 'compra'], ['precio_publicado', 'publicación']].filter(([k]) => o[k] != null && guardado[k] != null && o[k] !== guardado[k]);
  return otros.map(([k, que]) => `Precio de ${que}: la lista dice $${o[k]} y se queda el guardado, $${guardado[k]}`).join('. ') || undefined;
}

const resumen = (op) => ({
  id: op.id,
  nombre: op.producto,
  situacion: situacionDe(op),
  precio_compra: op.precio_compra,
  fecha_compra: op.fecha_compra,
  precio_venta: op.precio_venta,
  fecha_venta: op.fecha_venta,
});

/**
 * Dice qué pasaría con cada renglón (`que`): nueva, vende (un artículo del inventario), cambia (uno ya guardado, porque Pablo lo
 * eligió), repetida, omitida, sin-vender, error, falta-precio (el real) o decidir. `decisiones` trae lo que Pablo eligió, { renglón:
 * 'nueva' | 'omitir' | id }, y `precios`, en cuánto se vendió lo que no lo decía, { renglón: pesos }.
 */
async function revisar(env, { texto, decisiones, precios, precioEs }) {
  const { encabezados, donde, filas, precioDudoso } = leerTabla(texto, precioEs);
  const orden = ordenDe(filas.flatMap((f) => Object.keys(donde).filter((d) => d.startsWith('fecha')).map((d) => (f[donde[d]] ?? '').trim())));
  const hoy = hoyMexico();
  const deLaApp = encabezados.includes('precio_nuevo_ref'); // ninguna otra lista trae esa columna
  const renglones = filas.map((fila, i) => {
    // El apóstrofo lo pone el respaldo de la app para que Excel no lea «-5» como fórmula.
    const celda = (dato) => (fila[donde[dato]] ?? '').replace(/^'(?=[=+\-@])/, '').replace(/\*\*/g, '').trim();
    const f = { linea: i + 2, titulo: celda('producto') || celda('descripcion') };
    try {
      return { ...f, ...leerRenglon(celda, { orden, hoy, real: precios[f.linea], deLaApp }) };
    } catch (e) {
      if (!(e instanceof ErrorDatos)) throw e;
      return { ...f, que: 'error', error: e.message };
    }
  });

  const [{ results: guardados }, { results: productos }] = await env.DB.batch([
    env.DB.prepare('SELECT o.*, p.nombre AS producto, p.codigo_barras FROM operaciones o JOIN productos p ON p.id = o.producto_id ORDER BY o.id'),
    env.DB.prepare('SELECT id, nombre, codigo_barras FROM productos ORDER BY id'),
  ]);
  const nombres = directorio();
  const deBarras = new Map(); // código de barras → producto
  const porId = new Map();
  for (const p of productos) {
    nombres.de(p.nombre).producto ??= p;
    if (p.codigo_barras) deBarras.set(p.codigo_barras, { ...p, articulos: [] });
  }
  for (const op of guardados) {
    porId.set(op.id, op);
    nombres.de(op.producto).articulos.push(op);
    deBarras.get(op.codigo_barras)?.articulos.push(op);
  }
  for (const f of renglones) if (f.p) nombres.de(f.p.nombre);

  /** Lo guardado que es el mismo artículo y que ningún otro renglón ha usado. */
  const usados = new Map(); // artículo → renglón que ya lo usó
  const mismosDe = (f) =>
    [...new Set([...(deBarras.get(f.p.codigo_barras)?.articulos ?? []), ...nombres.mismos(f.p.nombre).flatMap((n) => n.articulos)])].filter(
      (op) => !usados.has(op),
    );
  const seParece = (f, op) => podriaSer(nombres.de(f.p.nombre).listo, nombres.de(op.producto).listo);

  const usar = (f, que, op) => {
    usados.set(op, f.linea);
    Object.assign(f, { que, id: op.id, antes: op, articulos: [resumen(op)] });
    if (que === 'repetida') return;
    try {
      f.despues = mezclar(op, f.o, que === 'cambia');
      if (que === 'cambia' && CAMPOS_OPERACION.every((k) => (op[k] ?? null) === (f.despues[k] ?? null))) {
        f.que = 'repetida'; // ya se había corregido
        delete f.despues;
      }
      if (que === 'vende') f.aviso = avisoDeOtros(op, f.o);
    } catch (e) {
      if (!(e instanceof ErrorDatos)) throw e;
      usados.delete(op);
      Object.assign(f, { que: 'error', error: `${codigoDe(op.id)}: ${e.message}` });
    }
  };
  const elegir = (f, op) => usar(f, f.tipo === 'venta' && !op.fecha_venta ? 'vende' : 'cambia', op);
  const preguntar = (f, motivo, candidatos, repetido) => {
    if (decisiones[f.linea] === 'nueva' && f.p) {
      // Si el envío se repite, esa ya quedó guardada.
      const ya = mismosDe(f).find((x) => mismo(x, f.o, f.tipo));
      return ya ? usar(f, 'repetida', ya) : nueva(f);
    }
    return Object.assign(f, { que: 'decidir', motivo, repetido, articulos: candidatos.slice(0, CANDIDATOS).map(resumen) });
  };
  const nueva = (f) => {
    f.que = 'nueva';
    if (f.id && !porId.has(f.id)) f.aviso = `El código ${codigoDe(f.id)} no está en la app: se guarda con uno nuevo`;
  };

  const faltan = () => renglones.filter((f) => !f.que);
  // 1. Lo que Pablo ya decidió.
  for (const f of faltan()) {
    const op = porId.get(decisiones[f.linea]);
    if (decisiones[f.linea] === 'omitir') f.que = 'omitida';
    else if (op && !usados.has(op)) elegir(f, op);
  }
  // 2. Lo que trae el código R-0042 del artículo. En el nombre solo cuenta si además es ese artículo.
  for (const f of faltan()) {
    let op = porId.get(f.id);
    const enTitulo = op ? null : porId.get(codigoEn(f.titulo));
    if (enTitulo && nombres.mismos(f.titulo.replace(CODIGO, '')).includes(nombres.de(enTitulo.producto))) op = enTitulo;
    if (!op) {
      if (!f.p) Object.assign(f, { que: 'error', error: `No hay ningún artículo con el código ${codigoDe(f.id)}` });
    } else if (usados.has(op)) {
      // Ese artículo ya es de otro renglón: no se vuelve a ofrecer.
      f.titulo ||= op.producto;
      preguntar(f, 'repetida-en-lista', [], usados.get(op));
    } else if (f.p && op !== enTitulo && normalizar(f.titulo) !== normalizar(op.producto) && !mismosDe(f).includes(op) && !seParece(f, op)) {
      preguntar(f, 'otro-nombre', [op]);
    }
    else if (f.tipo === 'venta' && !op.fecha_venta) op.fecha_descartado ? preguntar(f, 'descartado', [op]) : usar(f, 'vende', op);
    else if (igual(op, f.o, f.tipo)) usar(f, 'repetida', op);
    else preguntar(f, 'otros-datos', [op]);
  }
  // 3. Lo que ya está guardado igual, y lo que se compró el mismo día y al mismo precio.
  for (const f of faltan()) {
    const op = mismosDe(f).find((x) => mismo(x, f.o, f.tipo));
    if (op) usar(f, 'repetida', op);
  }
  // Con el mismo precio y el mismo día basta que el nombre se parezca: así una lista ya importada no vuelve a preguntar.
  for (const f of faltan()) {
    const op = guardados.find((x) => mismo(x, f.o, f.tipo) && !usados.has(x) && seParece(f, x));
    if (op) usar(f, 'repetida', op);
  }
  for (const f of faltan()) {
    const op = f.tipo === 'venta' && f.o.precio_compra != null && mismosDe(f).find((x) => !x.fecha_venta && !x.fecha_descartado && igual(x, f.o, 'compra'));
    if (op) usar(f, 'vende', op);
  }
  // Lo que no dice en cuánto se vendió no se pregunta si esa venta ya está guardada.
  for (const f of renglones.filter((r) => r.que === 'falta-precio')) {
    const op = porId.get(f.id) ?? (f.p && mismosDe(f).find((x) => x.fecha_venta === f.fecha));
    if (op?.fecha_venta && !usados.has(op)) usar(f, 'repetida', op);
    else if (op) f.titulo ||= op.producto;
    else if (!f.p) Object.assign(f, { que: 'error', error: `No hay ningún artículo con el código ${codigoDe(f.id)}` });
  }
  // 4. Lo demás: es nuevo o hay que preguntar.
  const anteriores = new Map(); // nombre → renglones ya vistos
  for (const f of renglones) {
    if (!f.p) continue;
    if (!f.que) {
      const mismos = f.tipo === 'venta' ? mismosDe(f) : [];
      const cabe = (x) => parecida(x, f.o) || (!x.fecha_venta && !x.fecha_descartado && !(x.fecha_compra > f.o.fecha_venta));
      // Los que solo se parecen van al final: por ellos se pregunta.
      if (f.tipo === 'venta') mismos.push(...guardados.filter((x) => cabe(x) && !usados.has(x) && !mismos.includes(x) && seParece(f, x)));
      const casi = mismos.filter((x) => parecida(x, f.o));
      const sinVender = mismos.filter((x) => cabe(x) && !x.fecha_venta);
      // Con códigos distintos son dos artículos, aunque todo lo demás sea igual.
      const otro = nombres
        .mismos(f.p.nombre)
        .flatMap((n) => anteriores.get(n) ?? [])
        .find((x) => x.tipo === f.tipo && mismo(x.o, f.o, f.tipo) && !(f.id && x.id && f.id !== x.id));
      if (casi.length || otro || sinVender.length) {
        preguntar(f, casi.length ? 'parecida' : otro ? 'repetida-en-lista' : 'sin-vender', [...casi, ...sinVender], casi.length ? undefined : otro?.linea);
      } else nueva(f);
    }
    if (f.que === 'omitida') continue;
    const n = nombres.de(f.p.nombre);
    if (!anteriores.has(n)) anteriores.set(n, []);
    anteriores.get(n).push(f);
  }

  // El producto de lo nuevo: el que ya está en el catálogo si es el mismo artículo.
  const productosNuevos = [];
  for (const f of renglones.filter((r) => r.que === 'nueva')) {
    f.producto = deBarras.get(f.p.codigo_barras) ?? nombres.mismos(f.p.nombre).find((n) => n.producto)?.producto;
    if (!f.producto) {
      f.producto = f.p;
      productosNuevos.push(f.p);
      nombres.de(f.p.nombre).producto = f.p;
      if (f.p.codigo_barras) deBarras.set(f.p.codigo_barras, f.p);
    }
    // Lo que decía la lista y no quedó en el nombre no se pierde.
    const dice = new Set(normalizar(f.producto.nombre).split(' '));
    if (normalizar(f.titulo).split(' ').some((palabra) => !dice.has(palabra))) {
      f.o.notas = [f.o.notas, `En la lista: ${f.titulo}`].filter(Boolean).join('. ').slice(0, MAX_NOTAS);
    }
  }
  return { renglones, productosNuevos, orden, encabezados, donde, precioDudoso };
}

async function guardar(env, renglones, productosNuevos) {
  const enLotes = async (sentencias) => {
    const respuestas = [];
    for (let i = 0; i < sentencias.length; i += LOTE) respuestas.push(...(await env.DB.batch(sentencias.slice(i, i + LOTE))));
    return respuestas;
  };
  const creados = await enLotes(productosNuevos.map((p) => insertarProducto(env, p)));
  creados.forEach((r, i) => (productosNuevos[i].id = r.results[0].id));
  await enLotes([
    ...renglones.filter((f) => f.que === 'nueva').map((f) => insertarOperacion(env, { ...f.o, producto_id: f.producto.id })),
    ...renglones.filter((f) => f.despues).flatMap((f) => cambiarOperacion(env, f.antes, f.despues)),
  ]);
}

/** Revisa la lista y, si `guarda` es true, guarda lo que quedó claro. Lo que falta por decidir no se guarda. */
export async function importarLista(env, { texto, decisiones, precios, precioEs, guarda = false }) {
  const { renglones, productosNuevos, orden, encabezados, donde, precioDudoso } = await revisar(env, {
    texto: String(texto ?? ''),
    decisiones: decisiones ?? {},
    precios: precios ?? {},
    precioEs,
  });
  if (guarda) await guardar(env, renglones, productosNuevos);
  const leidas = Object.values(donde);
  return {
    ok: true,
    guardada: guarda,
    orden,
    /** La columna que solo dice «Precio», para preguntar si es el real o el publicado. */
    precioDudoso,
    columnas: Object.entries(donde).map(([dato, i]) => ({ dato, columna: encabezados[i] })),
    ignoradas: encabezados.filter((e, i) => e && !leidas.includes(i)),
    productosNuevos: productosNuevos.length,
    renglones: renglones.map(({ linea, que, tipo, titulo, p, o, id, fecha, publicado, error, aviso, motivo, repetido, articulos }) => ({
      linea,
      que,
      tipo,
      titulo,
      nombre: p?.nombre ?? articulos?.[0]?.nombre ?? titulo,
      precio: o?.[`precio_${tipo}`],
      fecha: o?.[`fecha_${tipo}`] ?? fecha,
      publicado,
      id,
      error,
      aviso,
      motivo,
      repetido,
      articulos,
    })),
  };
}
