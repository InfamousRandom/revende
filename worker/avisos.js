// Avisos para Pablo (tabla `avisos`): lo que lleva mucho publicado, lo que cambió de precio y lo que propone Muse. Nada de esto
// cambia un artículo por su cuenta: una propuesta solo se aplica cuando Pablo la acepta.
import { leerAjustes } from './ajustes.js';
import { esGenerico } from './coincide.js';
import { mediosGuardados } from './ebay.js';
import { cambiarArticulo } from './historial.js';
import { AHORA, ErrorDatos, fallar, hoyMexico, leerOperacion } from './operaciones.js';
import { json, normalizar } from './util.js';

/** Con menos anuncios, uno solo que entre o salga mueve la mediana: eso no es un cambio de precio. */
const MINIMO_ANUNCIOS = 5;
const DIA = 24 * 60 * 60 * 1000;
const diasDesde = (fecha, hoy) => Math.round((Date.parse(hoy) - Date.parse(fecha)) / DIA);

/** Cada noche, después de actualizar los precios. */
export async function crearAvisos(env) {
  const hoy = hoyMexico();
  const [{ avisar_dias, avisar_cambio }, [{ results: tengo }, { results: abiertos }]] = await Promise.all([
    leerAjustes(env),
    env.DB.batch([
      env.DB.prepare(
        `SELECT o.id, p.nombre, o.fecha_publicado, o.fecha_apartado, o.medio_base FROM operaciones o JOIN productos p ON p.id = o.producto_id
         WHERE o.fecha_venta IS NULL AND o.fecha_descartado IS NULL`,
      ),
      env.DB.prepare(`SELECT operacion_id, tipo FROM avisos WHERE cerrado_en IS NULL AND tipo IN ('dias', 'precio')`),
    ]),
  ]);
  const medios = await mediosGuardados(env, [...new Set(tengo.map((a) => a.nombre))].filter((n) => !esGenerico(n)));
  const abierto = new Set(abiertos.map((a) => `${a.tipo}:${a.operacion_id}`));
  const nuevos = [];
  const bases = [];
  const yaNo = [];
  for (const a of tengo) {
    if (a.fecha_publicado && !a.fecha_apartado && !abierto.has(`dias:${a.id}`)) {
      // Ya visto, se vuelve a avisar al juntar otra vez los mismos días.
      const veces = Math.floor(diasDesde(a.fecha_publicado, hoy) / avisar_dias);
      if (veces >= 1) nuevos.push({ id: a.id, tipo: 'dias', clave: `dias:${a.id}:${a.fecha_publicado}:${veces * avisar_dias}`, datos: {} });
    }
    const medio = medios.get(normalizar(a.nombre));
    if (!medio?.rango || medio.cuentan < MINIMO_ANUNCIOS) continue;
    const ahora = medio.rango.mediana;
    if (!a.medio_base) bases.push({ id: a.id, base: ahora });
    else if ((Math.abs(ahora - a.medio_base) / a.medio_base) * 100 >= avisar_cambio) {
      nuevos.push({ id: a.id, tipo: 'precio', clave: `precio:${a.id}:${a.medio_base}`, datos: { antes: a.medio_base, ahora } });
    } else if (abierto.has(`precio:${a.id}`)) yaNo.push(a.id);
  }
  await env.DB.batch([
    env.DB.prepare(`UPDATE avisos SET cerrado_en = ${AHORA}, respuesta = 'ya-no' WHERE cerrado_en IS NULL AND tipo = 'precio' AND operacion_id IN (SELECT value FROM json_each(?))`).bind(
      JSON.stringify(yaNo),
    ),
    env.DB.prepare(
      `UPDATE operaciones SET medio_base = j.value ->> 'base' FROM json_each(?) AS j WHERE operaciones.id = j.value ->> 'id'`,
    ).bind(JSON.stringify(bases)),
    env.DB.prepare(
      `INSERT INTO avisos (operacion_id, tipo, clave, datos)
       SELECT value ->> 'id', value ->> 'tipo', value ->> 'clave', value ->> 'datos' FROM json_each(?) WHERE true
       ON CONFLICT (clave) DO UPDATE SET datos = excluded.datos, cerrado_en = NULL, respuesta = NULL WHERE cerrado_en IS NULL OR respuesta = 'ya-no'`,
    ).bind(JSON.stringify(nuevos)),
  ]);
}

/** GET /api/avisos: lo que sigue sin verse o sin contestar. De lo que ya se vendió o se descartó no se avisa. */
async function listar(env) {
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.tipo, a.operacion_id, a.creado_en, p.nombre, a.datos,
       CASE WHEN a.tipo = 'dias' THEN CAST(julianday(?) - julianday(o.fecha_publicado) AS INTEGER) END AS dias
     FROM avisos a LEFT JOIN operaciones o ON o.id = a.operacion_id LEFT JOIN productos p ON p.id = o.producto_id
     WHERE a.cerrado_en IS NULL AND (
       a.tipo IN ('propuesta', 'ventas')
       OR (o.fecha_venta IS NULL AND o.fecha_descartado IS NULL
         AND (a.tipo = 'precio' OR (o.fecha_publicado IS NOT NULL AND o.fecha_apartado IS NULL))))
     ORDER BY a.tipo IN ('propuesta', 'ventas') DESC, a.id DESC LIMIT 100`,
  )
    .bind(hoyMexico())
    .all();
  // La lista de ventas puede ser larga: se pide aparte al abrirla.
  return json({ ok: true, avisos: results.map(({ datos, ...a }) => ({ ...a, datos: { ...JSON.parse(datos), texto: undefined } })) });
}

/**
 * POST /api/avisos/<id> { respuesta: 'visto' | 'si' | 'no', cambios? }. Con 'si' se aplica lo que propuso Muse; `cambios` es lo que
 * Pablo corrigió al confirmarlo, como el precio real.
 */
async function contestar(request, env, id) {
  const { respuesta, cambios } = (await request.json().catch(() => null)) ?? {};
  if (!['visto', 'si', 'no'].includes(respuesta)) return json({ ok: false, error: 'No se entiende la respuesta' }, 400);
  const aviso = await env.DB.prepare('SELECT * FROM avisos WHERE id = ?').bind(id).first();
  if (!aviso) return json({ ok: false, error: 'Ese aviso ya no existe' }, 404);
  const datos = JSON.parse(aviso.datos);
  let operacion;
  if (!aviso.cerrado_en) {
    if (aviso.tipo === 'propuesta' && respuesta === 'si') {
      const c = { ...(datos.que === 'apartado' && { fecha_apartado: hoyMexico() }), ...datos.cambios, ...cambios };
      if (datos.que === 'vendido' && !c.precio_venta) fallar('Escribe en cuánto se vendió');
      operacion = await cambiarArticulo(env, aviso.operacion_id, c, 'muse');
      if (!operacion) return json({ ok: false, error: 'Ese artículo ya no existe' }, 404);
    }
    await env.DB.batch([
      env.DB.prepare(`UPDATE avisos SET cerrado_en = ${AHORA}, respuesta = ? WHERE id = ?`).bind(respuesta, id),
      // Desde aquí se compara con el precio que Pablo acaba de ver.
      ...(aviso.tipo === 'precio' ? [env.DB.prepare('UPDATE operaciones SET medio_base = ? WHERE id = ?').bind(datos.ahora, aviso.operacion_id)] : []),
    ]);
  }
  return json({ ok: true, operacion: operacion ?? (aviso.operacion_id ? await leerOperacion(env, aviso.operacion_id) : null) });
}

export async function avisos(request, env, url) {
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  const id = Number(/^\/api\/avisos\/(\d+)$/.exec(url.pathname)?.[1] ?? 0);
  if (!id) return request.method === 'GET' ? listar(env) : json({ ok: false, error: 'Usa GET' }, 405);
  if (request.method === 'GET') {
    const aviso = await env.DB.prepare('SELECT id, tipo, datos, cerrado_en FROM avisos WHERE id = ?').bind(id).first();
    return aviso ? json({ ok: true, aviso: { ...aviso, datos: JSON.parse(aviso.datos) } }) : json({ ok: false, error: 'Ese aviso ya no existe' }, 404);
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'Usa GET o POST' }, 405);
  try {
    return await contestar(request, env, id);
  } catch (e) {
    if (e instanceof ErrorDatos) return json({ ok: false, error: e.message }, 400);
    throw e;
  }
}

/**
 * Guarda una propuesta de Muse. La misma otra vez no se repite, aunque Pablo ya la haya contestado; una distinta de lo mismo
 * reemplaza a la que seguía sin contestar. Regresa { nueva, respuesta } (`respuesta`: null si Pablo no ha contestado).
 */
export async function proponer(env, { id, que, cambios, nota }) {
  const clave = `muse:${id}:${que}:${JSON.stringify(cambios)}`;
  const antes = await env.DB.prepare('SELECT respuesta, cerrado_en FROM avisos WHERE clave = ?').bind(clave).first();
  if (antes && !(antes.cerrado_en && antes.respuesta === 'ya-no')) return { nueva: false, respuesta: antes.cerrado_en ? antes.respuesta : null };
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE avisos SET cerrado_en = ${AHORA}, respuesta = 'ya-no' WHERE operacion_id = ? AND tipo = 'propuesta' AND cerrado_en IS NULL AND datos ->> 'que' = ?`,
    ).bind(id, que),
    env.DB.prepare(
      `INSERT INTO avisos (operacion_id, tipo, clave, datos) VALUES (?, 'propuesta', ?, ?)
       ON CONFLICT (clave) DO UPDATE SET datos = excluded.datos, creado_en = ${AHORA}, cerrado_en = NULL, respuesta = NULL`,
    ).bind(id, clave, JSON.stringify({ que, cambios, nota })),
  ]);
  return { nueva: true, respuesta: null };
}
