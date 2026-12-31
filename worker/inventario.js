// Rutas del inventario de la app: la copia que guarda el celular, el historial de cada artículo e importar listas.
import { SELECT_OPERACION, hoyMexico } from './operaciones.js';
import { importarEnTurno } from './trabajos.js';
import { json } from './util.js';

const POR_PAGINA = 500;

/**
 * GET /api/inventario?desde=<cursor>: lo que cambió desde la última vez, para no bajar todo cada vez. Sin `desde`, todo. Se pide
 * de nuevo mientras `sigue`; la última página trae los ids que existen, para quitar del celular lo que se borró.
 */
async function sincronizar(env, url) {
  const [cuando = '', id = 0] = (url.searchParams.get('desde') ?? '').split('|');
  const { results } = await env.DB.prepare(`${SELECT_OPERACION} WHERE (o.actualizado_en, o.id) > (?, ?) ORDER BY o.actualizado_en, o.id LIMIT ?`)
    .bind(hoyMexico(), cuando, Number(id) || 0, POR_PAGINA)
    .all();
  const ultimo = results.at(-1);
  const sigue = results.length === POR_PAGINA;
  const ids = sigue ? undefined : (await env.DB.prepare('SELECT id FROM operaciones ORDER BY id').all()).results.map((o) => o.id);
  return json({ ok: true, articulos: results, cursor: ultimo ? `${ultimo.actualizado_en}|${ultimo.id}` : `${cuando}|${id}`, sigue, ids });
}

/** GET /api/inventario/<id>/cambios: qué cambió, cuándo y quién (yo o Muse), lo último primero. */
async function cambiosDe(env, id) {
  const { results } = await env.DB.prepare('SELECT id, fecha, origen, datos FROM cambios WHERE operacion_id = ? ORDER BY id DESC LIMIT 100').bind(id).all();
  return json({ ok: true, cambios: results.map((c) => ({ ...c, datos: JSON.parse(c.datos) })) });
}

/** POST /api/inventario/importar { texto, decisiones, precios, precioEs, guarda }: ver lista.js. */
async function importar(request, env) {
  const datos = await request.json().catch(() => null);
  if (typeof datos?.texto !== 'string' || !datos.texto.trim()) return json({ ok: false, error: 'La lista está vacía' }, 400);
  const { texto, decisiones, precios, precioEs, guarda } = datos;
  const r = await importarEnTurno(env, { texto, decisiones, precios, precioEs, guarda: guarda === true });
  return json(r, r.ok ? 200 : 400);
}

export async function inventario(request, env, url) {
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  const ruta = url.pathname.replace(/^\/api\/inventario\/?/, '');
  const pide = `${request.method} ${ruta.replace(/^\d+/, ':id')}`;
  if (pide === 'GET ') return sincronizar(env, url);
  if (pide === 'GET :id/cambios') return cambiosDe(env, parseInt(ruta, 10));
  if (pide === 'POST importar') return importar(request, env);
  return json({ ok: false, error: 'Ruta o método no válido' }, 404);
}
