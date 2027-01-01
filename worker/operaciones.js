// Un artículo comprado o vendido (tabla `operaciones`): qué datos lleva, sus reglas, su situación y el
// historial de cambios. Lo usan las rutas del historial, la importación de listas y la sincronización.
import { nombreConModelo } from './coincide.js';
import { normalizar } from './util.js';

const CONDICIONES = ['sellado', 'como_nuevo', 'usado_bueno', 'con_detalles'];
// Cómo se confirmó el modelo: solo lo verificado entra al inventario.
const VERIFICADO_POR = ['codigo', 'etiqueta', 'confirmado'];
const CANALES = ['en_persona', 'marketplace', 'otro'];
export const MAX_TEXTO = 120;
export const MAX_NOTAS = 1000;
const MAX_PESOS = 10_000_000;
export const AHORA = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** Un dato que no se puede guardar: el mensaje le llega a Pablo tal cual. */
export class ErrorDatos extends Error {}
export const fallar = (mensaje) => {
  throw new ErrorDatos(mensaje);
};

const DIA_MEXICO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' });
/** Fecha de hoy en México como 'AAAA-MM-DD' (valor por defecto de compra y venta). */
export const hoyMexico = (cuando = new Date()) => DIA_MEXICO.format(cuando);

/** 42 → "R-0042": va al final del anuncio para relacionar anuncio, venta e inventario. */
export const codigoDe = (id) => `R-${String(id).padStart(4, '0')}`;

// ---------- Limpieza de datos ----------

export function texto(valor, campo, max = MAX_TEXTO) {
  if (valor === undefined || valor === null) return null;
  const t = String(valor).replace(/\s+/g, ' ').trim();
  if (t.length > max) fallar(`${campo}: máximo ${max} caracteres`);
  return t || null;
}

// Acepta 8200, "8200", "$8,200" o "8,200.00"; guarda pesos enteros.
export function pesos(valor, campo) {
  if (valor === undefined || valor === null || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(String(valor).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) fallar(`${campo}: escribe una cantidad válida`);
  if (n > MAX_PESOS) fallar(`${campo}: cantidad demasiado grande`);
  return Math.round(n);
}

export function fecha(valor, campo) {
  if (valor === undefined || valor === null || valor === '') return null;
  const t = String(valor).trim();
  const d = new Date(`${t}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) {
    fallar(`${campo}: usa el formato AAAA-MM-DD`);
  }
  return t;
}

export function opcion(valor, campo, opciones) {
  if (valor === undefined || valor === null || valor === '') return null;
  if (!opciones.includes(valor)) fallar(`${campo}: usa ${opciones.join(', ')}`);
  return valor;
}
export const condicion = (valor) => opcion(valor, 'Condición', CONDICIONES);

/** La dirección de un anuncio. De la de Facebook se quita lo que solo sirve para rastrear quién la abrió. */
export function enlace(valor) {
  const t = texto(valor, 'Enlace del anuncio', 2000);
  if (!t) return null;
  const url = URL.parse(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  if (!url || !url.hostname.includes('.')) fallar('Enlace del anuncio: pega la dirección completa, como https://www.facebook.com/marketplace/item/…');
  if (/(^|\.)facebook\.com$/.test(url.hostname) && /^\/marketplace\/item\//.test(url.pathname)) url.search = '';
  url.protocol = 'https:';
  if (url.href.length > 500) fallar('Enlace del anuncio: máximo 500 caracteres');
  return url.href;
}

// Sí, no o no se sabe (null). Del CSV llega como texto.
function siONo(valor, campo) {
  if (valor === undefined || valor === null || valor === '') return null;
  const v = normalizar(valor);
  if (['1', 'si', 'true'].includes(v)) return 1;
  if (['0', 'no', 'false'].includes(v)) return 0;
  return fallar(`${campo}: usa sí o no`);
}

// ---------- Datos de una operación ----------

export const CAMPOS_OPERACION = [
  'producto_id', 'condicion', 'precio_compra', 'fecha_compra', 'lugar_compra', 'precio_publicado',
  'fecha_publicado', 'fecha_apartado', 'precio_venta', 'fecha_venta', 'canal', 'envio_mxn', 'otros_gastos_mxn',
  'precio_nuevo_ref', 'notas', 'fecha_descartado', 'verificado_por', 'trae_cargador', 'trae_caja', 'enlace_anuncio', 'precio_aprobado',
];
/** Lo que no se apunta en el historial del artículo. */
const SIN_HISTORIAL = ['producto_id', 'precio_nuevo_ref', 'precio_aprobado'];

/** Valida y limpia los campos presentes en `c` (los ausentes no se tocan). */
export function limpiarOperacion(c) {
  const o = {};
  const hay = (k) => Object.prototype.hasOwnProperty.call(c, k);
  if (hay('producto_id')) {
    const id = Number(c.producto_id);
    if (!Number.isInteger(id) || id <= 0) fallar('Elige un producto');
    o.producto_id = id;
  }
  if (hay('condicion')) o.condicion = condicion(c.condicion);
  // Sin valor se queda lo que ya tenía (o 'confirmado' si es nuevo): nunca se guarda vacío.
  if (c.verificado_por != null) o.verificado_por = opcion(c.verificado_por, 'Cómo se verificó', VERIFICADO_POR) ?? 'confirmado';
  if (hay('trae_cargador')) o.trae_cargador = siONo(c.trae_cargador, 'Trae cargador');
  if (hay('trae_caja')) o.trae_caja = siONo(c.trae_caja, 'Trae caja');
  if (hay('canal')) o.canal = opcion(c.canal, 'Dónde se vendió', CANALES);
  for (const [k, nombre] of [
    ['precio_compra', 'Precio de compra'],
    ['precio_publicado', 'Precio publicado'],
    ['precio_venta', 'Precio de venta'],
    ['envio_mxn', 'Envío'],
    ['otros_gastos_mxn', 'Otros gastos'],
    ['precio_nuevo_ref', 'Precio nuevo de referencia'],
    ['precio_aprobado', 'Precio para publicar'],
  ]) {
    if (hay(k)) o[k] = pesos(c[k], nombre);
  }
  for (const [k, nombre] of [
    ['fecha_compra', 'Fecha de compra'],
    ['fecha_publicado', 'Fecha de publicación'],
    ['fecha_apartado', 'Fecha de apartado'],
    ['fecha_venta', 'Fecha de venta'],
    ['fecha_descartado', 'Fecha de descarte'],
  ]) {
    if (hay(k)) o[k] = fecha(c[k], nombre);
  }
  if (hay('lugar_compra')) o.lugar_compra = texto(c.lugar_compra, 'Lugar de compra');
  if (hay('enlace_anuncio')) o.enlace_anuncio = enlace(c.enlace_anuncio);
  if (hay('notas')) o.notas = texto(c.notas, 'Notas', MAX_NOTAS);
  if (o.envio_mxn === null) o.envio_mxn = 0;
  if (o.otros_gastos_mxn === null) o.otros_gastos_mxn = 0;
  if (o.precio_nuevo_ref === 0) o.precio_nuevo_ref = null;
  return o;
}

/** Reglas sobre la operación completa (después de mezclar con lo guardado). */
export function completarOperacion(o) {
  // Valor por defecto: si hay precio pero no fecha, es de hoy (para registrar en menos de 30 s).
  if (o.precio_compra != null && !o.fecha_compra) o.fecha_compra = hoyMexico();
  if (o.precio_venta != null && !o.fecha_venta) o.fecha_venta = hoyMexico();
  // De lo ya vendido no se inventa qué día se publicó.
  if (o.precio_publicado != null && !o.fecha_publicado && !o.fecha_venta) o.fecha_publicado = hoyMexico();
  if (o.precio_compra == null) o.fecha_compra = null;
  if (o.precio_venta == null) o.fecha_venta = null;
  if (o.precio_compra == null && o.precio_venta == null) fallar('Escribe el precio de compra o el de venta');
  if (o.fecha_compra && o.fecha_venta && o.fecha_venta < o.fecha_compra) fallar('La venta no puede ser antes de la compra');
  if (o.fecha_venta && o.fecha_descartado) fallar('Un artículo vendido no puede estar descartado');
  return o;
}

/** En qué va el artículo; igual que la columna `situacion` de SELECT_OPERACION. */
export const situacionDe = (o) =>
  o.fecha_venta ? 'vendido' : o.fecha_descartado ? 'descartado' : o.fecha_apartado ? 'apartado' : o.fecha_publicado ? 'publicado' : 'inventario';

// Columnas calculadas que regresan las consultas de operaciones.
export const SELECT_OPERACION = `
  SELECT o.*, p.nombre AS producto, p.categoria, p.marca, p.modelo, p.codigo_barras,
    CASE WHEN o.fecha_venta IS NULL THEN 'inventario' ELSE 'vendido' END AS estado,
    -- En qué va, con detalle; la columna estado solo dice si ya se vendió.
    CASE WHEN o.fecha_venta IS NOT NULL THEN 'vendido'
         WHEN o.fecha_descartado IS NOT NULL THEN 'descartado'
         WHEN o.fecha_apartado IS NOT NULL THEN 'apartado'
         WHEN o.fecha_publicado IS NOT NULL THEN 'publicado'
         ELSE 'inventario' END AS situacion,
    (SELECT f.id FROM fotos f WHERE f.operacion_id = o.id ORDER BY f.orden, f.id LIMIT 1) AS portada_id,
    (SELECT count(*) FROM fotos f WHERE f.operacion_id = o.id) AS fotos,
    CAST(julianday(coalesce(o.fecha_venta, ?)) - julianday(o.fecha_compra) AS INTEGER) AS dias,
    CASE WHEN o.precio_venta IS NOT NULL AND o.precio_compra IS NOT NULL
      THEN o.precio_venta - o.precio_compra - o.envio_mxn - o.otros_gastos_mxn END AS ganancia
  FROM operaciones o JOIN productos p ON p.id = o.producto_id`;

export const leerOperacion = (env, id) =>
  env.DB.prepare(`${SELECT_OPERACION} WHERE o.id = ?`).bind(hoyMexico(), id).first();

/** INSERT de una operación ya limpia y completa. */
export function insertarOperacion(env, o) {
  const campos = [...CAMPOS_OPERACION, 'clave_unica'].filter((k) => o[k] !== undefined);
  return env.DB.prepare(
    `INSERT INTO operaciones (${campos.join(', ')}) VALUES (${campos.map(() => '?').join(', ')}) RETURNING id`,
  ).bind(...campos.map((k) => o[k]));
}

/**
 * Lo necesario para pasar de `antes` a `despues` (filas con el nombre en `producto`): el UPDATE solo de lo que cambió,
 * para no pisar lo que alguien más haya cambiado a la vez, y su renglón en el historial. Vacío si no cambió nada.
 */
export function cambiarOperacion(env, antes, despues, origen = 'yo') {
  const cambian = CAMPOS_OPERACION.filter((k) => (antes[k] ?? null) !== (despues[k] ?? null));
  if (!cambian.length) return [];
  const datos = Object.fromEntries(cambian.filter((k) => !SIN_HISTORIAL.includes(k)).map((k) => [k, [antes[k] ?? null, despues[k] ?? null]]));
  if (cambian.includes('producto_id')) datos.producto = [antes.producto ?? null, despues.producto ?? null];
  if (situacionDe(antes) !== situacionDe(despues)) datos.situacion = [situacionDe(antes), situacionDe(despues)];
  const cambio = env.DB.prepare(`UPDATE operaciones SET ${cambian.map((k) => `${k} = ?`).join(', ')}, actualizado_en = ${AHORA} WHERE id = ?`).bind(
    ...cambian.map((k) => despues[k] ?? null),
    antes.id,
  );
  if (!Object.keys(datos).length) return [cambio];
  return [cambio, env.DB.prepare('INSERT INTO cambios (operacion_id, origen, datos) VALUES (?, ?, ?)').bind(antes.id, origen, JSON.stringify(datos))];
}

/** Algo suyo que no está en su fila cambió (fotos, nombre del producto): el celular debe volver a leerla. */
export const tocarOperacion = (env, id) => env.DB.prepare(`UPDATE operaciones SET actualizado_en = ${AHORA} WHERE id = ?`).bind(id);

// ---------- Productos ----------

export const textoBusqueda = (p) => normalizar([p.nombre, p.marca, p.modelo, p.variante, p.codigo_barras].filter(Boolean).join(' '));

/** Datos de un producto ya limpios. Al nombre se le agrega el modelo si no lo dice: con él se buscan precios y se comparan ventas. */
export function limpiarProducto(c) {
  const modelo = texto(c.modelo, 'Modelo');
  const nombre = texto(c.nombre, 'Nombre');
  if (!nombre) fallar('Escribe el nombre del producto');
  return {
    nombre: texto(nombreConModelo(nombre, modelo), 'Nombre con modelo'),
    // La categoría se guarda en minúsculas y sin acentos para agrupar ("Consolas" = "consolas").
    categoria: c.categoria ? normalizar(texto(c.categoria, 'Categoría')) || null : null,
    marca: texto(c.marca, 'Marca'),
    modelo,
    variante: texto(c.variante, 'Variante'),
    codigo_barras: texto(c.codigo_barras, 'Código de barras', 40)?.replace(/\s/g, '') || null,
  };
}

export const insertarProducto = (env, p) =>
  env.DB.prepare(
    `INSERT INTO productos (nombre, categoria, marca, modelo, variante, codigo_barras, busqueda)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
  ).bind(p.nombre, p.categoria, p.marca, p.modelo, p.variante, p.codigo_barras, textoBusqueda(p));
