// Fase 3: historial en D1 (catálogo de productos y operaciones de compra/venta).
import { esGenerico, mismoArticulo } from './coincide.js';
import { escribirCsv } from './csv.js';
import { mediosGuardados } from './ebay.js';
import { borrarFoto, borrarFotosDeOperacion, hacerPortada, listarFotos, ordenarFotos, servirFoto, subirFoto } from './fotos.js';
import {
  AHORA, cambiarOperacion, codigoDe, completarOperacion, condicion, ErrorDatos, fallar, fecha, hoyMexico, insertarOperacion, insertarProducto,
  leerOperacion, limpiarOperacion, limpiarProducto, MAX_TEXTO, opcion, pesos, SELECT_OPERACION, texto, textoBusqueda,
} from './operaciones.js';
import { json, normalizar } from './util.js';

export const esRutaHistorial = (ruta) => /^\/api\/(productos|operaciones|referencias|capturas|exportar|fotos|valor-inventario|gastos)(\/|$)/.test(ruta);

const FUENTES = ['marketplace', 'ml_usado', 'otro'];

const DIAS_REFERENCIA = 365; // ventas y capturas de los últimos 12 meses
const NUEVO_REF_SEGUNDOS = 30 * 24 * 60 * 60; // precio nuevo recordado por producto (KV)
const claveNuevo = (productoId) => `nuevo:${productoId}`;

function mediana(numeros) {
  const orden = [...numeros].sort((a, b) => a - b);
  const mitad = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
}
const resumir = (precios) =>
  precios.length ? { n: precios.length, mediana: Math.round(mediana(precios)), min: Math.min(...precios), max: Math.max(...precios) } : null;

// ---------- Utilidades ----------

async function leerCuerpo(request) {
  try {
    const cuerpo = await request.json();
    if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) return cuerpo;
  } catch {}
  fallar('Datos inválidos');
}

// ---------- Productos ----------

// Escapa % y _ para usarlos dentro de LIKE.
const paraLike = (t) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

async function buscarProductos(env, url) {
  const q = normalizar(url.searchParams.get('q') || '').slice(0, MAX_TEXTO);
  if (!q) {
    const { results } = await env.DB.prepare(
      `SELECT p.*, (SELECT count(*) FROM operaciones o WHERE o.producto_id = p.id) AS operaciones
       FROM productos p ORDER BY p.id DESC LIMIT 10`,
    ).all();
    return json({ ok: true, productos: results });
  }
  return json({ ok: true, productos: await productosQueCoinciden(env, q) });
}

// Primero exige todas las palabras (en cualquier orden): "slim playstation" encuentra
// "PlayStation 5 Slim". Si nada coincide, acepta cualquiera y ordena por cuántas coinciden:
// así "ps5 slim" encuentra "PlayStation 5 Slim" aunque "ps5" no esté escrito.
// Cada resultado trae `aciertos` (palabras que coinciden) y `palabras` (total buscado).
async function productosQueCoinciden(env, q) {
  const palabras = q.split(' ').slice(0, 6);
  const patrones = palabras.map((p) => `%${paraLike(p)}%`);
  const coincide = `p.busqueda LIKE ? ESCAPE '\\'`;
  const aciertos = palabras.map(() => `(${coincide})`).join(' + ');
  const consulta = (union) =>
    env.DB.prepare(
      `SELECT p.*, (SELECT count(*) FROM operaciones o WHERE o.producto_id = p.id) AS operaciones,
         (${aciertos}) AS aciertos, coalesce(p.codigo_barras = ?, 0) AS por_codigo
       FROM productos p
       WHERE p.codigo_barras = ? OR (${palabras.map(() => coincide).join(union)})
       ORDER BY por_codigo DESC, aciertos DESC, (p.busqueda LIKE ? ESCAPE '\\') DESC, operaciones DESC, length(p.nombre)
       LIMIT 10`,
    )
      .bind(...patrones, q, q, ...patrones, `${paraLike(q)}%`)
      .all();
  let { results } = await consulta(' AND ');
  if (!results.length && palabras.length > 1) ({ results } = await consulta(' OR '));
  return results.map((p) => ({ ...p, palabras: palabras.length }));
}

// Palabras que no distinguen un producto de otro ("128 gb" no hace igual a un iPhone y un Galaxy).
const PALABRAS_GENERICAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'y', 'en', 'para', 'sin', 'gb', 'tb', 'mb', 'nuevo', 'usado', 'original']);

// Para referencias hay que estar seguros de que es el mismo artículo: código de barras exacto o el mismo modelo.
// La venta de una "SoundLink Color II" no dice cuánto vale una "SoundLink Color".
async function productoParaReferencias(env, q) {
  const importantes = q.split(' ').filter((p) => p.length > 1 && !PALABRAS_GENERICAS.has(p));
  if (!importantes.length) return { producto: null, otros: [] };
  const candidatos = (await productosQueCoinciden(env, importantes.join(' '))).filter(
    (p) => p.por_codigo || mismoArticulo(p.nombre, q),
  );
  // El que se llama igual va primero, aunque otro parecido tenga más ventas.
  const [producto = null, ...otros] = [...candidatos].sort((a, b) => (normalizar(b.nombre) === q) - (normalizar(a.nombre) === q));
  return { producto, otros: otros.slice(0, 3).map((p) => ({ id: p.id, nombre: p.nombre })), iguales: candidatos.map((p) => p.id) };
}

// Productos de tu catálogo que coinciden con los nombres detectados en una foto (Fase 4).
// Usa la misma regla estricta de referencias para no sugerir un artículo distinto.
export async function productosDelCatalogo(env, nombres) {
  if (!env.DB) return [];
  const encontrados = new Map();
  for (const nombre of nombres.filter(Boolean).slice(0, 3)) {
    const { producto, otros } = await productoParaReferencias(env, normalizar(nombre).slice(0, MAX_TEXTO));
    for (const p of [producto, ...otros].filter(Boolean)) {
      if (!encontrados.has(p.id)) encontrados.set(p.id, { id: p.id, nombre: p.nombre });
    }
  }
  return [...encontrados.values()].slice(0, 3);
}

async function crearProducto(request, env) {
  return json({ ok: true, producto: await tenerProducto(env, limpiarProducto(await leerCuerpo(request))) }, 201);
}

/** El producto del catálogo con ese nombre (o ese código de barras), completado con lo que le faltaba. Si no hay, lo crea. */
async function tenerProducto(env, p) {
  const [{ results: parecidos }, { results: conCodigo }] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM productos WHERE busqueda LIKE ? ESCAPE '\\' ORDER BY id`).bind(`${paraLike(normalizar(p.nombre))}%`),
    env.DB.prepare('SELECT * FROM productos WHERE codigo_barras = ?').bind(p.codigo_barras),
  ]);
  const clave = (x) => `${normalizar(x.nombre)}|${normalizar(x.variante)}`;
  const deBarras = conCodigo.find((x) => mismoArticulo(x.nombre, p.nombre));
  const igual = deBarras ?? parecidos.find((x) => clave(x) === clave(p));
  // El código estaba con otro artículo: vale lo que se acaba de confirmar.
  const soltar = conCodigo.length && !deBarras ? [env.DB.prepare('UPDATE productos SET codigo_barras = NULL WHERE codigo_barras = ?').bind(p.codigo_barras)] : [];
  if (!igual) return (await env.DB.batch([...soltar, insertarProducto(env, p)])).at(-1).results[0];

  const faltaba = Object.fromEntries(Object.entries(p).filter(([k, v]) => v && !igual[k]));
  if (!Object.keys(faltaba).length) return igual;
  return (await env.DB.batch([...soltar, cambiarProducto(env, igual, faltaba)])).at(-1).results[0];
}

function cambiarProducto(env, producto, cambios) {
  const campos = Object.entries({ ...cambios, busqueda: textoBusqueda({ ...producto, ...cambios }) });
  return env.DB.prepare(`UPDATE productos SET ${campos.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ? RETURNING *`).bind(...campos.map(([, v]) => v), producto.id);
}

// ---------- Operaciones ----------

async function crearOperacion(request, env) {
  const c = await leerCuerpo(request);
  if (c.producto_id === undefined) fallar('Elige un producto');
  const clave = texto(c.clave_unica, 'Clave', 60);
  const yaEsta = async () => {
    const fila = clave && (await env.DB.prepare('SELECT id FROM operaciones WHERE clave_unica = ?').bind(clave).first());
    return fila ? json({ ok: true, repetida: true, operacion: await leerOperacion(env, fila.id) }) : null;
  };
  // El mismo registro mandado dos veces (la respuesta se perdió por mala señal) se guarda una vez.
  const repetida = await yaEsta();
  if (repetida) return repetida;

  const o = await agregarPrecioNuevo(env, completarOperacion(limpiarOperacion(c)));
  const existe = await env.DB.prepare('SELECT id FROM productos WHERE id = ?').bind(o.producto_id).first();
  if (!existe) return json({ ok: false, error: 'Ese producto no existe' }, 404);
  try {
    const { id } = await insertarOperacion(env, { ...o, clave_unica: clave ?? undefined }).first();
    return json({ ok: true, operacion: await leerOperacion(env, id) }, 201);
  } catch (e) {
    const llegoAntes = await yaEsta();
    if (llegoAntes) return llegoAntes;
    throw e;
  }
}

async function actualizarOperacion(request, env, id) {
  const operacion = await cambiarArticulo(env, id, await leerCuerpo(request));
  return operacion ? json({ ok: true, operacion }) : json({ ok: false, error: 'Esa operación no existe' }, 404);
}

/**
 * Cambia un artículo y lo regresa como quedó; null si no existe. `producto` ({ nombre, modelo, marca, categoria }) corrige qué
 * artículo es; lo demás son datos de la operación.
 */
export async function cambiarArticulo(env, id, c, origen = 'yo') {
  const antes = await leerOperacion(env, id);
  if (!antes) return null;
  const cambios = limpiarOperacion(c);
  const corrige = c.producto && typeof c.producto === 'object';
  if (!Object.keys(cambios).length && !corrige) fallar('No hay cambios');
  const despues = { ...antes, ...cambios };
  if (corrige) {
    const p = await corregirProducto(env, antes, c.producto);
    Object.assign(despues, { producto_id: p.id, producto: p.nombre });
  } else if (despues.producto_id !== antes.producto_id) {
    const p = await env.DB.prepare('SELECT nombre FROM productos WHERE id = ?').bind(despues.producto_id).first();
    if (!p) fallar('Ese producto no existe');
    despues.producto = p.nombre;
  }
  const sentencias = cambiarOperacion(env, antes, await agregarPrecioNuevo(env, completarOperacion(despues)), origen);
  if (sentencias.length) await env.DB.batch([...sentencias, ...(origen === 'yo' ? cerrarPropuestas(env, antes, despues) : [])]);
  return leerOperacion(env, id);
}

/** Lo que Pablo ya hizo por su cuenta deja de estar pendiente como propuesta de Muse. */
function cerrarPropuestas(env, antes, despues) {
  const cambio = (campo) => (antes[campo] ?? null) !== (despues[campo] ?? null);
  const fuera = cambio('fecha_venta') || cambio('fecha_descartado');
  const resueltas = [
    (fuera || cambio('fecha_apartado')) && 'apartado',
    (fuera || cambio('precio_venta')) && 'vendido',
    (fuera || cambio('precio_publicado')) && 'precio',
    cambio('producto') && 'modelo',
  ].filter(Boolean);
  if (!resueltas.length) return [];
  return [
    env.DB.prepare(
      `UPDATE avisos SET cerrado_en = ${AHORA}, respuesta = 'ya-no'
       WHERE operacion_id = ? AND tipo = 'propuesta' AND cerrado_en IS NULL AND datos ->> 'que' IN (SELECT value FROM json_each(?))`,
    ).bind(antes.id, JSON.stringify(resueltas)),
  ];
}

/**
 * Con otro nombre es otro producto del catálogo: solo cambia este artículo. Con el mismo nombre se corrigen los datos del producto,
 * que comparten todos los artículos iguales.
 */
async function corregirProducto(env, antes, c) {
  const actual = await env.DB.prepare('SELECT * FROM productos WHERE id = ?').bind(antes.producto_id).first();
  // «JBL Flip 6» pasa a «Sony SRS-XB13»: la marca y el modelo de antes, si nadie los cambió, ya no son de este artículo.
  const dice = (nombre, dato) => normalizar(nombre).includes(normalizar(dato));
  const sobra = (k) => actual[k] && normalizar(c[k] ?? actual[k]) === normalizar(actual[k]) && dice(actual.nombre, actual[k]) && !dice(c.nombre, actual[k]);
  const viejos = c.nombre && !esGenerico(c.nombre) ? ['marca', 'modelo'].filter(sobra) : [];
  const p = limpiarProducto({ ...actual, ...c, ...Object.fromEntries(viejos.map((k) => [k, null])) });
  if (normalizar(p.nombre) !== normalizar(actual.nombre)) return tenerProducto(env, { ...p, codigo_barras: null });
  const campos = ['nombre', 'categoria', 'marca', 'modelo'].filter((k) => p[k] !== actual[k]);
  if (!campos.length) return actual;
  const [{ results }] = await env.DB.batch([
    cambiarProducto(env, actual, Object.fromEntries(campos.map((k) => [k, p[k]]))),
    env.DB.prepare(`UPDATE operaciones SET actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE producto_id = ?`).bind(actual.id),
  ]);
  return results[0];
}

async function listarOperaciones(env, url) {
  const estado = url.searchParams.get('estado');
  const productoId = url.searchParams.get('producto_id');
  const categoria = normalizar(url.searchParams.get('categoria') || '');
  const q = normalizar(url.searchParams.get('q') || '').slice(0, MAX_TEXTO);
  const filtros = [];
  const valores = [];
  if (estado === 'inventario') filtros.push('o.fecha_venta IS NULL');
  else if (estado === 'vendido') filtros.push('o.fecha_venta IS NOT NULL');
  else if (estado) fallar('estado: usa inventario o vendido');
  if (productoId) {
    const id = Number(productoId);
    if (!Number.isInteger(id) || id <= 0) fallar('producto_id inválido');
    filtros.push('o.producto_id = ?');
    valores.push(id);
  }
  if (categoria) {
    filtros.push('p.categoria = ?');
    valores.push(categoria);
  }
  for (const palabra of q ? q.split(' ').slice(0, 6) : []) {
    filtros.push(`p.busqueda LIKE ? ESCAPE '\\'`);
    valores.push(`%${paraLike(palabra)}%`);
  }
  const donde = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';

  // Totales sobre todo lo filtrado (no solo los 200 que se listan).
  const conAmbos = 'o.precio_venta IS NOT NULL AND o.precio_compra IS NOT NULL';
  const [{ results }, totales, { results: categorias }] = await Promise.all([
    env.DB.prepare(`${SELECT_OPERACION} ${donde} ORDER BY coalesce(o.fecha_venta, o.fecha_compra) DESC, o.id DESC LIMIT 200`)
      .bind(hoyMexico(), ...valores)
      .all(),
    env.DB.prepare(
      `SELECT count(*) AS registros,
         coalesce(sum(o.fecha_venta IS NOT NULL), 0) AS vendidos,
         coalesce(sum(o.fecha_venta IS NULL), 0) AS en_inventario,
         coalesce(sum(CASE WHEN o.fecha_venta IS NULL THEN o.precio_compra END), 0) AS dinero_parado,
         coalesce(sum(o.precio_venta), 0) AS ingresos,
         coalesce(sum(CASE WHEN ${conAmbos} THEN o.precio_venta - o.precio_compra - o.envio_mxn - o.otros_gastos_mxn END), 0) AS ganancia,
         sum(CASE WHEN ${conAmbos} THEN o.precio_venta END) AS ventas_con_compra,
         avg(CASE WHEN ${conAmbos} AND o.fecha_compra IS NOT NULL THEN julianday(o.fecha_venta) - julianday(o.fecha_compra) END) AS dias_promedio
       FROM operaciones o JOIN productos p ON p.id = o.producto_id ${donde}`,
    )
      .bind(...valores)
      .first(),
    env.DB.prepare(
      `SELECT DISTINCT p.categoria FROM productos p JOIN operaciones o ON o.producto_id = p.id
       WHERE p.categoria IS NOT NULL ORDER BY p.categoria`,
    ).all(),
  ]);
  const { ventas_con_compra: base, dias_promedio: diasProm, ...resto } = totales;
  return json({
    ok: true,
    operaciones: results,
    totales: {
      ...resto,
      // Margen real: ganancia ÷ precio de venta, solo de ventas con compra registrada.
      margen: base ? Math.round((totales.ganancia / base) * 1000) / 1000 : null,
      dias_promedio: diasProm == null ? null : Math.round(diasProm),
    },
    categorias: categorias.map((c) => c.categoria),
  });
}

async function borrarOperacion(env, id) {
  await borrarFotosDeOperacion(env, id);
  const { meta } = await env.DB.prepare('DELETE FROM operaciones WHERE id = ?').bind(id).run();
  if (!meta.changes) return json({ ok: false, error: 'Esa operación no existe' }, 404);
  return json({ ok: true, borrada: id });
}

// ---------- Referencias: lo que ya vendí de este artículo ----------

async function referencias(env, url) {
  const productoId = url.searchParams.get('producto_id');
  const q = normalizar(url.searchParams.get('q') || '').slice(0, MAX_TEXTO);
  // Precio nuevo típico de la Fase 2A (lo manda la app tras buscar precios). Se recuerda por
  // producto para guardarlo en cada venta como precio_nuevo_ref, sin gastar búsquedas.
  const precioNuevo = pesos(url.searchParams.get('precio_nuevo'), 'precio_nuevo') || null;

  let producto = null;
  let otros = [];
  // El mismo artículo puede estar con dos nombres («PS4 Slim» y «PlayStation 4 Slim»): cuentan las ventas de todos.
  let iguales;
  if (productoId) {
    const id = Number(productoId);
    if (!Number.isInteger(id) || id <= 0) fallar('producto_id inválido');
    producto = await env.DB.prepare('SELECT * FROM productos WHERE id = ?').bind(id).first();
  } else if (q) {
    ({ producto, otros, iguales } = await productoParaReferencias(env, q));
  } else fallar('Indica producto_id o q');
  if (!producto) return json({ ok: true, producto: null });
  const suyos = JSON.stringify(iguales ?? [producto.id]);

  if (precioNuevo && env.CACHE) {
    await env.CACHE.put(claveNuevo(producto.id), JSON.stringify({ precio: precioNuevo, fecha: hoyMexico() }), {
      expirationTtl: NUEVO_REF_SEGUNDOS,
    });
  }

  const desde = new Date(Date.now() - DIAS_REFERENCIA * 86400000).toISOString().slice(0, 10);
  const [{ results: ventas }, { results: capturas }] = await Promise.all([
    env.DB.prepare(
      `SELECT id, precio_venta, fecha_venta, condicion, canal, precio_publicado,
         CASE WHEN precio_publicado IS NOT NULL THEN precio_publicado - precio_venta END AS descuento,
         CAST(julianday(fecha_venta) - julianday(fecha_compra) AS INTEGER) AS dias
       FROM operaciones
       WHERE producto_id IN (SELECT value FROM json_each(?)) AND fecha_venta IS NOT NULL AND fecha_venta >= ?
       ORDER BY fecha_venta DESC, id DESC`,
    )
      .bind(suyos, desde)
      .all(),
    env.DB.prepare(
      `SELECT id, precio, fecha, fuente, condicion, url FROM capturas_usado
       WHERE producto_id IN (SELECT value FROM json_each(?)) AND fecha >= ? ORDER BY fecha DESC, id DESC`,
    )
      .bind(suyos, desde)
      .all(),
  ]);

  const conDias = ventas.filter((v) => v.dias != null);
  const resumen = {
    ventas: resumir(ventas.map((v) => v.precio_venta)),
    capturas: resumir(capturas.map((c) => c.precio)),
    todo: resumir([...ventas.map((v) => v.precio_venta), ...capturas.map((c) => c.precio)]),
    dias_mediana: conDias.length ? Math.round(mediana(conDias.map((v) => v.dias))) : null,
  };

  // Precio contra rapidez: la venta más rápida y la más cara (si son distintas).
  let contraste = null;
  if (conDias.length >= 2) {
    const rapida = conDias.reduce((a, b) => (b.dias < a.dias || (b.dias === a.dias && b.precio_venta > a.precio_venta) ? b : a));
    const cara = conDias.reduce((a, b) => (b.precio_venta > a.precio_venta || (b.precio_venta === a.precio_venta && b.dias < a.dias) ? b : a));
    if (rapida.id !== cara.id && cara.dias > rapida.dias) {
      contraste = [rapida, cara].map((v) => ({ precio: v.precio_venta, dias: v.dias }));
    }
  }

  // Sin ventas de este producto: estimar con lo que suelo sacar en su categoría respecto al
  // precio nuevo. Es la única estimación permitida (ver CLAUDE.md) y siempre dice de dónde sale.
  let estimacion = null;
  if (!ventas.length && producto.categoria) {
    const { results } = await env.DB.prepare(
      `SELECT CAST(o.precio_venta AS REAL) / o.precio_nuevo_ref AS factor
       FROM operaciones o JOIN productos p ON p.id = o.producto_id
       WHERE p.categoria = ? AND o.precio_venta IS NOT NULL AND o.precio_nuevo_ref IS NOT NULL`,
    )
      .bind(producto.categoria)
      .all();
    const recordado = env.CACHE ? await env.CACHE.get(claveNuevo(producto.id), 'json') : null;
    const nuevo = precioNuevo || recordado?.precio || null;
    if (results.length) {
      const factor = mediana(results.map((r) => r.factor));
      estimacion = {
        categoria: producto.categoria,
        factor: Math.round(factor * 100) / 100,
        n: results.length,
        precio_nuevo: nuevo,
        estimado: nuevo ? Math.round((factor * nuevo) / 10) * 10 : null,
      };
    }
  }

  const marketplace = (await preciosMarketplace(env, [producto.nombre])).get(normalizar(producto.nombre)) ?? null;
  return json({ ok: true, producto, otros, ventas, capturas, resumen, contraste, estimacion, marketplace });
}

// ---------- Capturas de precio de usado (lo que vi publicado en Marketplace, ML, etc.) ----------

async function crearCaptura(request, env) {
  const c = await leerCuerpo(request);
  const productoId = Number(c.producto_id);
  if (!Number.isInteger(productoId) || productoId <= 0) fallar('Elige un producto');
  const precio = pesos(c.precio, 'Precio');
  if (!precio) fallar('Escribe el precio que viste');
  const url = texto(c.url, 'Link', 500);
  if (url && !/^https?:\/\/\S+$/i.test(url)) fallar('Link: pega una dirección que empiece con http');
  const captura = {
    fuente: opcion(c.fuente, 'Fuente', FUENTES) || 'marketplace',
    condicion: condicion(c.condicion),
    fecha: fecha(c.fecha, 'Fecha') || hoyMexico(),
  };
  const existe = await env.DB.prepare('SELECT id FROM productos WHERE id = ?').bind(productoId).first();
  if (!existe) return json({ ok: false, error: 'Ese producto no existe' }, 404);
  const guardada = await env.DB.prepare(
    `INSERT INTO capturas_usado (producto_id, fuente, precio, condicion, url, fecha)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`,
  )
    .bind(productoId, captura.fuente, precio, captura.condicion, url, captura.fecha)
    .first();
  return json({ ok: true, captura: guardada }, 201);
}

// ---------- Gastos del mes (gasolina, publicidad…): solo para la ganancia neta ----------

async function listarGastos(env, url) {
  const mes = url.searchParams.get('mes') || hoyMexico().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(mes)) fallar('Mes inválido (AAAA-MM)');
  const { results } = await env.DB.prepare(
    "SELECT id, concepto, monto, fecha FROM gastos WHERE fecha LIKE ? || '-%' ORDER BY fecha DESC, id DESC",
  )
    .bind(mes)
    .all();
  return json({ ok: true, mes, gastos: results });
}

async function crearGasto(request, env) {
  const c = await leerCuerpo(request);
  const concepto = texto(c.concepto, 'Concepto');
  if (!concepto) fallar('Escribe en qué gastaste');
  const monto = pesos(c.monto, 'Monto');
  if (!monto) fallar('Escribe cuánto gastaste');
  const gasto = await env.DB.prepare('INSERT INTO gastos (concepto, monto, fecha) VALUES (?, ?, ?) RETURNING id, concepto, monto, fecha')
    .bind(concepto, monto, fecha(c.fecha, 'Fecha') || hoyMexico())
    .first();
  return json({ ok: true, gasto }, 201);
}

async function borrarGasto(env, id) {
  const { meta } = await env.DB.prepare('DELETE FROM gastos WHERE id = ?').bind(id).run();
  if (!meta.changes) return json({ ok: false, error: 'Ese gasto no existe' }, 404);
  return json({ ok: true, borrado: id });
}

// ---------- Valor de lo que tengo sin vender ----------
// Por artículo: el precio en que lo publicaste; si no, la última mediana de usados que salió al
// buscarlo en Google Shopping (precios_vistos). Aparte, el precio medio de usados en eBay que se actualiza
// cada noche. Sin datos queda sin valor: no se estima.

async function valorInventario(env) {
  const { results: ops } = await env.DB.prepare(
    `SELECT o.id, o.precio_publicado, p.nombre FROM operaciones o JOIN productos p ON p.id = o.producto_id
     WHERE o.fecha_venta IS NULL AND o.fecha_descartado IS NULL`,
  ).all();
  const nombres = [...new Set(ops.map((o) => normalizar(o.nombre)))];
  const [{ results }, medios, marketplace] = await Promise.all([
    env.DB.prepare(
      `SELECT consulta, fecha, usado FROM precios_vistos
       WHERE usado IS NOT NULL AND consulta IN (SELECT value FROM json_each(?)) ORDER BY fecha`,
    )
      .bind(JSON.stringify(nombres))
      .all(),
    mediosGuardados(env, nombres),
    preciosMarketplace(env, nombres),
  ]);
  const vistos = new Map(results.map((r) => [r.consulta, r])); // queda el más reciente
  const articulos = ops.map((o) => {
    const v = vistos.get(normalizar(o.nombre));
    const m = medios.get(normalizar(o.nombre));
    const medio = m ? { precio: m.rango.mediana, min: m.rango.min, max: m.rango.max, cuentan: m.cuentan, fecha: m.fecha } : null;
    const comun = { id: o.id, medio, marketplace: marketplace.get(normalizar(o.nombre)) ?? null };
    if (o.precio_publicado) return { ...comun, precio: o.precio_publicado, fuente: 'publicado', fecha: null };
    return { ...comun, precio: v?.usado ?? null, fuente: v ? 'google' : null, fecha: v?.fecha ?? null };
  });
  return json({ ok: true, articulos });
}

// Si una venta no trae precio nuevo de referencia, usa el último recordado para ese producto.
async function agregarPrecioNuevo(env, o) {
  if (o.precio_venta == null || o.precio_nuevo_ref != null || !env.CACHE) return o;
  const recordado = await env.CACHE.get(claveNuevo(o.producto_id), 'json');
  return recordado?.precio ? { ...o, precio_nuevo_ref: recordado.precio } : o;
}

// ---------- Respaldo: exportar e importar CSV ----------

const COLUMNAS_CSV = [
  'codigo_articulo', 'producto', 'categoria', 'marca', 'modelo', 'variante', 'codigo_barras', 'condicion',
  'precio_compra', 'fecha_compra', 'lugar_compra', 'precio_publicado', 'fecha_publicado', 'fecha_apartado',
  'precio_venta', 'fecha_venta', 'canal', 'envio_mxn', 'otros_gastos_mxn', 'precio_nuevo_ref', 'notas',
  'fecha_descartado', 'verificado_por', 'trae_cargador', 'trae_caja', 'enlace_anuncio',
];

async function exportar(env) {
  const { results } = await env.DB.prepare(
    `SELECT o.*, p.nombre AS producto, p.categoria, p.marca, p.modelo, p.variante, p.codigo_barras
     FROM operaciones o JOIN productos p ON p.id = o.producto_id
     ORDER BY coalesce(o.fecha_venta, o.fecha_compra), o.id`,
  ).all();
  const csv = escribirCsv(COLUMNAS_CSV, results.map((o) => COLUMNAS_CSV.map((c) => (c === 'codigo_articulo' ? codigoDe(o.id) : o[c]))));
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="revende-historial-${hoyMexico()}.csv"`,
      'cache-control': 'no-store',
    },
  });
}

// ---------- Enrutador ----------

/** «Precio Marketplace (Muse)» de esos nombres: nombre normalizado → { precio, minimo, maximo, cuantos, fecha }. */
export async function preciosMarketplace(env, nombres) {
  if (!nombres.length) return new Map();
  const { results } = await env.DB.prepare('SELECT * FROM precios_marketplace WHERE consulta IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify([...new Set(nombres.map(normalizar))]))
    .all();
  return new Map(results.map(({ consulta, ...p }) => [consulta, p]));
}

export async function historial(request, env, url) {
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  const ruta = url.pathname;
  const metodo = request.method;
  try {
    if (ruta === '/api/productos') {
      if (metodo === 'GET') return await buscarProductos(env, url);
      if (metodo === 'POST') return await crearProducto(request, env);
    }
    if (ruta === '/api/operaciones') {
      if (metodo === 'GET') return await listarOperaciones(env, url);
      if (metodo === 'POST') return await crearOperacion(request, env);
    }
    if (ruta === '/api/referencias' && metodo === 'GET') return await referencias(env, url);
    if (ruta === '/api/capturas' && metodo === 'POST') return await crearCaptura(request, env);
    if (ruta === '/api/valor-inventario' && metodo === 'GET') return await valorInventario(env);
    if (ruta === '/api/gastos') {
      if (metodo === 'GET') return await listarGastos(env, url);
      if (metodo === 'POST') return await crearGasto(request, env);
    }
    const unGasto = /^\/api\/gastos\/(\d+)$/.exec(ruta);
    if (unGasto && metodo === 'DELETE') return await borrarGasto(env, Number(unGasto[1]));
    if (ruta === '/api/exportar' && metodo === 'GET') return await exportar(env);
    const unaOperacion = /^\/api\/operaciones\/(\d+)$/.exec(ruta);
    if (unaOperacion) {
      const id = Number(unaOperacion[1]);
      if (metodo === 'GET') {
        const operacion = await leerOperacion(env, id);
        return operacion ? json({ ok: true, operacion }) : json({ ok: false, error: 'Esa operación no existe' }, 404);
      }
      if (metodo === 'PATCH') return await actualizarOperacion(request, env, id);
      if (metodo === 'DELETE') return await borrarOperacion(env, id);
    }
    const fotosDe = /^\/api\/operaciones\/(\d+)\/fotos$/.exec(ruta);
    if (fotosDe) {
      const id = Number(fotosDe[1]);
      if (metodo === 'GET') return await listarFotos(env, id);
      if (metodo === 'POST') return await subirFoto(request, env, id);
    }
    const ordenDe = /^\/api\/operaciones\/(\d+)\/fotos\/orden$/.exec(ruta);
    if (ordenDe && metodo === 'POST') return await ordenarFotos(request, env, Number(ordenDe[1]));
    const unaFoto = /^\/api\/fotos\/(\d+)$/.exec(ruta);
    if (unaFoto) {
      const id = Number(unaFoto[1]);
      if (metodo === 'GET') return await servirFoto(env, id);
      if (metodo === 'DELETE') return await borrarFoto(env, id);
    }
    const portada = /^\/api\/fotos\/(\d+)\/portada$/.exec(ruta);
    if (portada && metodo === 'POST') return await hacerPortada(env, Number(portada[1]));
    return json({ ok: false, error: 'Ruta o método no válido' }, 404);
  } catch (e) {
    if (e instanceof ErrorDatos) return json({ ok: false, error: e.message }, 400);
    // Reglas de la base (CHECK, UNIQUE, FOREIGN KEY): mensaje claro en vez del error crudo.
    if (/constraint/i.test(String(e))) return json({ ok: false, error: 'Datos no válidos para guardar', detalle: String(e).slice(0, 200) }, 400);
    throw e;
  }
}
