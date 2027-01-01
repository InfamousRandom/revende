// Revende 3: lo que Pablo ajusta a su gusto (tabla `ajustes`).
import { json } from './util.js';

const porcentaje = { defecto: 0, min: -90, max: 200 };
// Los porcentajes empiezan en 0: la app no supone cuánto vale más un artículo sellado o con caja.
const AJUSTES = {
  porcentaje_sellado: porcentaje,
  porcentaje_como_nuevo: porcentaje,
  porcentaje_usado_bueno: porcentaje,
  porcentaje_con_detalles: porcentaje,
  porcentaje_cargador: porcentaje,
  porcentaje_caja: porcentaje,
  /** Cuánto sube o baja el precio al que propone publicar, contra el precio medio de usados. */
  regla_publicar: { defecto: -5, min: -50, max: 50 },
  /** Días que sirve un precio medio guardado cuando eBay no contesta. */
  dias_cache: { defecto: 7, min: 1, max: 30 },
  /** Cámara en vivo: 1 = toma la foto sola, 0 = solo con el botón. */
  captura_automatica: { defecto: 1, min: 0, max: 1 },
  /** Días publicado sin venderse para avisar. */
  avisar_dias: { defecto: 21, min: 1, max: 180 },
  /** Cuánto debe cambiar el precio medio, en porcentaje, para avisar. */
  avisar_cambio: { defecto: 15, min: 5, max: 90 },
};
export const DIAS_MAXIMO = AJUSTES.dias_cache.max;

/** Todos los ajustes con su valor; los que Pablo no ha tocado, con el de fábrica. */
export async function leerAjustes(env) {
  const valores = Object.fromEntries(Object.entries(AJUSTES).map(([k, a]) => [k, a.defecto]));
  if (!env.DB) return valores;
  const { results } = await env.DB.prepare('SELECT clave, valor FROM ajustes').all();
  for (const { clave, valor } of results) if (clave in AJUSTES && Number.isFinite(Number(valor))) valores[clave] = Number(valor);
  return valores;
}

/** GET /api/ajustes · PATCH /api/ajustes { clave: valor, ... } */
export async function ajustes(request, env) {
  if (!env.DB) return json({ ok: false, error: 'Falta configurar la base de datos (D1)' }, 500);
  if (request.method === 'PATCH') {
    const cambios = Object.entries((await request.json().catch(() => null)) ?? {});
    if (!cambios.length) return json({ ok: false, error: 'No hay cambios' }, 400);
    for (const [clave, valor] of cambios) {
      const a = AJUSTES[clave];
      if (!a) return json({ ok: false, error: 'Ese ajuste no existe' }, 400);
      if (!Number.isInteger(valor) || valor < a.min || valor > a.max) {
        return json({ ok: false, error: `Escribe un número entero entre ${a.min} y ${a.max}` }, 400);
      }
    }
    await env.DB.batch(
      cambios.map(([clave, valor]) =>
        env.DB.prepare(
          `INSERT INTO ajustes (clave, valor) VALUES (?, ?)
           ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor, actualizado_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
        ).bind(clave, String(valor)),
      ),
    );
  } else if (request.method !== 'GET') return json({ ok: false, error: 'Usa GET o PATCH' }, 405);
  return json({ ok: true, ajustes: await leerAjustes(env) });
}
